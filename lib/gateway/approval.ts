import type { PurchaseRequest, PurchaseResult } from "@/lib/contracts";
import { finishApproved, resultFromStored, takeOrderSlot, type PurchaseDeps, type StoredPurchase } from "./purchase";
import { databasePurchaseDeps } from "./purchase.db";

// I4: a purchase inside the mandate but above the standing order's own limit is not bought and not
// refused: the user decides. processPurchase() stores the request here; the user's answer comes
// back through resolveApproval(), called after a signed email link (N6) or a signed-in wallet click.

export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired";

export interface StoredApproval {
  purchase_id: string;
  user_id: string;
  /** The full original request, so approving can run the checks again on today's data. */
  request: PurchaseRequest;
  status: ApprovalStatus;
  created_at: string;
}

export interface ApprovalStore {
  create(approval: Pick<StoredApproval, "purchase_id" | "user_id" | "request">): Promise<void>;
  find(purchaseId: string): Promise<StoredApproval | null>;
  /** Moves a pending approval to `status` in one atomic step. False when it was no longer pending. */
  close(purchaseId: string, status: Exclude<ApprovalStatus, "pending">): Promise<boolean>;
}


/** How long the user has to answer (Q28). */
export const APPROVAL_TTL_MS = 24 * 60 * 60 * 1000;

export class ApprovalNotFoundError extends Error {
  constructor() {
    super("approval not found");
    this.name = "ApprovalNotFoundError";
  }
}

export interface ResolveOptions {
  /** When the answer comes from a signed-in wallet user: the approval must be theirs. */
  userId?: string;
  now?: Date;
}

/**
 * The user's answer to a pending approval. Call it only after the answer is authenticated:
 * a verified one-time signed link (N6) or a signed-in session with `userId` set.
 * Answering twice is harmless: the second answer gets the purchase's current state.
 */
export async function resolveApproval(
  purchaseId: string,
  answer: "approve" | "reject",
  deps: PurchaseDeps = databasePurchaseDeps(),
  options: ResolveOptions = {},
): Promise<PurchaseResult> {
  const approval = await deps.approvals.find(purchaseId);
  if (!approval || (options.userId && approval.user_id !== options.userId)) throw new ApprovalNotFoundError();
  if (approval.status !== "pending") return currentState(approval, deps);
  if (isExpired(approval, options.now ?? new Date())) return expire(approval, deps);
  return answer === "approve" ? approve(approval, deps) : reject(approval, deps);
}

async function approve(approval: StoredApproval, deps: PurchaseDeps): Promise<PurchaseResult> {
  if (!(await deps.approvals.close(approval.purchase_id, "approved"))) return currentState(approval, deps);
  const ids = { purchase_id: approval.purchase_id, user_id: approval.user_id };
  await deps.audit("approval_approved", ids);

  // Prices, stock, budget and the listing may have changed since the user was asked.
  const { result: recheck } = await deps.assess(approval.request, { approvedByUser: true });
  const result = await takeOrderSlot(approval.request, recheck, deps);
  if (result.decision !== "approved") {
    await deps.purchases.update(approval.purchase_id, "needs_approval", {
      status: "denied",
      decision: "denied",
      reason: result.reason,
      message_ka: result.message_ka,
    });
    await deps.audit("decision", { ...ids, decision: result.decision, reason: result.reason });
    return { ...result, purchase_id: approval.purchase_id };
  }

  const changes: Partial<StoredPurchase> = {
    status: "approved",
    decision: "approved",
    reason: null,
    message_ka: null,
    charged_total: result.charged_total,
  };
  if (!(await deps.purchases.update(approval.purchase_id, "needs_approval", changes))) {
    if (approval.request.standing_order_id) await deps.orderSlots.release(approval.request.standing_order_id);
    return currentState(approval, deps);
  }
  await deps.audit("decision", { ...ids, decision: "approved", reason: null, catalog_total: result.charged_total });
  const row = await deps.purchases.find(approval.purchase_id, approval.user_id);
  return finishApproved(row!, deps);
}

async function reject(approval: StoredApproval, deps: PurchaseDeps): Promise<PurchaseResult> {
  if (!(await deps.approvals.close(approval.purchase_id, "rejected"))) return currentState(approval, deps);
  await deps.purchases.update(approval.purchase_id, "needs_approval", { status: "rejected", message_ka: REJECTED.ka });
  await deps.audit("approval_rejected", { purchase_id: approval.purchase_id, user_id: approval.user_id });
  return refusal(approval.purchase_id, REJECTED);
}

async function expire(approval: StoredApproval, deps: PurchaseDeps): Promise<PurchaseResult> {
  if (!(await deps.approvals.close(approval.purchase_id, "expired"))) return currentState(approval, deps);
  await deps.purchases.update(approval.purchase_id, "needs_approval", {
    status: "denied",
    decision: "denied",
    reason: "order_expired",
    message_ka: EXPIRED.ka,
  });
  return refusal(approval.purchase_id, EXPIRED, "order_expired");
}

function isExpired(approval: StoredApproval, now: Date): boolean {
  const askedAt = new Date(approval.created_at).getTime();
  return !Number.isFinite(askedAt) || now.getTime() - askedAt > APPROVAL_TTL_MS;
}

async function currentState(approval: StoredApproval, deps: PurchaseDeps): Promise<PurchaseResult> {
  const row = await deps.purchases.find(approval.purchase_id, approval.user_id);
  if (!row) throw new ApprovalNotFoundError();
  return resultFromStored(row);
}

const REJECTED = {
  ka: "ყიდვა უარყავით. თანხა არ ჩამოჭრილა.",
  en: "You rejected the purchase. Nothing was charged.",
};

const EXPIRED = {
  ka: "დადასტურების ვადა ამოიწურა (24 საათი). თანხა არ ჩამოჭრილა.",
  en: "The approval expired after 24 hours. Nothing was charged.",
};

function refusal(
  purchaseId: string,
  message: { ka: string; en: string },
  reason: PurchaseResult["reason"] = "over_limit",
): PurchaseResult {
  return { decision: "denied", reason, message_ka: message.ka, message_en: message.en, purchase_id: purchaseId, charged_total: null };
}
