import { db } from "@/lib/db";
import type { StandingOrder } from "@/lib/contracts";

export type OrderRow = StandingOrder & {
  purchases_made: number;
  confirmed_at: string | null;
  created_at: string;
  mandates: { allowed_shops: string[] } | null;
};

const COLUMNS =
  "id, user_id, mandate_id, description, model, condition, max_total, deadline, max_purchases, status, purchases_made, confirmed_at, created_at, mandates(allowed_shops)";

/** One of the user's orders, or null. Another user's order id reads as "not found". */
export async function getOrder(userId: string, orderId: string): Promise<OrderRow | null> {
  // standing_orders.id is a uuid: anything else is simply not an order (and would be a DB error).
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const { data, error } = await db()
    .from("standing_orders")
    .select(COLUMNS)
    .eq("user_id", userId)
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new Error(`standing_orders: ${error.message}`);
  return (data as unknown as OrderRow) ?? null;
}

export async function listOrders(userId: string): Promise<OrderRow[]> {
  const { data, error } = await db()
    .from("standing_orders")
    .select(COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`standing_orders: ${error.message}`);
  return (data ?? []) as unknown as OrderRow[];
}
