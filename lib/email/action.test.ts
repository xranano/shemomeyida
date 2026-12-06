import assert from "node:assert/strict";
import { test } from "node:test";
import type { PurchaseResult, StandingOrder } from "@/lib/contracts";
import { WalletError } from "@/lib/wallet/errors";
import { renderActionPage, runAction, showAction, type ActionDeps, type ApprovalView, type OrderView } from "./action";
import { signToken } from "./links";

process.env.ACTION_LINK_SECRET = "test-secret-at-least-16-chars";

const view: ApprovalView = {
  user_id: "u1",
  request: {
    user_id: "u1",
    source: "standing_order",
    standing_order_id: "o1",
    shop_id: "shop-a",
    product_id: "jbl-go-4",
    claimed_total: 16500,
  },
  status: "pending",
  product_name: "JBL Go 4",
  shop_name: "ელექტრონიკა",
  total: 16500,
};

const order: StandingOrder = {
  id: "o1",
  user_id: "u1",
  mandate_id: "m1",
  description: "იყიდე JBL Go 4, 150 ლარამდე",
  model: "JBL Go 4",
  condition: "new",
  max_total: 15000,
  deadline: "2026-12-20T00:00:00Z",
  max_purchases: 1,
  status: "pending_confirmation",
};

const approved: PurchaseResult = {
  decision: "approved",
  reason: null,
  message_ka: null,
  message_en: null,
  purchase_id: "p1",
  charged_total: 16500,
};

function fakes(overrides: Partial<ActionDeps> = {}) {
  const used = new Set<string>();
  const calls = { resolve: [] as string[], notify: 0, orders: [] as string[] };
  let orderNow: OrderView = { ...order };
  const deps: ActionDeps = {
    findApproval: async (id) => (id === "p1" ? view : null),
    useJti: async (jti) => (used.has(jti) ? false : (used.add(jti), true)),
    releaseJti: async (jti) => void used.delete(jti),
    resolve: async (id, answer) => {
      calls.resolve.push(`${id}:${answer}`);
      return answer === "approve" ? approved : { ...approved, decision: "denied", charged_total: null };
    },
    notify: async () => void calls.notify++,
    findOrder: async (id) => (id === "o1" ? orderNow : null),
    confirmOrder: async (id) => {
      calls.orders.push(`confirm:${id}`);
      if (orderNow.status !== "pending_confirmation") throw new WalletError("bad_transition");
      orderNow = { ...orderNow, status: "active" };
      return { ...order, ...orderNow };
    },
    cancelOrder: async (userId, id) => {
      calls.orders.push(`cancel:${userId}:${id}`);
      orderNow = { ...orderNow, status: "cancelled" };
      return { ...order, ...orderNow };
    },
    ...overrides,
  };
  return { deps, calls, used };
}

test("opening the link changes nothing: it only shows a button", async () => {
  const { deps, calls, used } = fakes();
  const page = await showAction(signToken("approve_purchase", "p1"), deps);
  assert.equal(page.kind, "confirm");
  assert.deepEqual(calls.resolve, []);
  assert.equal(used.size, 0);
});

test("the button approves once, then the same link says it was used", async () => {
  const { deps, calls } = fakes();
  const token = signToken("approve_purchase", "p1");
  const first = await runAction(token, deps);
  assert.equal(first.kind, "done");
  assert.deepEqual(calls.resolve, ["p1:approve"]);
  assert.equal(calls.notify, 1); // the receipt
  const second = await runAction(token, deps);
  assert.equal(second.kind, "already");
  assert.deepEqual(calls.resolve, ["p1:approve"]);
});

test("reject passes reject to the gateway and sends no receipt", async () => {
  const { deps, calls } = fakes();
  const page = await runAction(signToken("reject_purchase", "p1"), deps);
  assert.equal(page.kind, "done");
  assert.deepEqual(calls.resolve, ["p1:reject"]);
  assert.equal(calls.notify, 0);
});

