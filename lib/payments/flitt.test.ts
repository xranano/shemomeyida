import { test } from "node:test";
import assert from "node:assert/strict";
import { createFlittAdapter, type FlittDeps } from "./flitt";
import { CallbackError } from "./errors";
import { sign } from "./flitt-signature";

const SECRET = "test";
const TOKEN = "fake-rectoken-for-tests-0000000000000000000000";
const config = () => ({ merchantId: "1549901", secretKey: SECRET, appUrl: "https://app.example.com" });

function fakeFetch(response: Record<string, unknown>, seen: Record<string, unknown>[] = []): FlittDeps["fetch"] {
  return async (_url, init) => {
    seen.push(JSON.parse(String(init?.body)).request);
    return new Response(JSON.stringify({ response }), { status: 200 });
  };
}

function signedPayload(fields: Record<string, unknown>) {
  return { ...fields, signature: sign(fields, SECRET) };
}

test("startCardSave sends a signed card-save request and returns the checkout url", async () => {
  const seen: Record<string, unknown>[] = [];
  const adapter = createFlittAdapter({
    config,
    fetch: fakeFetch({ response_status: "success", checkout_url: "https://pay.flitt.com/merchants/x" }, seen),
  });
  assert.deepEqual(await adapter.startCardSave("user-demo"), {
    redirectUrl: "https://pay.flitt.com/merchants/x",
  });
  const request = seen[0];
  assert.equal(request.required_rectoken, "Y");
  assert.equal(request.verification, "Y");
  assert.equal(request.amount, 100);
  assert.equal(request.merchant_data, JSON.stringify({ userId: "user-demo" }));
  assert.equal(request.server_callback_url, "https://app.example.com/api/payments/callback");
  assert.equal(request.signature, sign(request, SECRET));
});

test("startCardSave throws on a failure response", async () => {
  const adapter = createFlittAdapter({
    config,
    fetch: fakeFetch({ response_status: "failure", error_message: "Merchant not found", error_code: 1016 }),
  });
  await assert.rejects(adapter.startCardSave("user-demo"), /Merchant not found/);
});

const goodCallback = {
  order_id: "save_user-demo_1",
  order_status: "approved",
  rectoken: TOKEN,
  masked_card: "444455XXXXXX6666",
  merchant_data: JSON.stringify({ userId: "user-demo" }),
  merchant_id: 1549901,
  amount: "100",
};

test("handleCallback returns the user and token for a signed approved save", async () => {
  const adapter = createFlittAdapter({ config, fetch: fakeFetch({}) });
  assert.deepEqual(await adapter.handleCallback(signedPayload(goodCallback)), {
    userId: "user-demo",
    cardToken: TOKEN,
    maskedCard: "444455XXXXXX6666",
  });
});

test("handleCallback accepts a verified save that was already reversed", async () => {
  const adapter = createFlittAdapter({ config, fetch: fakeFetch({}) });
  const reversed = { ...goodCallback, order_status: "reversed", verification_status: "verified" };
  assert.equal((await adapter.handleCallback(signedPayload(reversed))).cardToken, TOKEN);
});

async function rejectsWith(payload: unknown, code: string) {
  const adapter = createFlittAdapter({ config, fetch: fakeFetch({}) });
  await assert.rejects(adapter.handleCallback(payload), (e) => e instanceof CallbackError && e.code === code);
}

test("handleCallback rejects a bad or missing signature", async () => {
  await rejectsWith({ ...signedPayload(goodCallback), rectoken: "attacker-token" }, "bad_signature");
  await rejectsWith(goodCallback, "bad_signature");
  await rejectsWith("not an object", "bad_payload");
});

test("handleCallback refuses declined saves and saves without a token", async () => {
  await rejectsWith(signedPayload({ ...goodCallback, order_status: "declined" }), "not_approved");
  await rejectsWith(signedPayload({ ...goodCallback, order_status: "reversed" }), "not_approved");
  const { rectoken: _omit, ...noToken } = goodCallback;
  void _omit;
  await rejectsWith(signedPayload(noToken), "not_approved");
});

test("handleCallback rejects merchant_data without a user", async () => {
  await rejectsWith(signedPayload({ ...goodCallback, merchant_data: "{}" }), "bad_payload");
  await rejectsWith(signedPayload({ ...goodCallback, merchant_data: "not json" }), "bad_payload");
});

