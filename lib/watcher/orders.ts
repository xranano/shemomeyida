import type { Decision, StandingOrder, Tetri } from "@/lib/contracts";
import { db } from "@/lib/db";

// Nino (N4): where the watcher reads standing orders and what it tried last.
// With SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set: the standing_orders and
// purchases tables (U1). Without them: one in-memory demo order, so the watcher
// can be tried locally before the database is connected.

/** A standing order as the watcher sees it: the contract plus the slot counter. */
export interface WatchedOrder extends StandingOrder {
  purchases_made: number;
  confirmed_at: string | null;
}

/** The latest purchase attempt the watcher knows about for one order. */
export interface LastAttempt {
  product_id: string;
  total: Tetri;
  decision: Decision;
  /** purchases.status in the database; equals decision in memory. */
  status: string;
}

export function usingDatabase(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

// ---------------------------------------------------------------- in memory

interface MemoryState {
  orders: WatchedOrder[];
  attempts: Map<string, LastAttempt>;
}

const globalState = globalThis as unknown as { __watcherState?: MemoryState };

function demoOrders(): WatchedOrder[] {
  return [
    {
      id: "order-demo",
      user_id: "user-demo",
      mandate_id: "mandate-demo",
      description: "იყიდე ახალი AirPods 4, თუ მიწოდებით 450 ლარი ან ნაკლები ღირს",
      model: "AirPods 4",
      condition: "new",
      max_total: 45000,
      deadline: "2026-12-31T23:59:59Z",
      max_purchases: 1,
      status: "active",
      purchases_made: 0,
      confirmed_at: new Date().toISOString(),
    },
  ];
}

function memory(): MemoryState {
  globalState.__watcherState ??= { orders: demoOrders(), attempts: new Map() };
  return globalState.__watcherState;
}

/** Restores the in-memory demo order and forgets attempts (price editor reset). */
export function resetMemoryOrders(): void {
  globalState.__watcherState = { orders: demoOrders(), attempts: new Map() };
}

// ------------------------------------------------------------------ public

/** Active, confirmed orders that are before their deadline and have a free slot. */
export async function loadWatchableOrders(now = new Date()): Promise<WatchedOrder[]> {
  let orders: WatchedOrder[];
  if (usingDatabase()) {
    const { data, error } = await db()
      .from("standing_orders")
      .select(
        "id, user_id, mandate_id, description, model, condition, max_total, deadline, max_purchases, status, purchases_made, confirmed_at",
      )
      .eq("status", "active")
      .not("confirmed_at", "is", null)
      .gt("deadline", now.toISOString());
    if (error) throw new Error(`standing_orders: ${error.message}`);
    orders = (data ?? []) as WatchedOrder[];
  } else {
    orders = memory().orders.map((o) => ({ ...o }));
  }
  return orders.filter(
    (o) =>
      o.status === "active" &&
      o.confirmed_at !== null &&
      new Date(o.deadline) > now &&
      o.purchases_made < o.max_purchases,
  );
}

/** The latest attempt per order id. */
export async function loadLastAttempts(orderIds: string[]): Promise<Map<string, LastAttempt>> {
  if (orderIds.length === 0) return new Map();
  if (!usingDatabase()) return new Map(memory().attempts);

  const { data, error } = await db()
    .from("purchases")
    .select("standing_order_id, product_id, claimed_total, decision, status, created_at")
    .in("standing_order_id", orderIds)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`purchases: ${error.message}`);

  // Attempts seen by this server fill the gaps while the gateway does not yet
  // write purchases rows (I2); a database row always wins.
  const latest = new Map<string, LastAttempt>(
    [...memory().attempts].filter(([id]) => orderIds.includes(id)),
  );
  const fromDb = new Set<string>();
  for (const row of data ?? []) {
    if (fromDb.has(row.standing_order_id)) continue; // rows are newest first
    fromDb.add(row.standing_order_id);
    latest.set(row.standing_order_id, {
      product_id: row.product_id,
      total: row.claimed_total,
      decision: row.decision,
      status: row.status,
    });
  }
  return latest;
}

/**
 * Records what the gateway said, in memory. In the database the gateway also
 * writes the purchases row and uses the order's slot (I2); in memory mode this
 * uses the slot itself and finishes the order when it is full.
 */
export async function recordAttempt(order: WatchedOrder, attempt: LastAttempt): Promise<void> {
  const state = memory();
  state.attempts.set(order.id, attempt);
  if (usingDatabase() || attempt.decision !== "approved") return;
  const stored = state.orders.find((o) => o.id === order.id);
  if (!stored) return;
  stored.purchases_made += 1;
  if (stored.purchases_made >= stored.max_purchases) stored.status = "done";
}
