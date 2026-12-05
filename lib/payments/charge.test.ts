import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PaymentAdapter } from "@/lib/contracts";
import { chargeOnce, PAYMENT_MESSAGES_KA } from "./charge";
import { createMockAdapter } from "./mock";

type Row = Record<string, unknown>;

/**
 * A tiny in-memory stand-in for the supabase-js calls chargeOnce makes. Each query runs in one
 * synchronous step, like a single SQL statement, so the claim is atomic here as it is in Postgres.
 */
function fakeDb(tables: Record<string, Row[]>, opts: { failUpdatesTo?: string } = {}) {
  const rpcs: string[] = [];
  type Result = { data: unknown; error: { code: string } | null };
  class Query {
    private filters: [string, unknown][] = [];
    private values: Row | null = null;
    private single = false;
    constructor(private table: string) {}
    select() {
      return this;
    }
    update(values: Row) {
      this.values = values;
      return this;
    }
    eq(column: string, value: unknown) {
      this.filters.push([column, value]);
      return this;
    }
    maybeSingle() {
      this.single = true;
      return this;
    }
    private run(): Result {
      const rows = (tables[this.table] ?? []).filter((row) => this.filters.every(([c, v]) => row[c] === v));
      if (this.values) {
        if (opts.failUpdatesTo && this.values.status === opts.failUpdatesTo) {
          return { data: null, error: { code: "08006" } };
        }
        for (const row of rows) Object.assign(row, this.values);
      }
      const copies = rows.map((row) => ({ ...row }));
      return { data: this.single ? (copies[0] ?? null) : copies, error: null };
    }
    then<A = Result, B = never>(
      ok?: ((v: Result) => A | PromiseLike<A>) | null,
      ko?: ((e: unknown) => B | PromiseLike<B>) | null,
    ): Promise<A | B> {
      return Promise.resolve(this.run()).then(ok, ko);
    }
  }
  const client = {
    from: (table: string) => new Query(table),
    rpc: async (fn: string, args: { p_order_id: string }) => {
      rpcs.push(`${fn}(${args.p_order_id})`);
      return { data: null, error: null };
    },
  };
  return { db: client as unknown as SupabaseClient, rpcs };
}

function purchase(id: string, extra: Row = {}): Row {
  return {
    id,
    user_id: "u1",
    status: "approved",
    standing_order_id: null,
    charged_total: null,
    provider_payment_id: null,
    reason: null,
    message_ka: null,
    ...extra,
  };
}

/** The mock adapter, counting how often the provider is really asked. */
function countingAdapter() {
  const inner = createMockAdapter();
  const counter = { calls: 0 };
  const adapter: PaymentAdapter = {
    ...inner,
    async charge(token, amount, purchaseId) {
      counter.calls++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return inner.charge(token, amount, purchaseId);
    },
  };
  return { adapter, counter };
}

const approvingCard = { user_id: "u1", status: "active", card_token_enc: "mock-token-u1" };
const decliningCard = { user_id: "u1", status: "active", card_token_enc: "mock-token-decline-u1" };

test("two parallel chargeOnce calls for one purchase make exactly one provider call", async () => {
  const tables = { purchases: [purchase("p1")], cards: [{ ...approvingCard }] };
  const { db } = fakeDb(tables);
  const { adapter, counter } = countingAdapter();
  const input = { purchaseId: "p1", userId: "u1", amount: 43900 };

  const results = await Promise.all([chargeOnce(input, { db, adapter }), chargeOnce(input, { db, adapter })]);

  assert.equal(counter.calls, 1);
  assert.deepEqual(results.filter((r) => r.ok), [{ ok: true, providerPaymentId: "mock-pay-p1" }]);
  assert.deepEqual(results.filter((r) => !r.ok), [{ ok: false, error: "in_progress" }]);
  assert.equal(tables.purchases[0].status, "charged");
  assert.equal(tables.purchases[0].charged_total, 43900);
  assert.equal(tables.purchases[0].provider_payment_id, "mock-pay-p1");

  // A later retry reads the stored result and still doesn't call the provider.
  assert.deepEqual(await chargeOnce(input, { db, adapter }), { ok: true, providerPaymentId: "mock-pay-p1" });
  assert.equal(counter.calls, 1);
});

