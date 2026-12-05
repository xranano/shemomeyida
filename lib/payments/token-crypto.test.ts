import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { decryptToken, encryptToken } from "./token-crypto";

const key = randomBytes(32);
const token = "fake-rectoken-for-tests-0000000000000000000000";

test("round trip returns the same token", () => {
  const stored = encryptToken(token, key);
  assert.match(stored, /^v1:/);
  assert.ok(!stored.includes(token));
  assert.equal(decryptToken(stored, key), token);
});

test("the same token encrypts differently each time", () => {
  assert.notEqual(encryptToken(token, key), encryptToken(token, key));
});

test("a changed ciphertext or a different key is rejected", () => {
  const stored = encryptToken(token, key);
  const bytes = Buffer.from(stored.slice(3), "base64");
  bytes[bytes.length - 1] ^= 1;
  assert.throws(() => decryptToken("v1:" + bytes.toString("base64"), key));
  assert.throws(() => decryptToken(stored, randomBytes(32)));
});

test("mock tokens pass through unchanged", () => {
  assert.equal(encryptToken("mock-token-user-demo", key), "mock-token-user-demo");
  assert.equal(decryptToken("mock-token-user-demo", key), "mock-token-user-demo");
});

test("mock tokens need no CARD_TOKEN_KEY", () => {
  const saved = process.env.CARD_TOKEN_KEY;
  delete process.env.CARD_TOKEN_KEY;
  try {
    assert.equal(encryptToken("mock-token-user-demo"), "mock-token-user-demo");
    assert.equal(decryptToken("mock-token-user-demo"), "mock-token-user-demo");
    assert.throws(() => encryptToken(token), /CARD_TOKEN_KEY/);
  } finally {
    if (saved !== undefined) process.env.CARD_TOKEN_KEY = saved;
  }
});

test("unknown formats are rejected", () => {
  assert.throws(() => decryptToken(token, key));
});
