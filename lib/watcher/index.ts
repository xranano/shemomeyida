import type { Decision, Product, PurchaseRequest, PurchaseResult, ReasonCode, Tetri } from "@/lib/contracts";
import { notifyPurchase } from "@/lib/email/notify";
import { processPurchase } from "@/lib/gateway/purchase";
import { listWatchProducts, type WatchProduct } from "@/lib/shop/catalog";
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
// Approval (I4): with nothing within the limit, the watcher also proposes the
// cheapest offer up to 10% over max_total, but only if that product's price
// changed after the order was confirmed. The gateway then asks the user
// (needs_approval). A price that was already over the limit when the user
// confirmed never asks: they set the limit knowing it.
//
// It never asks twice for the same thing:
// - while the last attempt is still in flight (pending, charging)
// - while an approval is waiting, except for an offer within the limit, which
//   is bought (the old approval then fails the gateway's slot check)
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

const IN_FLIGHT = new Set(["pending", "charging"]);

/** How far over max_total an offer may be and still be proposed for approval. */
export const APPROVAL_BAND = 0.1;

function total(p: Product): Tetri {
  return p.price + p.delivery_fee;
}

function sameModel(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function changedAfter(p: WatchProduct, iso: string | null): boolean {
  if (!p.changed_at || !iso) return false;
  return new Date(p.changed_at).getTime() > new Date(iso).getTime();
}

/**
 * The cheapest product that meets the order's condition; else the cheapest one
 * up to APPROVAL_BAND over the limit whose price changed after confirmation; else null.
 */
export function bestOffer(order: WatchedOrder, products: WatchProduct[]): WatchProduct | null {
  const candidates = products
    .filter((p) => p.in_stock && p.condition === order.condition && sameModel(p.model, order.model))
    .sort((a, b) => total(a) - total(b));
  const within = candidates.find((p) => total(p) <= order.max_total);
  if (within) return within;
  const band = Math.floor(order.max_total * (1 + APPROVAL_BAND));
  return candidates.find((p) => total(p) <= band && changedAfter(p, order.confirmed_at)) ?? null;
}

/** True when the watcher should not call the gateway for this offer again. */
export function alreadyTried(offer: Product, last: LastAttempt | undefined, maxTotal = Infinity): boolean {
  if (!last) return false;
  if (IN_FLIGHT.has(last.status)) return true;
  if (last.status === "needs_approval") return total(offer) > maxTotal;
  return last.product_id === offer.id && last.total === total(offer);
}

/** What a tick reads and calls. Tests pass fakes; tick() uses the database, the gateway and email. */
export interface WatcherDeps {
  loadOrders(): Promise<WatchedOrder[]>;
  listProducts(): Promise<WatchProduct[]>;
  loadLastAttempts(orderIds: string[]): Promise<Map<string, LastAttempt>>;
  purchase(request: PurchaseRequest): Promise<PurchaseResult>;
  notify(request: PurchaseRequest, result: PurchaseResult): Promise<unknown>;
  recordAttempt(order: WatchedOrder, attempt: LastAttempt): Promise<void>;
}

const defaultDeps: WatcherDeps = {
  loadOrders: () => loadWatchableOrders(),
  listProducts: () => listWatchProducts(),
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
    if (!offer || alreadyTried(offer, lastAttempts.get(order.id), order.max_total)) continue;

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
