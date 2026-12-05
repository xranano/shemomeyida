import { test } from "node:test";
import assert from "node:assert/strict";
import { appendAudit, verifyAuditChain } from "./audit";
import { createMemoryAuditStore } from "./audit-store";
import { hashAuditRow } from "./audit-hash";

test("a chain of three appended rows verifies", async () => {
  const store = createMemoryAuditStore();
  assert.equal(await appendAudit("decision", { purchase_id: "p1", decision: "approved" }, store), true);
  assert.equal(await appendAudit("charge_succeeded", { purchase_id: "p1", amount: 43900 }, store), true);
  assert.equal(await appendAudit("shop_order_placed", { purchase_id: "p1" }, store), true);

  assert.deepEqual(await verifyAuditChain(store), { ok: true, rows: 3 });
});

async function buildChain(eventCount: number) {
  const store = createMemoryAuditStore();
  for (let index = 1; index <= eventCount; index += 1) {
    await appendAudit("decision", { purchase_id: `p${index}`, amount: index * 100 }, store);
  }
  return store.allRows();
}

test("editing any row's payload is caught as hash_mismatch at that row", async () => {
  const rows = await buildChain(3);
  for (const tamperedRow of rows) {
    const tamperedRows = rows.map((row) =>
      row.seq === tamperedRow.seq ? { ...row, payload: { ...row.payload, amount: 1 } } : row,
    );
    assert.deepEqual(await verifyAuditChain(createMemoryAuditStore(tamperedRows)), {
      ok: false,
      rows: 3,
      brokenAtSeq: tamperedRow.seq,
      problem: "hash_mismatch",
    });
  }
});

test("deleting a middle row is caught as broken_link at the row after it", async () => {
  const [first, , third] = await buildChain(3);
  assert.deepEqual(await verifyAuditChain(createMemoryAuditStore([first, third])), {
    ok: false,
    rows: 2,
    brokenAtSeq: third.seq,
    problem: "broken_link",
  });
});

test("a first row that points at a previous hash fails (for example, the real first row was deleted)", async () => {
  const [, second, third] = await buildChain(3);
  assert.deepEqual(await verifyAuditChain(createMemoryAuditStore([second, third])), {
    ok: false,
    rows: 2,
    brokenAtSeq: second.seq,
    problem: "first_row_has_prev_hash",
  });
});

test("an empty log is intact", async () => {
  assert.deepEqual(await verifyAuditChain(createMemoryAuditStore()), { ok: true, rows: 0 });
});

test("a chain still verifies when seq does not start at 1 (after a demo reset)", async () => {
  const rows = (await buildChain(2)).map((row) => ({ ...row, seq: row.seq + 500 }));
  assert.deepEqual(await verifyAuditChain(createMemoryAuditStore(rows)), { ok: true, rows: 2 });
});

test("a chain still verifies when the database returns keys in another order and timestamps in its own format", async () => {
  const [row] = await buildChain(1);
  const reorderedPayload = { amount: row.payload.amount, purchase_id: row.payload.purchase_id };
  const postgresTimestamp = row.created_at.replace("T", " ").replace("Z", "+00:00");
  const asReadBack = { ...row, payload: reorderedPayload, created_at: postgresTimestamp };
  assert.deepEqual(await verifyAuditChain(createMemoryAuditStore([asReadBack])), { ok: true, rows: 1 });
});

// Expected value worked out outside the code, with:
// printf '%s' 'abc\n{"created_at":"2026-12-05T10:00:00.000Z","event":"decision","payload":{"amount":43900,"codes":["b","a"],"meta":{"x":1,"y":null}}}' | sha256sum
const KNOWN_ROW_HASH = "26a5e7a3fb4a178821c0cc3703022d6828b65c5aae348f78fbd863804c0f7eb5";

test("the row hash matches the documented format and ignores key order at every level", () => {
  const keysInOneOrder = hashAuditRow({
    event: "decision",
    payload: { amount: 43900, codes: ["b", "a"], meta: { x: 1, y: null } },
    prev_hash: "abc",
    created_at: "2026-12-05T10:00:00.000Z",
  });
  const keysInAnotherOrder = hashAuditRow({
    created_at: "2026-12-05 10:00:00+00",
    prev_hash: "abc",
    payload: { meta: { y: null, x: 1 }, codes: ["b", "a"], amount: 43900 },
    event: "decision",
  });
  assert.equal(keysInOneOrder, KNOWN_ROW_HASH);
  assert.equal(keysInAnotherOrder, KNOWN_ROW_HASH);
});

test("array order is part of the hash", () => {
  const row = { event: "decision", prev_hash: null, created_at: "2026-12-05T10:00:00.000Z" };
  assert.notEqual(
    hashAuditRow({ ...row, payload: { codes: ["a", "b"] } }),
    hashAuditRow({ ...row, payload: { codes: ["b", "a"] } }),
  );
});

test("appends started at the same time still form one straight chain", async () => {
  const store = createMemoryAuditStore();
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, index) => appendAudit("decision", { purchase_id: `p${index}` }, store)),
  );
  assert.ok(results.every((written) => written));
  assert.deepEqual(await verifyAuditChain(store), { ok: true, rows: 10 });
});

test("a storage error returns false instead of throwing, and logs only the event name", async (t) => {
  const errorLog = t.mock.method(console, "error", () => {});
  const brokenStore = {
    ...createMemoryAuditStore(),
    insert: async () => {
      throw new Error("connection refused to secret-host");
    },
  };

  assert.equal(await appendAudit("charge_failed", { purchase_id: "p1" }, brokenStore), false);
  assert.deepEqual(errorLog.mock.calls[0].arguments, ["[audit] append_failed", { event: "charge_failed" }]);
});

test("a failed append does not block the appends after it", async (t) => {
  t.mock.method(console, "error", () => {});
  const store = createMemoryAuditStore();
  const brokenStore = { ...store, lastRow: async () => Promise.reject(new Error("down")) };

  assert.equal(await appendAudit("decision", { purchase_id: "p1" }, brokenStore), false);
  assert.equal(await appendAudit("decision", { purchase_id: "p2" }, store), true);
  assert.deepEqual(await verifyAuditChain(store), { ok: true, rows: 1 });
});