test("a declined card ends failed / payment_failed with a Georgian message and no charged_total", async () => {
  const tables = { purchases: [purchase("p2")], cards: [{ ...decliningCard }] };
  const { db } = fakeDb(tables);
  const result = await chargeOnce({ purchaseId: "p2", userId: "u1", amount: 1000 }, { db, adapter: createMockAdapter() });

  assert.deepEqual(result, {
    ok: false,
    reason: "payment_failed",
    message_ka: PAYMENT_MESSAGES_KA.card_declined,
    error: "card_declined",
  });
  assert.match(result.message_ka ?? "", /[ა-ჿ]/);
  const row = tables.purchases[0];
  assert.equal(row.status, "failed");
  assert.equal(row.reason, "payment_failed");
  assert.equal(row.message_ka, PAYMENT_MESSAGES_KA.card_declined);
  assert.equal(row.charged_total, null);

  // Retrying a failed purchase returns the stored failure.
  const again = await chargeOnce({ purchaseId: "p2", userId: "u1", amount: 1000 }, { db, adapter: createMockAdapter() });
  assert.deepEqual(again, { ok: false, reason: "payment_failed", message_ka: PAYMENT_MESSAGES_KA.card_declined });
});

test("no active card fails the purchase without calling the provider", async () => {
  const tables = { purchases: [purchase("p3")], cards: [] };
  const { db } = fakeDb(tables);
  const { adapter, counter } = countingAdapter();
  const result = await chargeOnce({ purchaseId: "p3", userId: "u1", amount: 1000 }, { db, adapter });
  assert.equal(counter.calls, 0);
  assert.equal(result.message_ka, PAYMENT_MESSAGES_KA.no_card);
  assert.equal(tables.purchases[0].status, "failed");
});

test("an adapter that throws still leaves the row failed, never charging", async () => {
  const tables = { purchases: [purchase("p4")], cards: [{ ...approvingCard }] };
  const { db } = fakeDb(tables);
  const adapter: PaymentAdapter = {
    ...createMockAdapter(),
    async charge() {
      throw new Error("FLITT_MERCHANT_ID must be set");
    },
  };
  const result = await chargeOnce({ purchaseId: "p4", userId: "u1", amount: 1000 }, { db, adapter });
  assert.equal(result.reason, "payment_failed");
  assert.equal(result.message_ka, PAYMENT_MESSAGES_KA.other);
  assert.equal(tables.purchases[0].status, "failed");
});

test("an unknown outcome and an expired token get their own messages", async () => {
  for (const [error, message] of [
    ["provider_outcome_unknown", PAYMENT_MESSAGES_KA.provider_outcome_unknown],
    ["card_token_invalid", PAYMENT_MESSAGES_KA.card_token_invalid],
  ] as const) {
    const { db } = fakeDb({ purchases: [purchase("p5")], cards: [{ ...approvingCard }] });
    const adapter: PaymentAdapter = { ...createMockAdapter(), charge: async () => ({ ok: false, error }) };
    const result = await chargeOnce({ purchaseId: "p5", userId: "u1", amount: 1000 }, { db, adapter });
    assert.equal(result.message_ka, message, error);
  }
});

test("only approved purchases of this user are charged", async () => {
  const tables = {
    purchases: [purchase("p6", { status: "denied" }), purchase("p7", { user_id: "someone-else" })],
    cards: [{ ...approvingCard }],
  };
  const { db } = fakeDb(tables);
  const { adapter, counter } = countingAdapter();
  assert.deepEqual(await chargeOnce({ purchaseId: "p6", userId: "u1", amount: 1 }, { db, adapter }), {
    ok: false,
    error: "not_approved",
  });
  assert.deepEqual(await chargeOnce({ purchaseId: "p7", userId: "u1", amount: 1 }, { db, adapter }), {
    ok: false,
    error: "not_found",
  });
  assert.equal(counter.calls, 0);
  assert.equal(tables.purchases[1].status, "approved");
});

