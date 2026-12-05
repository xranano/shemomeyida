import { test } from "node:test";
import assert from "node:assert/strict";
import type { PurchaseRequest } from "@/lib/contracts";
import type { ChargeInput, ChargeResult } from "@/lib/payments/charge";
import { assess } from "./index";
import type { AuditPayload } from "./audit";
import { processPurchase, type PurchaseDeps, type StoredPurchase } from "./purchase";
import { createSlidingWindowLimiter, type RateLimiter } from "./rateLimit";
import { anOrder, chatRequest, orderRequest, world } from "./testWorld";

/** In-memory stand-ins for the database, the card charge and the shop. */
function fakes(
  options: {
    worldData?: Parameters<typeof world>[0];
    chargeFails?: boolean;
    shopFails?: boolean;
    slotsLeft?: number;
    rateLimiter?: RateLimiter;
  } = {},
) {
  const purchases = new Map<string, StoredPurchase>();
  const charges: ChargeInput[] = [];
  const shopOrders: string[] = [];
  const audit: string[] = [];
  const auditPayloads: AuditPayload[] = [];
  let assessCalls = 0;
  let slotsLeft = options.slotsLeft ?? 1;
  const readers = world(options.worldData);

  const deps: PurchaseDeps = {
    assess: (request) => {
      assessCalls += 1;
      return assess(request, readers);
    },
    purchases: {
      async find(id) {
        return purchases.get(id) ?? null;
      },
      async insert(row) {
        if (purchases.has(row.id)) return "exists";
        purchases.set(row.id, { ...row });
        return "inserted";
      },
      async setShopOrder(id, shopOrderId) {
        purchases.get(id)!.shop_order_id = shopOrderId;
      },
    },
    orderSlots: {
      async claim() {
        if (slotsLeft <= 0) return false;
        slotsLeft -= 1;
        return true;
      },
      async release() {
        slotsLeft += 1;
      },
    },
    async charge(input): Promise<ChargeResult> {
      const row = purchases.get(input.purchaseId)!;
      if (row.status !== "approved") return { ok: row.status === "charged" };
      charges.push(input);
      if (options.chargeFails) {
        row.status = "failed";
        return { ok: false, reason: "payment_failed", message_ka: "ბარათმა უარი თქვა.", error: "card_declined" };
      }
      row.status = "charged";
      row.charged_total = input.amount;
      return { ok: true, providerPaymentId: "pay-1" };
    },
    shop: {
      async place(productId, purchaseId) {
        if (options.shopFails) return { ok: false, error: "out_of_stock" };
        shopOrders.push(`${productId}:${purchaseId}`);
        return { ok: true, orderId: `shop-order-${shopOrders.length}` };
      },
    },
    async audit(event, payload) {
      audit.push(event);
      auditPayloads.push(payload);
      return true;
    },
    // Lets every request through unless a test brings its own limiter.
    rateLimiter: options.rateLimiter ?? { allow: () => true },
  };
  return { deps, purchases, charges, shopOrders, audit, auditPayloads, assessCalls: () => assessCalls };
}

test("an approved chat purchase is recorded, charged once at the catalog price, and ordered from the shop", async () => {
  const { deps, purchases, charges, shopOrders } = fakes();

  const result = await processPurchase(chatRequest({ claimed_total: 1 }), deps);

  assert.equal(result.decision, "approved");
  assert.equal(result.charged_total, 44_400);
  assert.deepEqual(charges, [{ purchaseId: result.purchase_id, userId: "user-1", amount: 44_400 }]);
  assert.equal(shopOrders.length, 1);
  const row = purchases.get(result.purchase_id!)!;
  assert.equal(row.mandate_id, "mandate-1");
  assert.equal(row.product_name, "AirPods 4");
  assert.equal(row.claimed_total, 1, "the claimed total is kept for the record only");
  assert.equal(row.shop_order_id, "shop-order-1");
});

test("a denied purchase is recorded but never charged or ordered", async () => {
  const { deps, purchases, charges, shopOrders } = fakes({ worldData: { mandate: null } });

  const result = await processPurchase(chatRequest(), deps);

  assert.equal(result.decision, "denied");
  assert.equal(result.reason, "mandate_inactive");
  assert.equal(charges.length, 0);
  assert.equal(shopOrders.length, 0);
  assert.equal(purchases.get(result.purchase_id!)!.status, "denied");
});