test("charge sends a signed recurring request keyed by purchaseId", async () => {
  const seen: Record<string, unknown>[] = [];
  const approved = signedPayload({ order_id: "p1", order_status: "approved", response_status: "success", payment_id: 805 });
  const adapter = createFlittAdapter({ config, fetch: fakeFetch(approved, seen) });
  assert.deepEqual(await adapter.charge(TOKEN, 43900, "p1"), { ok: true, providerPaymentId: "805" });
  assert.equal(seen[0].order_id, "p1");
  assert.equal(seen[0].amount, 43900);
  assert.equal(seen[0].rectoken, TOKEN);
  assert.equal(seen[0].signature, sign(seen[0], SECRET));
});

test("charge returns ok:false for a decline, without the token in the error", async () => {
  const adapter = createFlittAdapter({
    config,
    fetch: fakeFetch({ response_status: "failure", error_message: `Invalid signature: ****|100|GEL|${TOKEN}` }),
  });
  const result = await adapter.charge(TOKEN, 100, "p2");
  assert.equal(result.ok, false);
  assert.ok(!result.error?.includes(TOKEN));
});

test("charge never trusts a forged approval; the outcome stays unknown", async () => {
  const forged = { order_id: "p3", order_status: "approved", payment_id: 1, signature: "0".repeat(40) };
  const adapter = createFlittAdapter({ config, fetch: fakeFetch(forged) });
  assert.deepEqual(await adapter.charge(TOKEN, 100, "p3"), { ok: false, error: "provider_outcome_unknown" });
});

test("charge gives provider_outcome_unknown when the charge and the status lookup both time out", async () => {
  let calls = 0;
  const timeout: FlittDeps["fetch"] = async () => {
    calls++;
    throw new DOMException("timed out", "TimeoutError");
  };
  const adapter = createFlittAdapter({ config, fetch: timeout });
  assert.deepEqual(await adapter.charge(TOKEN, 100, "p4"), { ok: false, error: "provider_outcome_unknown" });
  assert.equal(calls, 2);
});

test("charge throws for a non-integer amount", async () => {
  const adapter = createFlittAdapter({ config, fetch: fakeFetch({}) });
  await assert.rejects(adapter.charge(TOKEN, 4.5, "p5"));
});

type Route = Record<string, unknown> | "timeout" | "offline" | "html";

function routedFetch(responses: Record<string, Route>, seen: [string, Record<string, unknown>][] = []): FlittDeps["fetch"] {
  return async (url, init) => {
    const path = String(url).replace("https://pay.flitt.com/api", "");
    seen.push([path, JSON.parse(String(init?.body)).request]);
    const route = responses[path] ?? {};
    if (route === "timeout") throw new DOMException("timed out", "TimeoutError");
    if (route === "offline") throw new TypeError("fetch failed");
    if (route === "html") return new Response("<html>502 Bad Gateway</html>", { status: 502 });
    return new Response(JSON.stringify({ response: route }), { status: 200 });
  };
}

const approvedStatus = (orderId: string) =>
  signedPayload({ order_id: orderId, order_status: "approved", response_status: "success", payment_id: 807 });

test("a timeout followed by an approved status lookup is a charge", async () => {
  const seen: [string, Record<string, unknown>][] = [];
  const adapter = createFlittAdapter({
    config,
    fetch: routedFetch({ "/recurring": "timeout", "/status/order_id": approvedStatus("p11") }, seen),
  });
  assert.deepEqual(await adapter.charge(TOKEN, 100, "p11"), { ok: true, providerPaymentId: "807" });
  assert.deepEqual(seen.map(([path]) => path), ["/recurring", "/status/order_id"]);
  assert.equal(seen[1][1].order_id, "p11");
});

test("an unreadable (HTML 502) answer followed by a declined status lookup is a decline", async () => {
  const adapter = createFlittAdapter({
    config,
    fetch: routedFetch({
      "/recurring": "html",
      "/status/order_id": signedPayload({ order_id: "p12", order_status: "declined", response_status: "success" }),
    }),
  });
  assert.deepEqual(await adapter.charge(TOKEN, 100, "p12"), { ok: false, error: "card_declined" });
});

