import { db } from "@/lib/db";
import type { ActivityEvent, Decision, ReasonCode, Tetri } from "@/lib/contracts";
import { listActivity as listActivityEvents } from "@/lib/wallet/activity";

export type ActivityItem = {
  id: string;
  kind: ActivityEvent["kind"];
  createdAt: string;
  productName: string;
  shopId: string;
  amount: Tetri | null;
  decision: Decision;
  reason: ReasonCode | null;
  source: "chat" | "standing_order";
  messageKa: string | null;
  status: string;
  approvalStatus: "pending" | "approved" | "rejected" | "expired" | null;
};

/** How each U4 event kind reads in the feed's decision + approval terms. */
const VIEW: Record<ActivityEvent["kind"], Pick<ActivityItem, "decision" | "approvalStatus">> = {
  purchase: { decision: "approved", approvalStatus: null },
  denied: { decision: "denied", approvalStatus: null },
  payment_failed: { decision: "denied", approvalStatus: null },
  approval_needed: { decision: "needs_approval", approvalStatus: "pending" },
  approved_by_user: { decision: "needs_approval", approvalStatus: "approved" },
  rejected_by_user: { decision: "needs_approval", approvalStatus: "rejected" },
};

export async function listActivity(userId: string, limit = 30): Promise<ActivityItem[]> {
  const { events } = await listActivityEvents(userId, { limit });
  return events.map((e) => ({
    id: e.id,
    kind: e.kind,
    createdAt: e.at,
    productName: e.product_name,
    shopId: e.shop_id,
    amount: e.total,
    ...VIEW[e.kind],
    reason: e.reason,
    source: e.source,
    messageKa: e.message_ka,
    status: e.kind,
  }));
}

/** Rows in the audit log, or null when it cannot be read. */
export async function countAuditEntries(): Promise<number | null> {
  const { count, error } = await db().from("audit_log").select("*", { count: "exact", head: true });
  return error ? null : count;
}
