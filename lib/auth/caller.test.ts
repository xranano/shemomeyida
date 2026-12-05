import { test } from "node:test";
import assert from "node:assert/strict";
import { requireHuman, resolveCaller, type CallerDeps } from "./caller";
import type { AuthAccount } from "./ports";

const verified: AuthAccount = { authUserId: "auth-1", email: "nino@example.com", emailConfirmed: true };

/** Fakes: one valid session token, one valid agent secret. */
function deps(overrides: Partial<{ account: AuthAccount }> = {}): CallerDeps {
  const account = overrides.account ?? verified;
  return {
    provider: { verifyAccessToken: async (token) => (token === "session-token" ? account : null) },
    directory: {
      findByAuthUserId: async (id) => (id === "auth-1" ? { userId: "user-42", email: "nino@example.com" } : null),
      summarize: async () => ({ hasCard: false, hasActiveMandate: false, hasMcpSecret: false }),
    },
    secrets: { findUserIdByMcpSecret: async (secret) => (secret === "agent-secret" ? "user-42" : null) },
  };
}

function requestWith(headers: Record<string, string>): Request {
  return new Request("http://localhost/api/wallet/orders", { headers });
}

test("identifies the agent by its x-mcp-secret", async () => {
  const caller = await resolveCaller(requestWith({ "x-mcp-secret": "agent-secret" }), deps());

  assert.deepEqual(caller, { userId: "user-42", via: "mcp" });
});

test("identifies a signed-in human by a verified Bearer session", async () => {
  const caller = await resolveCaller(requestWith({ authorization: "Bearer session-token" }), deps());

  assert.deepEqual(caller, { userId: "user-42", via: "session" });
});

test("treats a caller with both headers as the agent, the smaller set of powers", async () => {
  const caller = await resolveCaller(
    requestWith({ "x-mcp-secret": "agent-secret", authorization: "Bearer session-token" }),
    deps(),
  );

  assert.deepEqual(caller, { userId: "user-42", via: "mcp" });
});

test("does not fall back to the session when the agent secret is wrong", async () => {
  const caller = await resolveCaller(
    requestWith({ "x-mcp-secret": "wrong-secret", authorization: "Bearer session-token" }),
    deps(),
  );

  assert.equal(caller, null);
});

test("refuses an unverified session", async () => {
  const caller = await resolveCaller(
    requestWith({ authorization: "Bearer session-token" }),
    deps({ account: { ...verified, emailConfirmed: false } }),
  );

  assert.equal(caller, null);
});

test("has no demo bypass: no headers is nobody, even with ALLOW_DEMO_USER=1", async () => {
  const before = process.env.ALLOW_DEMO_USER;
  process.env.ALLOW_DEMO_USER = "1";
  try {
    const caller = await resolveCaller(requestWith({}), deps());

    assert.equal(caller, null);
  } finally {
    if (before === undefined) delete process.env.ALLOW_DEMO_USER;
    else process.env.ALLOW_DEMO_USER = before;
  }
});

test("requireHuman answers 403 forbidden for the agent and lets a human through", async () => {
  const blocked = requireHuman({ userId: "user-42", via: "mcp" });
  const allowed = requireHuman({ userId: "user-42", via: "session" });

  assert.equal(blocked?.status, 403);
  const body = await blocked?.json();
  assert.equal(body.error, "forbidden");
  assert.ok(body.message_ka.length > 0);
  assert.equal(allowed, null);
});

function withSession(): CallerDeps {
  return { ...deps(), session: { getSessionAccount: async () => verified } };
}

function postFrom(origin: string | null): Request {
  const headers: Record<string, string> = origin ? { origin } : {};
  return new Request("https://shemomeyida.vercel.app/api/wallet/orders", { method: "PATCH", headers });
}

test("refuses a cookie-authenticated change sent from another website (CSRF)", async () => {
  const caller = await resolveCaller(postFrom("https://evil.example"), withSession());

  assert.equal(caller, null);
});

test("accepts a cookie-authenticated change from the wallet's own origin", async () => {
  const caller = await resolveCaller(postFrom("https://shemomeyida.vercel.app"), withSession());

  assert.deepEqual(caller, { userId: "user-42", via: "session" });
});

test("refuses a cookie-authenticated change with no Origin header", async () => {
  const caller = await resolveCaller(postFrom(null), withSession());

  assert.equal(caller, null);
});
