import { test } from "node:test";
import assert from "node:assert/strict";
import { handlePurchase, type PurchaseHandlerDeps } from "./purchaseHandler";
import type { PurchaseRequest, PurchaseResult } from "@/lib/contracts";

const approved: PurchaseResult = {
  decision: "approved",
  reason: null,
  message_ka: null,
  message_en: null,
  purchase_id: "p-1",
  charged_total: null,
};

function deps(callerUserId: string | null) {
  const decided: PurchaseRequest[] = [];
  const handlerDeps: PurchaseHandlerDeps = {
    getCaller: async () => (callerUserId ? { userId: callerUserId, via: "mcp" } : null),
    purchase: async (req) => {
      decided.push(req);
      return approved;
    },
  };
  return { handlerDeps, decided };
}

function purchase(body: unknown): Request {
  return new Request("https://wallet.example/api/gateway/purchase", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const body = {
  user_id: "someone-else",
  source: "chat",
  standing_order_id: null,
  shop_id: "shop-1",
  product_id: "prod-1",
  claimed_total: 1,
};

test("an anonymous purchase is refused with 401 and never reaches the gateway", async () => {
  const { handlerDeps, decided } = deps(null);

  const response = await handlePurchase(purchase(body), handlerDeps);

  assert.equal(response.status, 401);
  const json = await response.json();
  assert.equal(json.error, "unauthorized");
  assert.ok(json.message_ka.length > 0);
  assert.equal(decided.length, 0);
});

test("buys for the signed-in caller, ignoring the user_id in the body", async () => {
  const { handlerDeps, decided } = deps("user-42");

  const response = await handlePurchase(purchase(body), handlerDeps);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), approved);
  assert.equal(decided[0].user_id, "user-42");
});

test("a malformed body gets 400 bad_request and never reaches the gateway", async () => {
  const { handlerDeps, decided } = deps("user-42");

  const response = await handlePurchase(purchase({ product_id: 5 }), handlerDeps);

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "bad_request");
  assert.equal(decided.length, 0);
});

test("passes the caller's request_id on, so a retried request can't charge twice", async () => {
  const { handlerDeps, decided } = deps("user-42");

  await handlePurchase(purchase({ ...body, request_id: "buy-7" }), handlerDeps);

  assert.equal(decided[0].request_id, "buy-7");
});
