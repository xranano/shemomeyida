import type { Decision, Product, PurchaseRequest, PurchaseResult, ReasonCode, Tetri } from "@/lib/contracts";
import { notifyPurchase } from "@/lib/email/notify";
import { processPurchase } from "@/lib/gateway/purchase";
import { listProducts } from "@/lib/shop/catalog";
import {
  loadLastAttempts,
  loadWatchableOrders,
  recordAttempt,
  type LastAttempt,
  type WatchedOrder,
} from "./orders";

// Nino (N4): load active, confirmed standing orders, read the catalog, and call
// the gateway with source "standing_order" for each order whose condition is met.
//
// The watcher only proposes; the gateway decides and re-checks everything.
// Condition: a visible, in-stock, new product with the order's model whose
// price + delivery is at or below max_total. The cheapest such offer is chosen.
//
// It never asks twice for the same thing:
// - while the last attempt is still waiting (needs_approval, pending, charging)
// - for the same product at the same total it already tried
// A new price or a different product counts as a new offer.

export interface TickResult {
  checked: number;
  fired: number;
  results: {
    order_id: string;
    product_id: string;
    total: Tetri;
    decision: Decision;
    reason: ReasonCode | null;
  }[];
}

const WAITING_STATUSES = new Set(["needs_approval", "pending", "charging"]);

function total(p: Product): Tetri {
  return p.price + p.delivery_fee;
}

function sameModel(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** The cheapest product that meets the order's condition, or null. */
export function bestOffer(order: WatchedOrder, products: Product[]): Product | null {
  const matches = products
    .filter(
      (p) =>
        p.in_stock &&
        p.condition === order.condition &&
        sameModel(p.model, order.model) &&
        total(p) <= order.max_total,
    )
    .sort((a, b) => total(a) - total(b));
  return matches[0] ?? null;
}

/** True when the watcher should not call the gateway for this offer again. */
export function alreadyTried(offer: Product, last: LastAttempt | undefined): boolean {
  if (!last) return false;
  if (WAITING_STATUSES.has(last.status)) return true;
  return last.product_id === offer.id && last.total === total(offer);
}

/** What a tick reads and calls. Tests pass fakes; tick() uses the database, the gateway and email. */
export interface WatcherDeps {
  loadOrders(): Promise<WatchedOrder[]>;
  listProducts(): Promise<Product[]>;
  loadLastAttempts(orderIds: string[]): Promise<Map<string, LastAttempt>>;
  purchase(request: PurchaseRequest): Promise<PurchaseResult>;
  notify(request: PurchaseRequest, result: PurchaseResult): Promise<unknown>;
  recordAttempt(order: WatchedOrder, attempt: LastAttempt): Promise<void>;
}

const defaultDeps: WatcherDeps = {
  loadOrders: () => loadWatchableOrders(),
  listProducts: () => listProducts(),
  loadLastAttempts,
  purchase: (request) => processPurchase(request),
  notify: notifyPurchase,
  recordAttempt,
};

export async function runTick(deps: WatcherDeps = defaultDeps): Promise<TickResult> {
  const orders = await deps.loadOrders();
  const result: TickResult = { checked: orders.length, fired: 0, results: [] };
  if (orders.length === 0) return result;

  const [products, lastAttempts] = await Promise.all([
    deps.listProducts(),
    deps.loadLastAttempts(orders.map((o) => o.id)),
  ]);

  for (const order of orders) {
    const offer = bestOffer(order, products);
    if (!offer || alreadyTried(offer, lastAttempts.get(order.id))) continue;

    const request: PurchaseRequest = {
      user_id: order.user_id,
      source: "standing_order",
      standing_order_id: order.id,
      shop_id: offer.shop_id,
      product_id: offer.id,
      claimed_total: total(offer),
    };
    // decide → claim the order's slot → record → charge once → shop order → audit (Ilo's I2).
    // One order failing must not stop the others: log it, and the next tick tries again.
    let decision: PurchaseResult;
    try {
      decision = await deps.purchase(request);
    } catch (error) {
      console.error(
        "[watcher] purchase_error",
        JSON.stringify({ order_id: order.id, product_id: offer.id, error: error instanceof Error ? error.message : "unknown" }),
      );
      continue;
    }
    await deps.notify(request, decision);
    await deps.recordAttempt(order, {
      product_id: offer.id,
      total: total(offer),
      decision: decision.decision,
      status: decision.decision,
    });

    result.fired += 1;
    result.results.push({
      order_id: order.id,
      product_id: offer.id,
      total: total(offer),
      decision: decision.decision,
      reason: decision.reason,
    });
  }
  return result;
}

// One tick at a time per server: a price change and the pinger arriving
// together share the running tick instead of firing twice.
const globalTick = globalThis as unknown as { __watcherTick?: Promise<TickResult> };

export async function tick(): Promise<TickResult> {
  globalTick.__watcherTick ??= runTick().finally(() => {
    globalTick.__watcherTick = undefined;
  });
  return globalTick.__watcherTick;
}
