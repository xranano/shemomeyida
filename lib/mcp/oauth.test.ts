import { test } from "node:test";
import assert from "node:assert/strict";
import type { AuthAccount, UserDirectory } from "@/lib/auth/ports";
import { looksLikeJwt, safeConsentReturn, userIdFromOAuthToken } from "./oauth";

const jwt = "aaa.bbb.ccc";
const directory: UserDirectory = {
  findByAuthUserId: async (id) => (id === "auth-1" ? { userId: "user-42", email: "a@example.com" } : null),
  summarize: async () => ({ hasCard: false, hasActiveMandate: false, hasMcpSecret: false }),
};
const providerReturning = (account: AuthAccount | null) => ({ verifyAccessToken: async () => account });
const oauthAccount: AuthAccount = { authUserId: "auth-1", email: "a@example.com", emailConfirmed: true, oauthClientId: "claude" };

test("maps an OAuth token to the wallet user", async () => {
  assert.equal(await userIdFromOAuthToken(jwt, { provider: providerReturning(oauthAccount), directory }), "user-42");
});

test("refuses the wallet's own session token (no client_id)", async () => {
  const session = { ...oauthAccount, oauthClientId: null };
  assert.equal(await userIdFromOAuthToken(jwt, { provider: providerReturning(session), directory }), null);
});

test("refuses unverified accounts, unknown users and invalid tokens", async () => {
  assert.equal(await userIdFromOAuthToken(jwt, { provider: providerReturning({ ...oauthAccount, emailConfirmed: false }), directory }), null);
  assert.equal(await userIdFromOAuthToken(jwt, { provider: providerReturning({ ...oauthAccount, authUserId: "nobody" }), directory }), null);
  assert.equal(await userIdFromOAuthToken(jwt, { provider: providerReturning(null), directory }), null);
});

test("never asks Supabase about a plain secret", async () => {
  let asked = false;
  const provider = { verifyAccessToken: async () => ((asked = true), oauthAccount) };
  assert.equal(await userIdFromOAuthToken("deadbeef", { provider, directory }), null);
  assert.equal(asked, false);
  assert.equal(looksLikeJwt("deadbeef"), false);
});

test("sign-in returns only to the consent page", () => {
  const id = "3f1c2a7e-1b2c-4d5e-8f90-123456789abc";
  assert.equal(safeConsentReturn(`/oauth/consent?authorization_id=${id}`), `/oauth/consent?authorization_id=${id}`);
  for (const bad of [
    "/",
    "https://evil.example/oauth/consent?authorization_id=x",
    "//evil.example/oauth/consent?authorization_id=x",
    "/oauth/consent?authorization_id=",
    "/oauth/consent?authorization_id=x&next=//evil",
    "/oauth/consent?authorization_id=x/../../admin",
    null,
  ]) {
    assert.equal(safeConsentReturn(bad), null, String(bad));
  }
});