test("a timeout followed by a failed status lookup stays unknown", async () => {
  for (const lookup of ["timeout", "offline", "html"] as const) {
    const adapter = createFlittAdapter({ config, fetch: routedFetch({ "/recurring": "timeout", "/status/order_id": lookup }) });
    assert.deepEqual(await adapter.charge(TOKEN, 100, "p13"), { ok: false, error: "provider_outcome_unknown" }, lookup);
  }
});

test("non-final answers (processing, Application error 1002) ask for the status and stay unknown if it's not final", async () => {
  for (const first of [
    { response_status: "success", order_status: "processing" },
    { response_status: "failure", error_code: 1002, error_message: "Application error" },
  ]) {
    const seen: [string, Record<string, unknown>][] = [];
    const adapter = createFlittAdapter({
      config,
      fetch: routedFetch(
        { "/recurring": first, "/status/order_id": signedPayload({ order_id: "p14", order_status: "created", response_status: "success" }) },
        seen,
      ),
    });
    assert.deepEqual(await adapter.charge(TOKEN, 100, "p14"), { ok: false, error: "provider_outcome_unknown" });
    assert.equal(seen.length, 2);
  }
});

test("a clear failure from Flitt is final and needs no status lookup", async () => {
  const seen: [string, Record<string, unknown>][] = [];
  const adapter = createFlittAdapter({
    config,
    fetch: routedFetch({ "/recurring": { response_status: "failure", error_code: 1035, error_message: "Token not found" } }, seen),
  });
  assert.deepEqual(await adapter.charge(TOKEN, 100, "p15"), { ok: false, error: "card_token_invalid" });
  assert.equal(seen.length, 1);
});

test("charge maps a declined order to card_declined", async () => {
  const declined = signedPayload({ order_id: "p6", order_status: "declined", response_status: "success", response_description: "Declined by issuer" });
  const adapter = createFlittAdapter({ config, fetch: fakeFetch(declined) });
  assert.deepEqual(await adapter.charge(TOKEN, 100, "p6"), { ok: false, error: "card_declined" });
});

test("charge maps Flitt's token errors (1035, 1078, 1082) to card_token_invalid", async () => {
  for (const code of [1035, 1078, 1082]) {
    const adapter = createFlittAdapter({
      config,
      fetch: fakeFetch({ response_status: "failure", error_code: code, error_message: "Token not found" }),
    });
    assert.deepEqual(await adapter.charge(TOKEN, 100, "p7"), { ok: false, error: "card_token_invalid" }, String(code));
  }
});

test("a network failure with no status answer is provider_outcome_unknown, never a sure failure", async () => {
  const offline: FlittDeps["fetch"] = async () => {
    throw new TypeError("fetch failed");
  };
  const adapter = createFlittAdapter({ config, fetch: offline });
  assert.deepEqual(await adapter.charge(TOKEN, 100, "p8"), { ok: false, error: "provider_outcome_unknown" });
});

test("a duplicate order_id (1013) asks /status/order_id and returns the first charge's result", async () => {
  const seen: [string, Record<string, unknown>][] = [];
  const adapter = createFlittAdapter({
    config,
    fetch: routedFetch(
      {
        "/recurring": { response_status: "failure", error_code: 1013, error_message: "Duplicate order p9 for merchant 1549901" },
        "/status/order_id": signedPayload({ order_id: "p9", order_status: "approved", response_status: "success", payment_id: 806 }),
      },
      seen,
    ),
  });
  assert.deepEqual(await adapter.charge(TOKEN, 100, "p9"), { ok: true, providerPaymentId: "806" });
  assert.deepEqual(seen.map(([path]) => path), ["/recurring", "/status/order_id"]);
  const status = seen[1][1];
  assert.deepEqual(Object.keys(status).sort(), ["merchant_id", "order_id", "signature"]);
  assert.equal(status.order_id, "p9");
  assert.equal(status.signature, sign(status, SECRET));
});

test("a duplicate order_id whose first try was declined stays declined", async () => {
  const adapter = createFlittAdapter({
    config,
    fetch: routedFetch({
      "/recurring": { response_status: "failure", error_code: 1013 },
      "/status/order_id": signedPayload({ order_id: "p10", order_status: "declined", response_status: "success" }),
    }),
  });
  assert.deepEqual(await adapter.charge(TOKEN, 100, "p10"), { ok: false, error: "card_declined" });
});
