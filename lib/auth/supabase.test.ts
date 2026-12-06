import { test } from "node:test";
import assert from "node:assert/strict";
import { oauthClientIdOf } from "./supabase";

function tokenWith(claims: Record<string, unknown>): string {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "ES256" })}.${part(claims)}.signature`;
}

test("reads client_id from an OAuth-issued token", () => {
  assert.equal(oauthClientIdOf(tokenWith({ sub: "u1", client_id: "c-123" })), "c-123");
});

test("returns null for the wallet's own session tokens and for junk", () => {
  assert.equal(oauthClientIdOf(tokenWith({ sub: "u1" })), null);
  assert.equal(oauthClientIdOf(tokenWith({ client_id: "" })), null);
  assert.equal(oauthClientIdOf("not-a-jwt"), null);
  assert.equal(oauthClientIdOf("a.!!!.c"), null);
});
