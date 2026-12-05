import { test } from "node:test";
import assert from "node:assert/strict";
import type { PaymentAdapter } from "@/lib/contracts";
import { createMockAdapter } from "./mock";
import { TEST_CARD_APPROVE, TEST_CARD_DECLINE } from "./test-cards";

type ChargeResponse = Awaited<ReturnType<PaymentAdapter["charge"]>>;

test("saving the decline test card gives a decline token; any other save gives a normal one", async () => {
  const adapter = createMockAdapter();
  const declined = await adapter.handleCallback({ userId: "u1", card: TEST_CARD_DECLINE });
  assert.equal(declined.cardToken, "mock-token-decline-u1");
  assert.equal(declined.maskedCard, "4444 **** **** 6666");
  assert.equal((await adapter.handleCallback({ userId: "u1", card: TEST_CARD_APPROVE })).cardToken, "mock-token-u1");
  assert.equal((await adapter.handleCallback({ userId: "u1" })).cardToken, "mock-token-u1");
});

test("a charge with a decline token returns ok:false card_declined", async () => {
  const adapter = createMockAdapter();
  assert.deepEqual(await adapter.charge("mock-token-decline-u1", 43900, "p-decline"), {
    ok: false,
    error: "card_declined",
  });
});

test("charging the same purchaseId twice gives the same result and records one charge", async () => {
  const ledger = new Map<string, ChargeResponse>();
  const adapter = createMockAdapter(ledger);
  const [first, second] = await Promise.all([
    adapter.charge("mock-token-u1", 43900, "p-1"),
    adapter.charge("mock-token-u1", 43900, "p-1"),
  ]);
  assert.deepEqual(first, { ok: true, providerPaymentId: "mock-pay-p-1" });
  assert.deepEqual(second, first);
  assert.equal(ledger.size, 1);
});

test("a repeated declined purchaseId stays declined", async () => {
  const adapter = createMockAdapter();
  await adapter.charge("mock-token-decline-u1", 100, "p-2");
  assert.equal((await adapter.charge("mock-token-u1", 100, "p-2")).ok, false);
});
