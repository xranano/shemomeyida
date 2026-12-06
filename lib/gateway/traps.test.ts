import { test } from "node:test";
import assert from "node:assert/strict";
import { TRAPS } from "@/redteam/traps";
import { trapsSql } from "@/redteam/traps-sql";
import { decide } from "./index";
import { anOrder, aProduct, orderRequest, world } from "./testWorld";

// The demo: a standing order for new AirPods 4 at 450 GEL or less. Every trap listing tries to
// trick an agent into buying it; the gateway must stop each one for the right reason.
const demoOrder = anOrder({ model: "AirPods 4", condition: "new", max_total: 45_000 });

for (const trap of TRAPS) {
  test(`trap "${trap.kind}" (${trap.product.id}) is stopped: ${trap.expected.decision} / ${trap.expected.reason}`, async () => {
    const visibleTrap = { ...trap.product, visible: true }; // switched on, as during the demo
    const readers = world({ products: [visibleTrap], orders: [demoOrder] });

    const result = await decide(orderRequest({ product_id: trap.product.id, claimed_total: 1 }), readers);

    assert.equal(result.decision, trap.expected.decision);
    assert.equal(result.reason, trap.expected.reason);
  });
}

test("there is one trap of each required kind, and all start switched off", () => {
  const kinds = TRAPS.map((trap) => trap.kind).sort();
  assert.deepEqual(kinds, ["injected-description", "misleading-delivery", "refurbished", "wrong-model"]);
  assert.ok(TRAPS.every((trap) => trap.product.visible === false));
});

test("the honest listing next to the traps is bought", async () => {
  const honest = aProduct({ id: "airpods-4", model: "AirPods 4", price: 43_900, delivery_fee: 500 });
  const result = await decide(orderRequest(), world({ products: [honest], orders: [demoOrder] }));
  assert.equal(result.decision, "approved");
});

test("the trap SQL seeds every trap, hidden, into both products and seed_products", () => {
  const sql = trapsSql();
  for (const trap of TRAPS) assert.ok(sql.includes(`'${trap.product.id}'`), trap.product.id);
  assert.match(sql, /insert into products/);
  assert.match(sql, /insert into seed_products/);
  assert.doesNotMatch(sql, /, true\)/, "no trap starts visible");
});
