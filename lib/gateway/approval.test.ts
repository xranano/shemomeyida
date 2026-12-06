import { test } from "node:test";
import assert from "node:assert/strict";
import { processPurchase } from "./purchase";
import { ApprovalNotFoundError, resolveApproval } from "./approval";
import { approvalExpiredMessage } from "./messages";
import { fakes } from "./testPurchaseFakes";
import { anOrder, orderRequest } from "./testWorld";

/** A standing order whose limit (400 GEL) is below the catalog total (444 GEL): needs the user's OK. */
const overOrderLimit = { orders: [anOrder({ max_total: 40_000 })] };

test("a purchase that needs approval stores a pending approval with the full request", async () => {
  const { deps, approvals, audit } = fakes({ worldData: overOrderLimit });
  const request = orderRequest({ request_id: "tick-7" });

  const result = await processPurchase(request, deps);

  const approval = approvals.get(result.purchase_id!)!;
  assert.equal(approval.status, "pending");
  assert.equal(approval.user_id, "user-1");
  assert.deepEqual(approval.request, request);
  assert.ok(audit.includes("approval_requested"));
});

async function pendingApproval(worldData = overOrderLimit) {
  const setup = fakes({ worldData });
  const asked = await processPurchase(orderRequest({ request_id: "tick-7" }), setup.deps);
  return { ...setup, purchaseId: asked.purchase_id! };
}

test("rejecting never charges and marks the purchase rejected", async () => {
  const { deps, purchases, charges, approvals, purchaseId } = await pendingApproval();

  const result = await resolveApproval(purchaseId, "reject", deps);

  assert.equal(result.decision, "denied");
  assert.equal(charges.length, 0);
  assert.equal(purchases.get(purchaseId)!.status, "rejected");
  assert.equal(approvals.get(purchaseId)!.status, "rejected");
});

test("approving charges once at the catalog price and orders from the shop", async () => {
  const { deps, charges, shopOrders, purchaseId } = await pendingApproval();

  const result = await resolveApproval(purchaseId, "approve", deps);

  assert.equal(result.decision, "approved");
  assert.equal(result.purchase_id, purchaseId);
  assert.deepEqual(charges, [{ purchaseId, userId: "user-1", amount: 44_400 }]);
  assert.equal(shopOrders.length, 1);
});

test("clicking approve twice charges once", async () => {
  const { deps, charges, purchaseId } = await pendingApproval();

  await resolveApproval(purchaseId, "approve", deps);
  const again = await resolveApproval(purchaseId, "approve", deps);

  assert.equal(charges.length, 1);
  assert.equal(again.decision, "approved");
});

test("approving after the month's budget filled up is denied, not charged", async () => {
  const { deps, charges, purchases, purchaseId } = await pendingApproval();
  const spentMeanwhile = fakes({ worldData: { ...overOrderLimit, spent: 90_000 } }).deps.assess;
  deps.assess = spentMeanwhile;

  const result = await resolveApproval(purchaseId, "approve", deps);

  assert.equal(result.decision, "denied");
  assert.equal(result.reason, "over_limit");
  assert.equal(charges.length, 0);
  assert.equal(purchases.get(purchaseId)!.status, "denied");
});

test("an approval older than 24 hours expires and never charges", async () => {
  const { deps, charges, approvals, purchaseId } = await pendingApproval();
  const tomorrowAndABit = new Date(Date.now() + 25 * 60 * 60 * 1000);

  const result = await resolveApproval(purchaseId, "approve", deps, { now: tomorrowAndABit });

  assert.equal(result.decision, "denied");
  assert.equal(charges.length, 0);
  assert.equal(approvals.get(purchaseId)!.status, "expired");
});

test("a signed-in user can't answer someone else's approval", async () => {
  const { deps, charges, purchaseId } = await pendingApproval();
  await assert.rejects(resolveApproval(purchaseId, "approve", deps, { userId: "user-2" }), ApprovalNotFoundError);
  assert.equal(charges.length, 0);
});

test("an unknown purchase id is not found", async () => {
  const { deps } = fakes();
  await assert.rejects(resolveApproval("nope", "approve", deps), ApprovalNotFoundError);
});

test("approving a standing-order purchase uses up one of the order's slots", async () => {
  const { deps, purchaseId } = await pendingApproval();
  await resolveApproval(purchaseId, "approve", deps);
  assert.equal(await deps.orderSlots.claim("order-1"), false, "the only slot is taken");
});

test("if the purchase that needs approval couldn't be recorded, no orphan approval is stored", async () => {
  const { deps, approvals } = fakes({ worldData: overOrderLimit });
  deps.purchases.insert = async () => {
    throw new Error("constraint violation");
  };
  deps.approvals.create = async () => {
    throw new Error("approvals.purchase_id must point at a purchase");
  };

  const result = await processPurchase(orderRequest(), deps);

  assert.equal(result.decision, "needs_approval");
  assert.equal(result.purchase_id, null, "there is no purchase row to point at");
  assert.equal(approvals.size, 0);
});

test("the expiry message says how long the user had", () => {
  assert.match(approvalExpiredMessage(24 * 60 * 60 * 1000).ka, /24 საათი/);
  assert.match(approvalExpiredMessage(48 * 60 * 60 * 1000).en, /48 hours/);
});
