import { test } from "node:test";
import assert from "node:assert/strict";
import { sign, verify } from "./flitt-signature";

// The recurring-payment example from docs.flitt.com/api/create-order-recurring/
// (public test merchant 1549901, test secret "test", a sample token from the docs).
const docsExample = {
  order_id: "test_recurring_payment123",
  order_desc: "Debit by token transaction",
  currency: "GEL",
  amount: "4600",
  rectoken: "I0wh7fBmFIdcY6K3Px2QugVrVR65sPafeZkPmRanOiRnXG",
  merchant_id: "1549901",
  signature: "34cda2e7a60c5aee343515fde5deef5403f87f86",
};

test("sign matches the signature in the Flitt docs", () => {
  assert.equal(sign(docsExample, "test"), docsExample.signature);
});

test("numbers sign the same as their string form", () => {
  const asNumbers = { ...docsExample, amount: 4600, merchant_id: 1549901 };
  assert.equal(sign(asNumbers, "test"), docsExample.signature);
});

test("empty and missing values are left out, but 0 is kept", () => {
  const withEmpty = { ...docsExample, merchant_data: "", product_id: null, lang: undefined };
  assert.equal(sign(withEmpty, "test"), docsExample.signature);
  assert.notEqual(sign({ ...docsExample, fee: 0 }, "test"), docsExample.signature);
});

test("response_signature_string is not signed", () => {
  const withString = { ...docsExample, response_signature_string: "test|anything" };
  assert.equal(sign(withString, "test"), docsExample.signature);
});

test("verify accepts the docs example and rejects changes", () => {
  assert.equal(verify(docsExample, "test"), true);
  assert.equal(verify({ ...docsExample, amount: "4601" }, "test"), false);
  assert.equal(verify(docsExample, "wrong-secret"), false);
});

test("verify rejects a missing or malformed signature", () => {
  const { signature: _omit, ...unsigned } = docsExample;
  void _omit;
  assert.equal(verify(unsigned, "test"), false);
  assert.equal(verify({ ...docsExample, signature: "abc" }, "test"), false);
  assert.equal(verify({ ...docsExample, signature: 42 }, "test"), false);
});
