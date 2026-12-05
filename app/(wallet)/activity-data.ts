import { db } from "@/lib/db";
import type { Decision, ReasonCode, Tetri } from "@/lib/contracts";

// TODO(U4): switch to Ujera's activity function when it lands.

export type ActivityItem = {
  id: string;
  createdAt: string;
  productName: string;
  shopId: string;
  amount: Tetri;
  decision: Decision;
  reason: ReasonCode | null;
  source: "chat" | "standing_order";
  messageKa: string | null;
  status: string;
  approvalStatus: "pending" | "approved" | "rejected" | "expired" | null;
};

type Row = {
  id: string;
  created_at: string;
  product_name: string;
  shop_id: string;
  claimed_total: number;
  charged_total: number | null;
  decision: Decision;
  reason: ReasonCode | null;
  source: "chat" | "standing_order";
  message_ka: string | null;
  status: string;
  approvals: { status: ActivityItem["approvalStatus"] } | { status: ActivityItem["approvalStatus"] }[] | null;
};

export async function listActivity(userId: string, limit = 30): Promise<ActivityItem[]> {
  const { data, error } = await db()
    .from("purchases")
    .select(
      "id, created_at, product_name, shop_id, claimed_total, charged_total, decision, reason, source, message_ka, status, approvals(status)",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`purchases: ${error.message}`);

  return ((data ?? []) as unknown as Row[]).map((r) => {
    const approval = Array.isArray(r.approvals) ? r.approvals[0] : r.approvals;
    return {
      id: r.id,
      createdAt: r.created_at,
      productName: r.product_name,
      shopId: r.shop_id,
      amount: r.charged_total ?? r.claimed_total,
      decision: r.decision,
      reason: r.reason,
      source: r.source,
      messageKa: r.message_ka,
      status: r.status,
      approvalStatus: approval?.status ?? null,
    };
  });
}

/** Rows in the audit log, or null when it cannot be read. */
export async function countAuditEntries(): Promise<number | null> {
  const { count, error } = await db().from("audit_log").select("*", { count: "exact", head: true });
  return error ? null : count;
}
