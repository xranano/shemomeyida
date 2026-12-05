import { test } from "node:test";
import assert from "node:assert/strict";
import { toEvents, type ApprovalRow, type CatalogRow, type PurchaseRow } from "./activity";

const product = {
  source: "standing_order" as const,
  standing_order_id: "order-1",
  product_id: "airpods-pro-2",
  product_name: "AirPods Pro 2",
  shop_id: "shop-a",
};

function purchase(id: string, status: PurchaseRow["status"], at: string, extra: Partial<PurchaseRow> = {}): PurchaseRow {
  return { id, status, updated_at: at, reason: null, message_ka: null, charged_total: null, ...product, ...extra };
}

const catalog: CatalogRow[] = [{ id: "airpods-pro-2", shop_id: "shop-a", price: 43900, delivery_fee: 500 }];

test("each purchase status becomes one event kind", () => {
  const rows = [
    purchase("p1", "charged", "2026-12-05T10:00:05Z", { charged_total: 44400 }),
    purchase("p2", "denied", "2026-12-05T10:00:04Z", { reason: "over_limit", message_ka: "ლიმიტს აჭარბებს." }),
    purchase("p3", "needs_approval", "2026-12-05T10:00:03Z"),
    purchase("p4", "failed", "2026-12-05T10:00:02Z", { reason: "payment_failed" }),
    purchase("p5", "rejected", "2026-12-05T10:00:01Z"),
  ];
  const events = toEvents(rows, [], catalog, 50);
  assert.deepEqual(
    events.map((e) => [e.id, e.kind]),
    [
      ["p1", "purchase"],
      ["p2", "denied"],
      ["p3", "approval_needed"],
      ["p4", "payment_failed"],
      ["p5", "rejected_by_user"],
    ],
  );
  assert.equal(events[1].reason, "over_limit");
  assert.equal(events[1].message_ka, "ლიმიტს აჭარბებს.");
});

test("an approved approval becomes approved_by_user with the purchase's product", () => {
  const approval: ApprovalRow = { id: "a1", decided_at: "2026-12-05T10:00:00+00:00", purchase: { ...product, charged_total: null } };
  const [event] = toEvents([], [approval], catalog, 50);
  assert.equal(event.id, "a1");
  assert.equal(event.kind, "approved_by_user");
  assert.equal(event.at, "2026-12-05T10:00:00.000Z");
  assert.equal(event.product_name, "AirPods Pro 2");
  assert.equal(event.standing_order_id, "order-1");
});

test("total is charged_total, else the catalog's price plus delivery", () => {
  const [charged, denied] = toEvents(
    [
      purchase("p1", "charged", "2026-12-05T10:00:02Z", { charged_total: 41000 }),
      purchase("p2", "denied", "2026-12-05T10:00:01Z"),
    ],
    [],
    catalog,
    50,
  );
  assert.equal(charged.total, 41000);
  assert.equal(denied.total, 44400);
});

test("no catalog total when the product is gone or belongs to another shop", () => {
  const [other, missing] = toEvents(
    [
      purchase("p1", "denied", "2026-12-05T10:00:02Z", { shop_id: "shop-b" }),
      purchase("p2", "denied", "2026-12-05T10:00:01Z", { product_id: "gone" }),
    ],
    [],
    catalog,
    50,
  );
  assert.equal(other.total, null);
  assert.equal(missing.total, null);
});

test("purchases and approvals merge newest first and are cut to the limit", () => {
  const approval: ApprovalRow = { id: "a1", decided_at: "2026-12-05T10:00:02Z", purchase: { ...product, charged_total: null } };
  const events = toEvents(
    [purchase("p1", "charged", "2026-12-05T10:00:03Z", { charged_total: 1 }), purchase("p2", "denied", "2026-12-05T10:00:01Z")],
    [approval],
    catalog,
    2,
  );
  assert.deepEqual(events.map((e) => e.id), ["p1", "a1"]);
});