test("retrying with the same request_id returns the first result and charges only once", async () => {
  const { deps, charges, shopOrders } = fakes();
  const request: PurchaseRequest = chatRequest({ request_id: "chat-42" });

  const first = await processPurchase(request, deps);
  const retry = await processPurchase(request, deps);

  assert.equal(retry.purchase_id, first.purchase_id);
  assert.equal(retry.decision, "approved");
  assert.equal(retry.charged_total, 44_400);
  assert.equal(charges.length, 1);
  assert.equal(shopOrders.length, 1);
});

test("the same request_id from two different users makes two separate purchases", async () => {
  const { deps } = fakes();
  const mine = await processPurchase(chatRequest({ request_id: "same" }), deps);
  const theirs = await processPurchase(chatRequest({ request_id: "same", user_id: "user-2" }), deps);
  assert.notEqual(mine.purchase_id, theirs.purchase_id);
});

test("a retry after a crash between recording and charging finishes the charge exactly once", async () => {
  const { deps, charges, shopOrders } = fakes();
  const realCharge = deps.charge;
  deps.charge = async () => {
    throw new Error("server died");
  };
  const request = chatRequest({ request_id: "crashy" });
  await assert.rejects(processPurchase(request, deps));

  deps.charge = realCharge;
  const retry = await processPurchase(request, deps);

  assert.equal(retry.decision, "approved");
  assert.equal(retry.charged_total, 44_400);
  assert.equal(charges.length, 1);
  assert.equal(shopOrders.length, 1);
});

test("a declined card ends as payment_failed with the payment's Georgian message, and no shop order", async () => {
  const { deps, shopOrders } = fakes({ chargeFails: true });

  const result = await processPurchase(chatRequest(), deps);

  assert.equal(result.decision, "denied");
  assert.equal(result.reason, "payment_failed");
  assert.equal(result.message_ka, "ბარათმა უარი თქვა.");
  assert.ok(result.message_en);
  assert.equal(result.charged_total, null);
  assert.equal(shopOrders.length, 0);
});

test("an approved standing-order purchase takes a slot; when none is left it is denied and not charged", async () => {
  const { deps, charges } = fakes({ slotsLeft: 1 });

  const first = await processPurchase(orderRequest({ request_id: "tick-1" }), deps);
  const second = await processPurchase(orderRequest({ request_id: "tick-2" }), deps);

  assert.equal(first.decision, "approved");
  assert.equal(second.decision, "denied");
  assert.equal(second.reason, "order_expired");
  assert.equal(charges.length, 1);
});

test("a purchase that needs the user's approval is recorded, takes no slot, and is not charged", async () => {
  const worldData = { orders: [anOrder({ max_total: 40_000 })] };
  const { deps, purchases, charges } = fakes({ worldData, slotsLeft: 1 });

  const result = await processPurchase(orderRequest(), deps);

  assert.equal(result.decision, "needs_approval");
  assert.equal(purchases.get(result.purchase_id!)!.status, "needs_approval");
  assert.equal(charges.length, 0);
  assert.equal(await deps.orderSlots.claim("order-1"), true, "the slot is still free");
});

test("when the shop order fails after the charge, the purchase stays charged and the user is told", async () => {
  const { deps, purchases, audit } = fakes({ shopFails: true });

  const result = await processPurchase(chatRequest(), deps);

  assert.equal(result.decision, "approved");
  assert.equal(result.charged_total, 44_400);
  assert.ok(result.message_ka, "the user learns the shop order is pending");
  assert.ok(result.message_en);
  assert.equal(purchases.get(result.purchase_id!)!.shop_order_id, null);
  assert.ok(audit.includes("shop_order_failed"));
});

test("a retry that finds the charge still in progress is not reported as a failed payment", async () => {
  const { deps } = fakes();
  deps.charge = async () => ({ ok: false, error: "in_progress" });

  const result = await processPurchase(chatRequest(), deps);

  assert.equal(result.decision, "approved");
  assert.equal(result.reason, null);
});

test("a completed purchase leaves decision, charge and shop order in the audit chain, in that order", async () => {
  const { deps, audit } = fakes();
  await processPurchase(chatRequest(), deps);
  assert.deepEqual(audit, ["decision", "charge_succeeded", "shop_order_placed"]);
});

