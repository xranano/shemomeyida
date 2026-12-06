import { test } from "node:test";
import assert from "node:assert/strict";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PurchaseRequest, PurchaseResult } from "@/lib/contracts";
import { registerTools, type BuyNowDeps } from "./tools";

type Handler = (args: Record<string, unknown>, extra: unknown) => Promise<{
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}>;

/** Registers the tools on a stand-in server and returns the buy_now handler. */
function buyNow(deps: BuyNowDeps): Handler {
  const handlers = new Map<string, Handler>();
  const server = {
    registerTool: (name: string, _config: unknown, handler: Handler) => handlers.set(name, handler),
  } as unknown as McpServer;
  registerTools(server, deps);
  const handler = handlers.get("buy_now");
  assert.ok(handler, "buy_now is registered");
  return handler;
}

const extra = { authInfo: { extra: { userId: "user-1" } } };
const args = { shop_id: "shop-a", product_id: "airpods-4", expected_total: 1 };

const charged: PurchaseResult = {
  decision: "approved",
  reason: null,
  message_ka: null,
  message_en: null,
  purchase_id: "pur_1",
  charged_total: 44400,
};

function recordingDeps(result: PurchaseResult | Error) {
  const calls = { purchase: [] as PurchaseRequest[], notify: [] as [PurchaseRequest, PurchaseResult][] };
  const deps: BuyNowDeps = {
    purchase: async (request) => {
      calls.purchase.push(request);
      if (result instanceof Error) throw result;
      return result;
    },
    notify: async (request, outcome) => {
      calls.notify.push([request, outcome]);
    },
  };
  return { calls, deps };
}

test("buy_now goes through processPurchase with the caller's own user id", async () => {
  const { calls, deps } = recordingDeps(charged);
  const response = await buyNow(deps)(args, extra);

  assert.deepEqual(calls.purchase, [
    {
      user_id: "user-1",
      source: "chat",
      standing_order_id: null,
      shop_id: "shop-a",
      product_id: "airpods-4",
      claimed_total: 1,
    },
  ]);
  assert.equal(response.isError, undefined);
  assert.equal(response.structuredContent?.decision, "approved");
  assert.equal(response.structuredContent?.purchase_id, "pur_1");
  assert.equal(response.structuredContent?.charged_total, 44400, "the catalog amount, not the claimed 1 tetri");
});

test("buy_now emails the user once, with the purchase's own result", async () => {
  const { calls, deps } = recordingDeps(charged);
  await buyNow(deps)(args, extra);
  assert.equal(calls.notify.length, 1);
  assert.equal(calls.notify[0][1], charged);
});

test("buy_now reports a refusal without retrying", async () => {
  const denied: PurchaseResult = {
    decision: "denied",
    reason: "mandate_inactive",
    message_ka: "ყიდვა შეჩერდა",
    message_en: "Purchase stopped",
    purchase_id: "pur_2",
    charged_total: null,
  };
  const { calls, deps } = recordingDeps(denied);
  const response = await buyNow(deps)(args, extra);
  assert.equal(calls.purchase.length, 1);
  assert.equal(response.structuredContent?.decision, "denied");
  assert.equal(response.structuredContent?.reason, "mandate_inactive");
});

test("buy_now fails closed when the purchase throws, and sends no email", async () => {
  const { calls, deps } = recordingDeps(new Error("purchases: insert failed"));
  const response = await buyNow(deps)(args, extra);
  assert.equal(response.isError, true);
  assert.equal(response.structuredContent, undefined);
  assert.equal(calls.notify.length, 0);
});
