import type { Decision, PurchaseRequest, PurchaseResult, ReasonCode, Tetri } from "@/lib/contracts";
import type { ChargeInput, ChargeResult } from "@/lib/payments/charge";
import { createHash } from "node:crypto";
import type { Assessment, AssessOptions } from "./index";
import { REASON_MESSAGES } from "./messages";
import type { AuditEvent, AuditPayload } from "./audit";
import { databasePurchaseDeps } from "./purchase.db";
import type { ApprovalStore } from "./approval";
import type { RateLimiter } from "./rateLimit";

// processPurchase(): a decision becomes a purchase. Called by trusted server code only
// (the MCP buy_now tool, the watcher, the signed-in purchase route): it trusts request.user_id.
//
//   rate limit → decide → record the purchase → charge once → place the shop order → audit each step
//
// Retrying with the same request_id returns the first result and never charges again.

/** One row of the `purchases` table, as this flow writes it. */
export interface StoredPurchase {
  id: string;
  user_id: string;
  mandate_id: string | null;
  standing_order_id: string | null;
  source: PurchaseRequest["source"];
  shop_id: string;
  product_id: string;
  product_name: string;
  claimed_total: Tetri;
  charged_total: Tetri | null;
  decision: Decision;
  reason: ReasonCode | null;
  message_ka: string | null;
  status: "approved" | "needs_approval" | "denied" | "charging" | "charged" | "failed" | "rejected";
  shop_order_id: string | null;
}

export interface PurchaseStore {
  find(purchaseId: string, userId: string): Promise<StoredPurchase | null>;
  /** "exists" when a row with this id is already there (a retry or a concurrent call). */
  insert(row: StoredPurchase): Promise<"inserted" | "exists">;
  setShopOrder(purchaseId: string, shopOrderId: string): Promise<void>;
  /** Changes a purchase only if it is still in `fromStatus` (one atomic step). False otherwise. */
  update(purchaseId: string, fromStatus: StoredPurchase["status"], changes: Partial<StoredPurchase>): Promise<boolean>;
}

export interface OrderSlots {
  /** Atomically takes one purchase slot of a standing order; false when none is left. */
  claim(orderId: string): Promise<boolean>;
  /** Gives a claimed slot back, never below zero. */
  release(orderId: string): Promise<void>;
}

export type ShopOrderResult = { ok: true; orderId: string } | { ok: false; error: string };

export interface ShopOrderPlacer {
  place(productId: string, purchaseId: string): Promise<ShopOrderResult>;
}

export interface PurchaseDeps {
  assess(request: PurchaseRequest, options?: AssessOptions): Promise<Assessment>;
  purchases: PurchaseStore;
  orderSlots: OrderSlots;
  charge(input: ChargeInput): Promise<ChargeResult>;
  shop: ShopOrderPlacer;
  approvals: ApprovalStore;
  /** Appends to the audit chain (I3). Returns false instead of throwing. */
  audit(event: AuditEvent, payload: AuditPayload): Promise<boolean>;
  /** Purchase requests per user per minute (I8). */
  rateLimiter: RateLimiter;
}

export async function processPurchase(
  request: PurchaseRequest,
  deps: PurchaseDeps = databasePurchaseDeps(),
): Promise<PurchaseResult> {
  const purchaseId = purchaseIdFor(request);
  const earlier = await deps.purchases.find(purchaseId, request.user_id);
  if (earlier) return finishApproved(earlier, deps);
  if (!deps.rateLimiter.allow(request.user_id)) return rateLimited(request, deps);

  const assessment = await deps.assess(request);
  const result = await takeOrderSlot(request, assessment.result, deps);
  const row = purchaseRow(purchaseId, request, result, assessment.mandateId, assessment.productName);
  const recorded = await record(row, deps);
  if (recorded === "exists") {
    // A concurrent call with the same request_id got there first: report what it did.
    const winner = await deps.purchases.find(purchaseId, request.user_id);
    if (winner) return resultFromStored(winner);
  }
  await deps.audit("decision", decisionPayload(row));
  // Only refusals get this far unrecorded: there is no row to approve later or to point at.
  if (recorded === "not_recorded") return { ...result, purchase_id: null };
  if (result.decision === "needs_approval") await askUser(row, request, deps);
  if (result.decision !== "approved") return { ...result, purchase_id: purchaseId };
  return finishApproved(row, deps);
}

