import { db } from "@/lib/db";
import type { StandingOrder } from "@/lib/contracts";

export type OrderRow = StandingOrder & {
  purchases_made: number;
  confirmed_at: string | null;
  created_at: string;
  mandates: { allowed_shops: string[] } | null;
};

export async function listOrders(userId: string): Promise<OrderRow[]> {
  const { data, error } = await db()
    .from("standing_orders")
    .select(
      "id, user_id, mandate_id, description, model, condition, max_total, deadline, max_purchases, status, purchases_made, confirmed_at, created_at, mandates(allowed_shops)",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`standing_orders: ${error.message}`);
  return (data ?? []) as unknown as OrderRow[];
}
