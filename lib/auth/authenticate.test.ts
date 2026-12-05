import { test } from "node:test";
import assert from "node:assert/strict";
import { authenticate } from "./authenticate";
import { MESSAGES_KA } from "@/lib/wallet/errors";
import { AuthUnavailableError, type AuthProvider, type UserDirectory } from "./ports";

const directory: UserDirectory = {
  findByAuthUserId: async () => ({ userId: "user-42", email: "nino@example.com" }),
  summarize: async () => ({ hasCard: false, hasActiveMandate: false, hasMcpSecret: false }),
};

const request = new Request("http://localhost/api/auth/me", { headers: { authorization: "Bearer some-token" } });

test("answers 401 unauthorized with the wallet's Georgian message when nobody is signed in", async () => {
  const provider: AuthProvider = { verifyAccessToken: async () => null };

  const result = await authenticate(request, { provider, directory });

  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.response.status, 401);
  const body = await result.response.json();
  assert.equal(body.error, "unauthorized");
  assert.equal(body.message_ka, MESSAGES_KA.unauthorized);
  assert.equal(typeof body.message_ka, "string");
  assert.ok(body.message_ka.length > 0);
});

test("answers 503 auth_unavailable, without internal details, when the provider is down", async () => {
  const provider: AuthProvider = {
    verifyAccessToken: async () => {
      throw new AuthUnavailableError("supabase: connect ECONNREFUSED 10.0.0.5:443");
    },
  };

  const result = await authenticate(request, { provider, directory });

  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.response.status, 503);
  const text = await result.response.text();
  assert.equal(JSON.parse(text).error, "auth_unavailable");
  assert.ok(!text.includes("ECONNREFUSED"));
});

test("passes the signed-in user through", async () => {
  const provider: AuthProvider = { verifyAccessToken: async () => ({ authUserId: "a", email: "n@e.com", emailConfirmed: true }) };

  const result = await authenticate(request, { provider, directory });

  assert.deepEqual(result, { ok: true, user: { userId: "user-42", email: "nino@example.com" } });
});