/** Stores what the user is asked to approve. The email with the links is sent by the caller (N5). */
async function askUser(row: StoredPurchase, request: PurchaseRequest, deps: PurchaseDeps): Promise<void> {
  await deps.approvals.create({ purchase_id: row.id, user_id: row.user_id, request });
  await deps.audit("approval_requested", { purchase_id: row.id, user_id: row.user_id });
}

/**
 * Too many requests from this user (I8). Nothing is assessed, charged or recorded in purchases
 * (a flood shouldn't fill the table); only the audit chain notes it, with the user id alone.
 */
async function rateLimited(request: PurchaseRequest, deps: PurchaseDeps): Promise<PurchaseResult> {
  await deps.audit("rate_limited", { user_id: request.user_id });
  const message = REASON_MESSAGES.rate_limited;
  return { decision: "denied", reason: "rate_limited", message_ka: message.ka, message_en: message.en, purchase_id: null, charged_total: null };
}

/**
 * Saves the purchase row. If that fails, nothing has been charged yet: an approval stops here
 * (we never take money we can't account for), but a refusal is still worth telling the user.
 */
async function record(row: StoredPurchase, deps: PurchaseDeps): Promise<"inserted" | "exists" | "not_recorded"> {
  try {
    return await deps.purchases.insert(row);
  } catch (error) {
    if (row.decision === "approved") {
      if (row.standing_order_id) await deps.orderSlots.release(row.standing_order_id);
      throw error;
    }
    console.error("[gateway] purchase_not_recorded", JSON.stringify({ purchase_id: row.id, decision: row.decision, reason: row.reason }));
    return "not_recorded";
  }
}

/**
 * An approved standing-order purchase must win one of the order's slots (atomic in the database),
 * so two watcher ticks can't both buy. decide() runs first: it reads purchases_made before the claim.
 * Denied and needs_approval purchases take no slot, so there is nothing to give back.
 */
export async function takeOrderSlot(request: PurchaseRequest, result: PurchaseResult, deps: PurchaseDeps): Promise<PurchaseResult> {
  if (result.decision !== "approved" || !request.standing_order_id) return result;
  if (await deps.orderSlots.claim(request.standing_order_id)) return result;
  const message = REASON_MESSAGES.order_expired;
  return { ...result, decision: "denied", reason: "order_expired", message_ka: message.ka, message_en: message.en, charged_total: null };
}

/** Only ids, codes and amounts go into the audit chain: never card data, emails or free text. */
function decisionPayload(row: StoredPurchase): AuditPayload {
  return {
    purchase_id: row.id,
    user_id: row.user_id,
    mandate_id: row.mandate_id,
    standing_order_id: row.standing_order_id,
    source: row.source,
    shop_id: row.shop_id,
    product_id: row.product_id,
    decision: row.decision,
    reason: row.reason,
    catalog_total: row.charged_total,
    claimed_total: row.claimed_total,
  };
}

function purchaseRow(
  purchaseId: string,
  request: PurchaseRequest,
  result: PurchaseResult,
  mandateId: string | null,
  productName: string | null,
): StoredPurchase {
  return {
    id: purchaseId,
    user_id: request.user_id,
    mandate_id: mandateId,
    standing_order_id: request.standing_order_id,
    source: request.source,
    shop_id: request.shop_id,
    product_id: request.product_id,
    product_name: productName ?? request.product_id,
    claimed_total: request.claimed_total,
    // The catalog amount to charge. Kept on the row so a retry after a crash charges the same amount.
    charged_total: result.charged_total,
    decision: result.decision,
    reason: result.reason,
    message_ka: result.message_ka,
    status: result.decision,
    shop_order_id: null,
  };
}

/**
 * Takes an approved purchase as far as it can go: charge (once), then the shop order.
 * Safe to call again for the same row: each step skips itself when it is already done.
 */
