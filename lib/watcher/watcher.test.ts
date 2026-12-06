import { test } from "node:test";
import assert from "node:assert/strict";
import type { PurchaseRequest, PurchaseResult } from "@/lib/contracts";
import type { WatchProduct } from "@/lib/shop/catalog";
import { runTick, type WatcherDeps } from "./index";
import type { LastAttempt, WatchedOrder } from "./orders";

function order(id: string, overrides: Partial<WatchedOrder> = {}): WatchedOrder {
  return {
    id,
    user_id: "user-1",
    mandate_id: "mandate-1",
    description: "AirPods 4 under 450 GEL",
    model: "AirPods 4",
    condition: "new",
    max_total: 45000,
    deadline: "2099-01-01T00:00:00Z",
    max_purchases: 1,
    status: "active",
    purchases_made: 0,
    confirmed_at: "2026-12-06T08:00:00Z",
    ...overrides,
  };
}

function product(id: string, price: number, overrides: Partial<WatchProduct> = {}): WatchProduct {
  return {
    id,
    shop_id: "shop-a",
    name: "Apple AirPods 4",
    model: "AirPods 4",
    condition: "new",
    price,
    delivery_fee: 500,
    currency: "GEL",
    in_stock: true,
    description: "",
    ...overrides,
  };
}

const approved: PurchaseResult = {
  decision: "approved",
  reason: null,
  message_ka: null,
  message_en: null,
  purchase_id: "pur_1",
  charged_total: 43900,
};

function fakes(options: {
  orders: WatchedOrder[];
  products: WatchProduct[];
  last?: Map<string, LastAttempt>;
  purchase?: (request: PurchaseRequest) => Promise<PurchaseResult>;
}) {
  const calls = {
    purchase: [] as PurchaseRequest[],
    notify: [] as PurchaseRequest[],
    recorded: [] as [string, LastAttempt][],
  };
  const deps: WatcherDeps = {
    loadOrders: async () => options.orders,
    listProducts: async () => options.products,
    loadLastAttempts: async () => options.last ?? new Map(),
    purchase: async (request) => {
      calls.purchase.push(request);
      return options.purchase ? options.purchase(request) : approved;
    },
    notify: async (request) => {
      calls.notify.push(request);
    },
    recordAttempt: async (o, attempt) => {
      calls.recorded.push([o.id, attempt]);
    },
  };
  return { calls, deps };
}

test("a met condition becomes a standing-order purchase through processPurchase", async () => {
  const { calls, deps } = fakes({ orders: [order("so-1")], products: [product("airpods", 43400)] });
  const result = await runTick(deps);

  assert.deepEqual(calls.purchase, [
    {
      user_id: "user-1",
      source: "standing_order",
      standing_order_id: "so-1",
      shop_id: "shop-a",
      product_id: "airpods",
      claimed_total: 43900,
    },
  ]);
  assert.equal(calls.notify.length, 1);
  assert.deepEqual(calls.recorded, [["so-1", { product_id: "airpods", total: 43900, decision: "approved", status: "approved" }]]);
  assert.equal(result.fired, 1);
  assert.deepEqual(result.results, [
    { order_id: "so-1", product_id: "airpods", total: 43900, decision: "approved", reason: null },
  ]);
});

test("the same offer it already tried is not sent again", async () => {
  const last = new Map([["so-1", { product_id: "airpods", total: 43900, decision: "denied" as const, status: "denied" }]]);
  const { calls, deps } = fakes({ orders: [order("so-1")], products: [product("airpods", 43400)], last });
  const result = await runTick(deps);
  assert.equal(calls.purchase.length, 0);
  assert.equal(result.fired, 0);
});

