import { db } from "@/lib/db";
import { chargeOnce } from "@/lib/payments/charge";
import { recordOrder } from "@/lib/shop/catalog";
import { assess } from "./index";
import { appendAudit } from "./audit";
import { PURCHASE_RATE_LIMIT } from "./limits";
import { createSlidingWindowLimiter } from "./rateLimit";
import type { OrderSlots, PurchaseDeps, PurchaseStore, ShopOrderPlacer, StoredPurchase } from "./purchase";
import type { ApprovalStore, StoredApproval } from "./approval";

// The real collaborators of processPurchase(): Supabase, Ujera's chargeOnce (U5),
// and Nino's shop (N1), called in-process because the app is one monolith.

const PURCHASE_COLUMNS =
  "id, user_id, mandate_id, standing_order_id, source, shop_id, product_id, product_name, claimed_total, charged_total, decision, reason, message_ka, status, shop_order_id";

const UNIQUE_VIOLATION = "23505";

// One limiter for the whole server process, so the count survives between requests (I8).
const purchaseRateLimiter = createSlidingWindowLimiter(PURCHASE_RATE_LIMIT);

export function databasePurchaseDeps(): PurchaseDeps {
  return {
    assess: (request, options) => assess(request, undefined, options),
    purchases: purchaseStore(),
    orderSlots: orderSlots(),
    charge: (input) => chargeOnce(input),
    shop: shopOrders(),
    approvals: approvalStore(),
    audit: (event, payload) => appendAudit(event, payload),
    rateLimiter: purchaseRateLimiter,
  };
}

function purchaseStore(): PurchaseStore {
  return {
    async find(purchaseId, userId) {
      const { data, error } = await db()
        .from("purchases")
        .select(PURCHASE_COLUMNS)
        .eq("id", purchaseId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw failed("reading the purchase", error);
      return data as StoredPurchase | null;
    },

    async insert(row) {
      const { error } = await db().from("purchases").insert(row);
      if (error?.code === UNIQUE_VIOLATION) return "exists";
      if (error) throw failed("recording the purchase", error);
      return "inserted";
    },

    async update(purchaseId, fromStatus, changes) {
      const { data, error } = await db()
        .from("purchases")
        .update(changes)
        .eq("id", purchaseId)
        .eq("status", fromStatus)
        .select("id");
      if (error) throw failed("updating the purchase", error);
      return Array.isArray(data) && data.length > 0;
    },

    async setShopOrder(purchaseId, shopOrderId) {
      const { error } = await db().from("purchases").update({ shop_order_id: shopOrderId }).eq("id", purchaseId);
      if (error) throw failed("saving the shop order id", error);
    },
  };
}

function approvalStore(): ApprovalStore {
  return {
    async create(approval) {
      const { error } = await db().from("approvals").insert(approval);
      if (error?.code === UNIQUE_VIOLATION) return; // already asked for this purchase
      if (error) throw failed("storing the approval", error);
    },

    async find(purchaseId) {
      const { data, error } = await db()
        .from("approvals")
        .select("purchase_id, user_id, request, status, created_at")
        .eq("purchase_id", purchaseId)
        .maybeSingle();
      if (error) throw failed("reading the approval", error);
      return data as StoredApproval | null;
    },

    async close(purchaseId, status) {
      const { data, error } = await db()
        .from("approvals")
        .update({ status, decided_at: new Date().toISOString() })
        .eq("purchase_id", purchaseId)
        .eq("status", "pending")
        .select("purchase_id");
      if (error) throw failed("closing the approval", error);
      return Array.isArray(data) && data.length > 0;
    },
  };
}

function orderSlots(): OrderSlots {
  return {
    async claim(orderId) {
      const { data, error } = await db().rpc("claim_order_slot", { p_order_id: orderId });
      if (error) throw failed("claiming an order slot", error);
      return data === true;
    },
    async release(orderId) {
      const { error } = await db().rpc("release_order_slot", { p_order_id: orderId });
      if (error) throw failed("releasing an order slot", error);
    },
  };
}

function shopOrders(): ShopOrderPlacer {
  return {
    async place(productId, purchaseId) {
      try {
        const result = await recordOrder(productId, purchaseId);
        return result.ok ? { ok: true, orderId: result.order.id } : { ok: false, error: result.error };
      } catch {
        return { ok: false, error: "shop_unavailable" };
      }
    },
  };
}

/** The database's own message is logged here and never returned to a caller. */
function failed(what: string, cause: { code?: string; message: string }): Error {
  console.error(`[gateway] ${what} failed:`, cause.code ?? "", cause.message);
  return new Error(`gateway: ${what} failed`);
}