export async function finishApproved(row: StoredPurchase, deps: PurchaseDeps): Promise<PurchaseResult> {
  const ids = { purchase_id: row.id, user_id: row.user_id };
  let status = row.status;
  if (status === "approved") {
    const charge = await deps.charge({ purchaseId: row.id, userId: row.user_id, amount: row.charged_total! });
    // Another call for the same purchase is charging right now: it will finish the job.
    if (charge.error === "in_progress") return resultFromStored({ ...row, status: "charging" });
    if (!charge.ok) {
      await deps.audit("charge_failed", { ...ids, error: charge.error ?? null });
      return paymentFailed(row, charge);
    }
    await deps.audit("charge_succeeded", { ...ids, amount: row.charged_total });
    status = "charged";
  }
  if (status === "charged" && !row.shop_order_id) {
    const order = await deps.shop.place(row.product_id, row.id);
    if (!order.ok) return shopOrderFailed(row, order.error, deps);
    await deps.purchases.setShopOrder(row.id, order.orderId);
    await deps.audit("shop_order_placed", { ...ids, shop_order_id: order.orderId });
  }
  return resultFromStored({ ...row, status });
}

/**
 * The card is charged but the shop refused the order (sold out a moment ago, listing hidden).
 * There is no refund in PaymentAdapter yet, so a person refunds it by hand: the purchase stays
 * `charged` without a shop_order_id, and the log line and audit row say which one.
 */
async function shopOrderFailed(row: StoredPurchase, error: string, deps: PurchaseDeps): Promise<PurchaseResult> {
  console.error("[gateway] shop_order_failed", JSON.stringify({ purchase_id: row.id, error }));
  await deps.audit("shop_order_failed", { purchase_id: row.id, user_id: row.user_id, error });
  return {
    decision: "approved",
    reason: null,
    message_ka: "თანხა ჩამოიჭრა, მაგრამ მაღაზიამ შეკვეთა ვერ მიიღო. თანხას დაგიბრუნებთ ან შეკვეთას ხელით გავაფორმებთ.",
    message_en: "The card was charged but the shop could not take the order. The money will be refunded or the order completed by hand.",
    purchase_id: row.id,
    charged_total: row.charged_total,
  };
}

function paymentFailed(row: StoredPurchase, charge: ChargeResult): PurchaseResult {
  return {
    decision: "denied",
    reason: "payment_failed",
    message_ka: charge.message_ka ?? REASON_MESSAGES.payment_failed.ka,
    message_en: REASON_MESSAGES.payment_failed.en,
    purchase_id: row.id,
    charged_total: null,
  };
}

/**
 * With a request_id the purchase id is derived from it, so a retry lands on the same row
 * (the table's primary key stops a second one). Without it, every call is a new purchase.
 */
export function purchaseIdFor(request: PurchaseRequest): string {
  if (!request.request_id) return crypto.randomUUID();
  const digest = createHash("sha256").update(`${request.user_id}:${request.request_id}`).digest("hex");
  return `pur_${digest.slice(0, 32)}`;
}

/** What a purchase that already exists means for the caller. Never charges. */
export function resultFromStored(row: StoredPurchase): PurchaseResult {
  const base = { purchase_id: row.id, message_ka: row.message_ka };
  switch (row.status) {
    case "charged":
    case "charging":
    case "approved":
      return { ...base, decision: "approved", reason: null, message_en: null, charged_total: row.charged_total };
    case "failed":
      return refusalFrom(row, "denied", "payment_failed");
    case "rejected":
      return refusalFrom(row, "denied", row.reason ?? "over_limit");
    default:
      return refusalFrom(row, row.decision, row.reason ?? "wrong_product");
  }
}

function refusalFrom(row: StoredPurchase, decision: Decision, reason: ReasonCode): PurchaseResult {
  return {
    decision,
    reason,
    message_ka: row.message_ka ?? REASON_MESSAGES[reason].ka,
    message_en: REASON_MESSAGES[reason].en,
    purchase_id: row.id,
    charged_total: null,
  };
}