test("one order's purchase throwing does not stop the others, and sends no email for it", async () => {
  const { calls, deps } = fakes({
    orders: [order("so-broken"), order("so-ok")],
    products: [product("airpods", 43400)],
    purchase: async (request) => {
      if (request.standing_order_id === "so-broken") throw new Error("purchases: insert failed");
      return approved;
    },
  });
  const result = await runTick(deps);

  assert.equal(calls.purchase.length, 2);
  assert.deepEqual(calls.notify.map((r) => r.standing_order_id), ["so-ok"]);
  assert.deepEqual(calls.recorded.map(([id]) => id), ["so-ok"]);
  assert.equal(result.fired, 1);
  assert.equal(result.results[0].order_id, "so-ok");
});

test("a refusal is recorded so the watcher doesn't ask again for the same offer", async () => {
  const denied: PurchaseResult = {
    decision: "denied",
    reason: "over_limit",
    message_ka: "ლიმიტი",
    message_en: "Over the limit",
    purchase_id: "pur_3",
    charged_total: null,
  };
  const { calls, deps } = fakes({
    orders: [order("so-1")],
    products: [product("airpods", 43400)],
    purchase: async () => denied,
  });
  const result = await runTick(deps);
  assert.deepEqual(calls.recorded, [["so-1", { product_id: "airpods", total: 43900, decision: "denied", status: "denied" }]]);
  assert.deepEqual(result.results[0], { order_id: "so-1", product_id: "airpods", total: 43900, decision: "denied", reason: "over_limit" });
});

// ---------------------------------------------------------------- approval band (I4)
// Order: AirPods 4, max 450.00 (45000), confirmed 2026-12-06T08:00Z. Band: up to 495.00.

const BEFORE = "2026-12-06T07:00:00Z";
const AFTER = "2026-12-06T09:00:00Z";

test("over the limit but changed after confirmation: proposed, so the gateway can ask the user", async () => {
  const { calls, deps } = fakes({
    orders: [order("so-1")],
    products: [product("airpods", 46500, { changed_at: AFTER })], // 470.00
  });
  await runTick(deps);
  assert.equal(calls.purchase.length, 1);
  assert.equal(calls.purchase[0].claimed_total, 47000);
});

test("over the limit already when confirmed (the AirPods demo): not proposed", async () => {
  const { calls, deps } = fakes({
    orders: [order("so-1")],
    products: [product("airpods", 46900, { changed_at: BEFORE })], // 474.00
  });
  await runTick(deps);
  assert.equal(calls.purchase.length, 0);
});

test("more than 10% over: not proposed even after a change", async () => {
  const { calls, deps } = fakes({
    orders: [order("so-1")],
    products: [product("airpods", 49100, { changed_at: AFTER })], // 496.00
  });
  await runTick(deps);
  assert.equal(calls.purchase.length, 0);
});

test("within the limit wins over the band", async () => {
  const { calls, deps } = fakes({
    orders: [order("so-1")],
    products: [
      product("over", 46500, { changed_at: AFTER }),
      product("within", 43400, { changed_at: BEFORE }),
    ],
  });
  await runTick(deps);
  assert.deepEqual(calls.purchase.map((r) => r.product_id), ["within"]);
});

test("a waiting approval blocks more over-limit asks but not a price drop within the limit", async () => {
  const last = new Map([["so-1", { product_id: "airpods", total: 47000, decision: "needs_approval" as const, status: "needs_approval" }]]);
  const higher = fakes({ orders: [order("so-1")], products: [product("airpods", 47500, { changed_at: AFTER })], last });
  await runTick(higher.deps);
  assert.equal(higher.calls.purchase.length, 0);

  const drop = fakes({ orders: [order("so-1")], products: [product("airpods", 43900, { changed_at: AFTER })], last });
  await runTick(drop.deps);
  assert.deepEqual(drop.calls.purchase.map((r) => r.claimed_total), [44400]);
});

test("a purchase still charging blocks everything", async () => {
  const last = new Map([["so-1", { product_id: "airpods", total: 44400, decision: "approved" as const, status: "charging" }]]);
  const { calls, deps } = fakes({ orders: [order("so-1")], products: [product("airpods", 43000)], last });
  await runTick(deps);
  assert.equal(calls.purchase.length, 0);
});
