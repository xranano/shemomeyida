import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { db } from "@/lib/db";
import type { StandingOrder } from "@/lib/contracts";
import { isFutureIso, toIso, WalletError } from "./errors";
import { getActiveMandate } from "./mandates";

// Standing orders and their state machine. transitionOrder() is the only place
// an order changes status; the route, the MCP tools and the email link all use it.

type OrderStatus = StandingOrder["status"];
export type OrderAction = "confirm" | "pause" | "resume" | "cancel";
/** Who asks: a signed-in human (or a signed email link), or the agent. */
export type Actor = "human" | "agent";

const TRANSITIONS: Record<OrderAction, { from: readonly OrderStatus[]; to: OrderStatus; agent: boolean }> = {
  confirm: { from: ["pending_confirmation"], to: "active", agent: false },
  pause: { from: ["active"], to: "paused", agent: true },
  resume: { from: ["paused"], to: "active", agent: false },
  cancel: { from: ["pending_confirmation", "active", "paused"], to: "cancelled", agent: true },
};

/** The status after `action`, or null when the table doesn't allow it. */
export function nextStatus(from: OrderStatus, action: OrderAction): OrderStatus | null {
  const rule = TRANSITIONS[action];
  return rule.from.includes(from) ? rule.to : null;
}

/** Whether the agent may take this action at all. */
export function agentMay(action: OrderAction): boolean {
  return TRANSITIONS[action].agent;
}

const COLUMNS = "id, user_id, mandate_id, description, model, condition, max_total, deadline, max_purchases, status";

const orderRow = z.object({
  id: z.string(),
  user_id: z.string(),
  mandate_id: z.string(),
  description: z.string(),
  model: z.string(),
  condition: z.literal("new"),
  max_total: z.number().int(),
  deadline: z.string(),
  max_purchases: z.number().int(),
  status: z.enum(["pending_confirmation", "active", "paused", "done", "cancelled"]),
});

function toOrder(row: unknown): StandingOrder {
  const o = orderRow.parse(row);
  return { ...o, deadline: toIso(o.deadline) };
}

export const orderStatus = orderRow.shape.status;

export const createOrderInput = z.object({
  description: z.string().trim().min(1).max(500),
  model: z.string().trim().min(1).max(200),
  max_total: z.number().int().positive(),
  deadline: z.string().refine(isFutureIso, "must be an ISO date in the future"),
  max_purchases: z.number().int().min(1).optional(),
});
export type CreateOrderInput = z.infer<typeof createOrderInput>;

export const transitionInput = z.object({
  id: z.string().min(1),
  action: z.enum(["confirm", "pause", "resume", "cancel"]),
});

/** The user's orders, newest first, optionally of one status. */
export async function listOrders(
  userId: string,
  status?: OrderStatus,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<StandingOrder[]> {
  let query = deps.db.from("standing_orders").select(COLUMNS).eq("user_id", userId);
  if (status) query = query.eq("status", status);
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) throw new Error(`listing orders failed (${error.code})`);
  return (data ?? []).map(toOrder);
}

/** A new order under the active mandate, waiting for the human to confirm it. Agent or human. */
export async function createOrder(
  userId: string,
  input: CreateOrderInput,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<StandingOrder> {
  const mandate = await getActiveMandate(userId, deps);
  if (!mandate) throw new WalletError("no_mandate");

  const { data, error } = await deps.db
    .from("standing_orders")
    .insert({
      user_id: userId,
      mandate_id: mandate.id,
      description: input.description,
      model: input.model,
      condition: "new",
      max_total: input.max_total,
      deadline: new Date(input.deadline).toISOString(),
      max_purchases: input.max_purchases ?? 1,
      status: "pending_confirmation",
    })
    .select(COLUMNS)
    .single();
  if (error || !data) throw new Error(`creating the order failed (${error?.code ?? "no row"})`);
  return toOrder(data);
}

/**
 * Moves the user's order along the state machine.
 * `by` defaults to "agent", the smaller set of powers; human callers pass "human".
 * Throws forbidden (agent on confirm/resume), not_found, or bad_transition.
 */
export async function transitionOrder(
  userId: string,
  orderId: string,
  action: OrderAction,
  by: Actor = "agent",
  deps: { db: SupabaseClient } = { db: db() },
): Promise<StandingOrder> {
  if (by === "agent" && !agentMay(action)) throw new WalletError("forbidden");

  const current = await findOrder(deps.db, orderId, userId);
  if (!current) throw new WalletError("not_found");
  const to = nextStatus(current.status, action);
  if (!to) throw new WalletError("bad_transition", { from: current.status, action });

  const change: Record<string, string> = { status: to };
  if (action === "confirm") change.confirmed_at = new Date().toISOString();

  const { data, error } = await deps.db
    .from("standing_orders")
    .update(change)
    .eq("id", orderId)
    .eq("user_id", userId)
    .eq("status", current.status)
    .select(COLUMNS)
    .maybeSingle();
  if (error) throw new Error(`changing the order failed (${error.code})`);
  if (!data) {
    // Someone else moved it first (the watcher finishing it, a second click).
    const now = await findOrder(deps.db, orderId, userId);
    throw new WalletError("bad_transition", { from: now?.status ?? current.status, action });
  }
  return toOrder(data);
}

/** Cancels the user's order. The agent may do this. */
export function cancelOrder(
  userId: string,
  orderId: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<StandingOrder> {
  return transitionOrder(userId, orderId, "cancel", "agent", deps);
}

/**
 * Confirms an order from the signed email link (N6). The caller must have checked the
 * link's signature and expiry first: this function trusts the order id it is given.
 */
export async function confirmOrderById(
  orderId: string,
  deps: { db: SupabaseClient } = { db: db() },
): Promise<StandingOrder> {
  const { data, error } = await deps.db.from("standing_orders").select("user_id").eq("id", orderId).maybeSingle();
  if (error) throw new Error(`reading the order failed (${error.code})`);
  if (!data) throw new WalletError("not_found");
  const { user_id } = z.object({ user_id: z.string() }).parse(data);
  return transitionOrder(user_id, orderId, "confirm", "human", deps);
}

async function findOrder(client: SupabaseClient, orderId: string, userId: string): Promise<StandingOrder | null> {
  const { data, error } = await client
    .from("standing_orders")
    .select(COLUMNS)
    .eq("id", orderId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`reading the order failed (${error.code})`);
  return data ? toOrder(data) : null;
}
