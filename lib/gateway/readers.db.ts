import { db } from "@/lib/db";
import type { Mandate } from "@/lib/contracts";
import type { CatalogProduct, GatewayReaders, StandingOrderState } from "./readers";

// The gateway's readers backed by Supabase (service key, server only).
// Errors are thrown with a short, safe message; the database's own error is only logged.

const MANDATE_COLUMNS = "id, user_id, monthly_limit, allowed_shops, expires_at, status";
const PRODUCT_COLUMNS =
  "id, shop_id, name, model, condition, price, delivery_fee, currency, in_stock, description, visible";
const ORDER_COLUMNS =
  "id, user_id, mandate_id, description, model, condition, max_total, deadline, max_purchases, purchases_made, status";

export function databaseReaders(): GatewayReaders {
  return {
    async activeMandate(userId) {
      const { data, error } = await db()
        .from("mandates")
        .select(MANDATE_COLUMNS)
        .eq("user_id", userId)
        .eq("status", "active")
        .maybeSingle();
      if (error) throw readFailed("mandate", error);
      return data as Mandate | null;
    },

    async product(productId) {
      const { data, error } = await db()
        .from("products")
        .select(PRODUCT_COLUMNS)
        .eq("id", productId)
        .maybeSingle();
      if (error) throw readFailed("product", error);
      return data as CatalogProduct | null;
    },

    async standingOrder(orderId) {
      const { data, error } = await db()
        .from("standing_orders")
        .select(ORDER_COLUMNS)
        .eq("id", orderId)
        .maybeSingle();
      if (error) throw readFailed("standing order", error);
      return data as StandingOrderState | null;
    },

    async spentThisMonth(mandateId) {
      const { data, error } = await db().rpc("mandate_spent_this_month", { p_mandate_id: mandateId });
      if (error) throw readFailed("monthly spend", error);
      return Number(data ?? 0);
    },
  };
}

function readFailed(what: string, cause: { message: string }): Error {
  console.error(`[gateway] reading ${what} failed:`, cause.message);
  return new Error(`gateway could not read the ${what}`);
}