test("forged, expired, missing and unknown links do nothing", async () => {
  const { deps, calls } = fakes();
  const token = signToken("reject_purchase", "p1", 60);
  const [body, sig] = token.split(".");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString());
  payload.action = "approve_purchase";
  const forged = `${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${sig}`;

  assert.deepEqual(await runAction(forged, deps), { kind: "invalid", status: 400 });
  assert.deepEqual(await runAction(token, deps, Date.now() + 61_000), { kind: "invalid", status: 410 });
  assert.deepEqual(await runAction(null, deps), { kind: "invalid", status: 400 });
  assert.deepEqual(await runAction(signToken("approve_purchase", "nope"), deps), { kind: "invalid", status: 404 });
  assert.deepEqual(calls.resolve, []);
});

test("an answered approval shows its state instead of a button", async () => {
  const { deps } = fakes({ findApproval: async () => ({ ...view, status: "rejected" }) });
  const page = await showAction(signToken("approve_purchase", "p1"), deps);
  assert.equal(page.kind, "already");
});

test("if the gateway fails, the link is given back so the user can retry", async () => {
  const { deps, used } = fakes({
    resolve: async () => {
      throw new Error("db down");
    },
  });
  const token = signToken("approve_purchase", "p1");
  assert.equal((await runAction(token, deps)).kind, "error");
  assert.equal(used.size, 0);
});

test("the page escapes the product name", () => {
  const evil = { ...view, product_name: `<script>alert(1)</script>` };
  const { html } = renderActionPage(
    { kind: "confirm", action: "approve_purchase", token: "t", subject: { type: "purchase", view: evil } },
    "/",
  );
  assert.ok(!html.includes("<script>"));
});

test("confirm_order: the click shows the order, the button confirms it once", async () => {
  const { deps, calls } = fakes();
  const token = signToken("confirm_order", "o1");
  assert.equal((await showAction(token, deps)).kind, "confirm");
  assert.deepEqual(calls.orders, []);
  const done = await runAction(token, deps);
  assert.equal(done.kind, "done");
  assert.ok(done.kind === "done" && done.subject.type === "order" && done.subject.view.status === "active");
  assert.deepEqual(calls.orders, ["confirm:o1"]);
  assert.equal((await runAction(token, deps)).kind, "already"); // already active
  assert.deepEqual(calls.orders, ["confirm:o1"]);
});

test("cancel_order (\"not me\") cancels as the order's owner", async () => {
  const { deps, calls } = fakes();
  const page = await runAction(signToken("cancel_order", "o1"), deps);
  assert.equal(page.kind, "done");
  assert.deepEqual(calls.orders, ["cancel:u1:o1"]);
});

test("an order link cannot touch a purchase and the other way round", async () => {
  const { deps, calls } = fakes();
  assert.deepEqual(await runAction(signToken("confirm_order", "p1"), deps), { kind: "invalid", status: 404 });
  assert.deepEqual(await runAction(signToken("approve_purchase", "o1"), deps), { kind: "invalid", status: 404 });
  assert.deepEqual(calls.orders, []);
  assert.deepEqual(calls.resolve, []);
});

test("if the gateway failed after closing the approval, show its state and keep the link used", async () => {
  let status: ApprovalView["status"] = "pending";
  const { deps, used } = fakes({
    findApproval: async () => ({ ...view, status }),
    resolve: async () => {
      status = "approved"; // closed, then something later failed
      throw new Error("audit insert failed");
    },
  });
  const page = await runAction(signToken("approve_purchase", "p1"), deps);
  assert.equal(page.kind, "already");
  assert.equal(used.size, 1);
});

test("a reject link that lost a race to an approval sends no receipt", async () => {
  const { deps, calls } = fakes({ resolve: async () => approved });
  await runAction(signToken("reject_purchase", "p1"), deps);
  assert.equal(calls.notify, 0);
});
