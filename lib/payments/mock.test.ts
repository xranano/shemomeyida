import { test } from "node:test";
import assert from "node:assert/strict";
import type { PaymentAdapter } from "@/lib/contracts";
import { createMockAdapter, isCrossSiteRequest } from "./mock";

type ChargeResponse = Awaited<ReturnType<PaymentAdapter["charge"]>>;

test("the mock card page URL carries no user id", async () => {
  const { redirectUrl } = await createMockAdapter().startCardSave("user-demo");
  const url = new URL(redirectUrl);
  assert.equal(url.pathname, "/api/payments/callback");
  assert.deepEqual([...url.searchParams.keys()], ["mock"]);
  assert.ok(!redirectUrl.includes("user-demo"));
});

test("only another site's request counts as cross-site", () => {
  const withSite = (site?: string) => new Headers(site === undefined ? {} : { "sec-fetch-site": site });
  assert.equal(isCrossSiteRequest(withSite("cross-site")), true);
  assert.equal(isCrossSiteRequest(withSite("same-site")), true);
  assert.equal(isCrossSiteRequest(withSite("same-origin")), false);
  assert.equal(isCrossSiteRequest(withSite("none")), false);
  assert.equal(isCrossSiteRequest(withSite()), false);
});

test("outcome decline saves a decline token; any other save gives a normal one", async () => {
  const adapter = createMockAdapter();
  const declined = await adapter.handleCallback({ userId: "u1", outcome: "decline" });
  assert.equal(declined.cardToken, "mock-token-decline-u1");
  assert.equal(declined.maskedCard, "4444 **** **** 6666");
  assert.equal((await adapter.handleCallback({ userId: "u1", outcome: "approve" })).cardToken, "mock-token-u1");
  assert.equal((await adapter.handleCallback({ userId: "u1" })).cardToken, "mock-token-u1");
});

test("a charge with a decline token returns ok:false card_declined", async () => {
  const adapter = createMockAdapter();
  assert.deepEqual(await adapter.charge("mock-token-decline-u1", 43900, "p-decline"), {
    ok: false,
    error: "card_declined",
  });
});

test("a user whose id contains 'decline' still gets an approving card", async () => {
  const adapter = createMockAdapter();
  const { cardToken } = await adapter.handleCallback({ userId: "user-decline-fan" });
  assert.equal((await adapter.charge(cardToken, 100, "p-fan")).ok, true);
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
