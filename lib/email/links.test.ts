import assert from "node:assert/strict";
import { test } from "node:test";
import { signToken, verifyToken } from "./links";

// links.ts reads the secret when a token is made, so setting it here is enough.
process.env.ACTION_LINK_SECRET = "test-secret-at-least-16-chars";

test("a fresh token verifies and carries its action and target", () => {
  const r = verifyToken(signToken("approve_purchase", "purchase-1"));
  assert.ok(r.ok);
  assert.equal(r.payload.action, "approve_purchase");
  assert.equal(r.payload.target_id, "purchase-1");
  assert.ok(r.payload.jti.length > 10);
});

test("two links for the same purchase have different jti (each is single-use)", () => {
  const a = verifyToken(signToken("approve_purchase", "p"));
  const b = verifyToken(signToken("approve_purchase", "p"));
  assert.ok(a.ok && b.ok);
  assert.notEqual(a.payload.jti, b.payload.jti);
});

test("an edited token fails", () => {
  const token = signToken("reject_purchase", "purchase-1");
  const [body, sig] = token.split(".");
  const payload = JSON.parse(Buffer.from(body, "base64url").toString());
  payload.action = "approve_purchase";
  const forged = `${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${sig}`;
  assert.deepEqual(verifyToken(forged), { ok: false, error: "bad_signature" });
});

test("an expired token fails", () => {
  const token = signToken("approve_purchase", "p", 60);
  assert.deepEqual(verifyToken(token, Date.now() + 61_000), { ok: false, error: "expired" });
});

test("garbage fails", () => {
  assert.equal(verifyToken("nope").ok, false);
  assert.equal(verifyToken("a.b.c").ok, false);
});