test("if the purchase can't be recorded, a denial is still returned but an approval is never charged", async () => {
  const denied = fakes({ worldData: { mandate: null } });
  denied.deps.purchases.insert = async () => {
    throw new Error("constraint violation");
  };
  const denial = await processPurchase(chatRequest(), denied.deps);
  assert.equal(denial.decision, "denied");

  const approved = fakes();
  approved.deps.purchases.insert = async () => {
    throw new Error("database down");
  };
  await assert.rejects(processPurchase(chatRequest(), approved.deps));
  assert.equal(approved.charges.length, 0);
});

test("a standing-order purchase that can't be recorded gives its slot back", async () => {
  const { deps } = fakes({ slotsLeft: 1 });
  deps.purchases.insert = async () => {
    throw new Error("database down");
  };
  await assert.rejects(processPurchase(orderRequest(), deps));
  assert.equal(await deps.orderSlots.claim("order-1"), true, "the slot is free again");
});

// I8: per-user rate limit (5 purchase requests per rolling minute).

function fiveAMinute(clock = { now: () => 1_000_000 }) {
  return createSlidingWindowLimiter({ limit: 5, windowMs: 60_000, now: () => clock.now() });
}

test("the 6th purchase request from one user inside a minute is refused, not assessed and not charged", async () => {
  const { deps, charges, purchases, assessCalls } = fakes({ rateLimiter: fiveAMinute(), worldData: { mandate: null } });
  for (let i = 0; i < 5; i += 1) await processPurchase(chatRequest(), deps);
  const assessedBefore = assessCalls();
  const rowsBefore = purchases.size;

  const sixth = await processPurchase(chatRequest(), deps);

  assert.equal(sixth.decision, "denied");
  assert.equal(sixth.purchase_id, null, "no purchase exists, so no id is handed out");
  assert.equal(sixth.reason, "rate_limited");
  assert.equal(sixth.charged_total, null);
  assert.ok(sixth.message_ka && sixth.message_en);
  assert.equal(assessCalls(), assessedBefore, "a refused request never reaches the gateway checks");
  assert.equal(purchases.size, rowsBefore, "a refused request is not recorded in purchases");
  assert.equal(charges.length, 0);
});

test("one user hitting the purchase rate limit does not affect another user", async () => {
  const { deps } = fakes({ rateLimiter: fiveAMinute(), worldData: { mandate: null } });
  for (let i = 0; i < 6; i += 1) await processPurchase(chatRequest(), deps);

  const otherUser = await processPurchase(chatRequest({ user_id: "user-2" }), deps);

  assert.notEqual(otherUser.reason, "rate_limited");
});

test("once a minute has passed, the same user can buy again", async () => {
  let nowMs = 1_000_000;
  const { deps } = fakes({ rateLimiter: fiveAMinute({ now: () => nowMs }), worldData: { mandate: null } });
  for (let i = 0; i < 6; i += 1) await processPurchase(chatRequest(), deps);

  nowMs += 60_000;
  const later = await processPurchase(chatRequest(), deps);

  assert.notEqual(later.reason, "rate_limited");
});

test("retrying an existing request_id is not counted and still returns the stored result", async () => {
  const { deps, charges } = fakes({ rateLimiter: fiveAMinute() });
  const request = chatRequest({ request_id: "chat-7" });
  const first = await processPurchase(request, deps);

  const retries = [];
  for (let i = 0; i < 10; i += 1) retries.push(await processPurchase(request, deps));

  assert.ok(retries.every((retry) => retry.decision === "approved" && retry.purchase_id === first.purchase_id));
  assert.equal(charges.length, 1);
  const fresh = await processPurchase(chatRequest({ request_id: "chat-8" }), deps);
  assert.notEqual(fresh.reason, "rate_limited", "only the first request used up a slot");
});

test("a rate-limited request is written to the audit chain with the user id only", async () => {
  const { deps, audit, auditPayloads } = fakes({ rateLimiter: fiveAMinute(), worldData: { mandate: null } });
  for (let i = 0; i < 6; i += 1) await processPurchase(chatRequest(), deps);

  assert.equal(audit.at(-1), "rate_limited");
  assert.deepEqual(auditPayloads.at(-1), { user_id: "user-1" });
});
