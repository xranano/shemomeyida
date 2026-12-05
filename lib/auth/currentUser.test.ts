import { test } from "node:test";
import assert from "node:assert/strict";
import { getCurrentUser } from "./currentUser";
import type { AuthAccount, AuthProvider, UserDirectory } from "./ports";

/** A fake provider that knows one token, and counts how often it was asked. */
function providerKnowing(token: string, account: AuthAccount) {
  const calls = { verify: 0 };
  const provider: AuthProvider = {
    verifyAccessToken: async (given) => {
      calls.verify += 1;
      return given === token ? account : null;
    },
  };
  return { provider, calls };
}

const emptyDirectory: UserDirectory = {
  findByAuthUserId: async () => null,
  summarize: async () => ({ hasCard: false, hasActiveMandate: false, hasMcpSecret: false }),
};

function directoryWith(rows: Record<string, { userId: string; email: string }>): UserDirectory {
  return { ...emptyDirectory, findByAuthUserId: async (authUserId) => rows[authUserId] ?? null };
}

function requestWith(authorization?: string): Request {
  const headers = authorization ? { authorization } : undefined;
  return new Request("http://localhost/api/wallet/orders", { headers });
}

const verifiedAccount: AuthAccount = { authUserId: "auth-1", email: "nino@example.com", emailConfirmed: true };
const ninoRow = { "auth-1": { userId: "user-42", email: "nino@example.com" } };

test("returns null without asking the provider when there is no Authorization header", async () => {
  const { provider, calls } = providerKnowing("good-token", verifiedAccount);

  const user = await getCurrentUser(requestWith(), { provider, directory: directoryWith(ninoRow) });

  assert.equal(user, null);
  assert.equal(calls.verify, 0);
});

test("returns our user for a valid Bearer token of a verified account", async () => {
  const { provider } = providerKnowing("good-token", verifiedAccount);

  const user = await getCurrentUser(requestWith("Bearer good-token"), { provider, directory: directoryWith(ninoRow) });

  assert.deepEqual(user, { userId: "user-42", email: "nino@example.com" });
});

test("treats an unverified account as nobody, even when a users row exists", async () => {
  const { provider } = providerKnowing("good-token", { ...verifiedAccount, emailConfirmed: false });

  const user = await getCurrentUser(requestWith("Bearer good-token"), { provider, directory: directoryWith(ninoRow) });

  assert.equal(user, null);
});

test("returns null for an invalid or expired token", async () => {
  const { provider } = providerKnowing("good-token", verifiedAccount);

  const user = await getCurrentUser(requestWith("Bearer forged-token"), { provider, directory: directoryWith(ninoRow) });

  assert.equal(user, null);
});

test("ignores Authorization schemes other than Bearer", async () => {
  const { provider, calls } = providerKnowing("good-token", verifiedAccount);

  const user = await getCurrentUser(requestWith("Basic good-token"), { provider, directory: directoryWith(ninoRow) });

  assert.equal(user, null);
  assert.equal(calls.verify, 0);
});

test("returns null for a verified account with no users row yet", async () => {
  const { provider } = providerKnowing("good-token", verifiedAccount);

  const user = await getCurrentUser(requestWith("Bearer good-token"), { provider, directory: emptyDirectory });

  assert.equal(user, null);
});