test("a bad amount throws before anything changes", async () => {
  const tables = { purchases: [purchase("p8")], cards: [{ ...approvingCard }] };
  const { db } = fakeDb(tables);
  for (const amount of [0, -1, 4.5]) {
    await assert.rejects(chargeOnce({ purchaseId: "p8", userId: "u1", amount }, { db, adapter: createMockAdapter() }));
  }
  assert.equal(tables.purchases[0].status, "approved");
});

test("standing orders: finish_order_if_full after a charge, release_order_slot after a failure", async () => {
  const ok = fakeDb({ purchases: [purchase("p9", { standing_order_id: "o1" })], cards: [{ ...approvingCard }] });
  await chargeOnce({ purchaseId: "p9", userId: "u1", amount: 1000 }, { db: ok.db, adapter: createMockAdapter() });
  assert.deepEqual(ok.rpcs, ["finish_order_if_full(o1)"]);

  const bad = fakeDb({ purchases: [purchase("p10", { standing_order_id: "o2" })], cards: [{ ...decliningCard }] });
  await chargeOnce({ purchaseId: "p10", userId: "u1", amount: 1000 }, { db: bad.db, adapter: createMockAdapter() });
  assert.deepEqual(bad.rpcs, ["release_order_slot(o2)"]);
});

test("an unknown outcome ends failed but keeps the standing order's slot, and is logged for a person", async () => {
  const tables = { purchases: [purchase("p12", { standing_order_id: "o3" })], cards: [{ ...approvingCard }] };
  const { db, rpcs } = fakeDb(tables);
  const adapter: PaymentAdapter = {
    ...createMockAdapter(),
    charge: async () => ({ ok: false, error: "provider_outcome_unknown" }),
  };
  const logged: string[] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => void logged.push(args.map(String).join(" "));
  try {
    const result = await chargeOnce({ purchaseId: "p12", userId: "u1", amount: 1000 }, { db, adapter });
    assert.equal(result.reason, "payment_failed");
    assert.equal(result.error, "provider_outcome_unknown");
  } finally {
    console.error = originalError;
  }
  assert.equal(tables.purchases[0].status, "failed");
  assert.equal(tables.purchases[0].charged_total, null);
  assert.deepEqual(rpcs, [], "release_order_slot must not run");
  assert.ok(logged.some((line) => line.includes("ambiguous_outcome") && line.includes("p12")));
});

test("a claimed row that can't be read ends failed without calling the provider", async () => {
  const tables = { purchases: [purchase("p13", { standing_order_id: 42 })], cards: [{ ...approvingCard }] };
  const { db } = fakeDb(tables);
  const { adapter, counter } = countingAdapter();
  const result = await chargeOnce({ purchaseId: "p13", userId: "u1", amount: 1000 }, { db, adapter });
  assert.equal(result.reason, "payment_failed");
  assert.equal(counter.calls, 0);
  assert.equal(tables.purchases[0].status, "failed");
});

test("a charged purchase is never recorded as failed when its final write is refused", async () => {
  const tables = { purchases: [purchase("p11")], cards: [{ ...approvingCard }] };
  const { db } = fakeDb(tables, { failUpdatesTo: "charged" });
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await chargeOnce({ purchaseId: "p11", userId: "u1", amount: 1000 }, { db, adapter: createMockAdapter() });
    assert.deepEqual(result, { ok: true, providerPaymentId: "mock-pay-p11" });
  } finally {
    console.error = originalError;
  }
  assert.notEqual(tables.purchases[0].status, "failed");
});
