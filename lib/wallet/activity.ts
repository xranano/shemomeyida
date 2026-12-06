import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { db } from "@/lib/db";
import type { ActivityEvent, ReasonCode, Tetri } from "@/lib/contracts";
import { toIso } from "./errors";

// The wallet's live feed: the user's latest purchase decisions and the purchases they approved.
// Read-only. Georgian copy comes from purchases.message_ka, which the gateway writes.

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 100;

/**
 * How far behind the server clock `now` is set. It covers rows whose updated_at is a little
 * older than their commit (Postgres now() is the transaction start) and clock skew between
 * this server and the database. So a poll may return an event again: key events by id + kind.
 */
export const OVERLAP_MS = 5000;

/** Purchase statuses the feed shows, and the event each one becomes. pending, approved and charging are in flight. */
const KIND_BY_STATUS = {
  charged: "purchase",
  denied: "denied",
  needs_approval: "approval_needed",
  failed: "payment_failed",
  rejected: "rejected_by_user",
} as const satisfies Record<string, ActivityEvent["kind"]>;

const FEED_STATUSES = Object.keys(KIND_BY_STATUS) as (keyof typeof KIND_BY_STATUS)[];

const reasonCode = z.enum([
  "over_limit",
  "wrong_product",
  "shop_not_allowed",
  "flagged_content",
  "order_not_confirmed",
  "order_expired",
  "out_of_stock",
  "payment_failed",
  "mandate_inactive", // added by Ilo (I1)
  "rate_limited", // added by Ilo (I8)
] satisfies ReasonCode[]);

const PRODUCT_COLUMNS = "source, standing_order_id, product_id, product_name, shop_id, charged_total";

const productFields = {
  source: z.enum(["chat", "standing_order"]),
  standing_order_id: z.string().nullable(),
  product_id: z.string(),
  product_name: z.string(),
  shop_id: z.string(),
  charged_total: z.coerce.number().int().nullable(),
};

const purchaseRow = z.object({
  id: z.string(),
  status: z.enum(FEED_STATUSES),
  updated_at: z.string(),
  reason: reasonCode.nullable(),
  message_ka: z.string().nullable(),
  ...productFields,
});
export type PurchaseRow = z.infer<typeof purchaseRow>;

const approvalRow = z.object({
  id: z.string(),
  decided_at: z.string(),
  purchase: z.object(productFields),
});
export type ApprovalRow = z.infer<typeof approvalRow>;

const catalogRow = z.object({
  id: z.string(),
  shop_id: z.string(),
  price: z.coerce.number().int(),
  delivery_fee: z.coerce.number().int(),
});
export type CatalogRow = z.infer<typeof catalogRow>;

export type ActivityQuery = { since?: string; limit?: number };
export type ActivityPage = { events: ActivityEvent[]; now: string };

/** charged_total when there is one, or else what the shop's catalog asks for that product now. */
function totalOf(
  p: { product_id: string; shop_id: string; charged_total: Tetri | null },
  catalog: Map<string, CatalogRow>,
): Tetri | null {
  if (p.charged_total !== null) return p.charged_total;
  const product = catalog.get(p.product_id);
  if (!product || product.shop_id !== p.shop_id) return null;
  return product.price + product.delivery_fee;
}

/** Pure: rows → events, newest first, at most `limit`. */
export function toEvents(
  purchases: PurchaseRow[],
  approvals: ApprovalRow[],
  catalog: CatalogRow[],
  limit: number,
): ActivityEvent[] {
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const fromPurchases = purchases.map(
    (p): ActivityEvent => ({
      id: p.id,
      kind: KIND_BY_STATUS[p.status],
      at: toIso(p.updated_at),
      source: p.source,
      standing_order_id: p.standing_order_id,
      product_id: p.product_id,
      product_name: p.product_name,
      shop_id: p.shop_id,
      total: totalOf(p, byId),
      reason: p.reason,
      message_ka: p.message_ka,
    }),
  );
  const fromApprovals = approvals.map(
    (a): ActivityEvent => ({
      id: a.id,
      kind: "approved_by_user",
      at: toIso(a.decided_at),
      source: a.purchase.source,
      standing_order_id: a.purchase.standing_order_id,
      product_id: a.purchase.product_id,
      product_name: a.purchase.product_name,
      shop_id: a.purchase.shop_id,
      total: totalOf(a.purchase, byId),
      reason: null,
      message_ka: null,
    }),
  );
  return [...fromPurchases, ...fromApprovals]
    .sort((x, y) => Date.parse(y.at) - Date.parse(x.at))
    .slice(0, limit);
}

/**
 * The user's latest feed events, newest first. With `since`, only events after it.
 * The caller sends `now` back as `since` on its next poll.
 */
export async function listActivity(
  userId: string,
  query: ActivityQuery = {},
  deps: { db: SupabaseClient; clock: () => number } = { db: db(), clock: Date.now },
): Promise<ActivityPage> {
  const limit = Math.min(Math.max(query.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
  const now = new Date(deps.clock() - OVERLAP_MS).toISOString();

  let purchasesQuery = deps.db
    .from("purchases")
    .select(`id, status, updated_at, reason, message_ka, ${PRODUCT_COLUMNS}`)
    .eq("user_id", userId)
    .in("status", FEED_STATUSES)
    .order("updated_at", { ascending: false })
    .limit(limit);
  let approvalsQuery = deps.db
    .from("approvals")
    .select(`id, decided_at, purchase:purchases!inner(${PRODUCT_COLUMNS})`)
    .eq("user_id", userId)
    .eq("status", "approved")
    .not("decided_at", "is", null)
    .order("decided_at", { ascending: false })
    .limit(limit);
  if (query.since) {
    purchasesQuery = purchasesQuery.gt("updated_at", query.since);
    approvalsQuery = approvalsQuery.gt("decided_at", query.since);
  }

  const [purchasesResult, approvalsResult] = await Promise.all([purchasesQuery, approvalsQuery]);
  if (purchasesResult.error) throw new Error(`reading purchases failed (${purchasesResult.error.code})`);
  if (approvalsResult.error) throw new Error(`reading approvals failed (${approvalsResult.error.code})`);
  const purchases = z.array(purchaseRow).parse(purchasesResult.data ?? []);
  const approvals = z.array(approvalRow).parse(approvalsResult.data ?? []);

  const unpriced = new Set(
    [...purchases, ...approvals.map((a) => a.purchase)]
      .filter((p) => p.charged_total === null)
      .map((p) => p.product_id),
  );
  let catalog: CatalogRow[] = [];
  if (unpriced.size > 0) {
    const { data, error } = await deps.db
      .from("products")
      .select("id, shop_id, price, delivery_fee")
      .in("id", [...unpriced]);
    if (error) throw new Error(`reading catalog prices failed (${error.code})`);
    catalog = z.array(catalogRow).parse(data ?? []);
  }

  return { events: toEvents(purchases, approvals, catalog, limit), now };
}
