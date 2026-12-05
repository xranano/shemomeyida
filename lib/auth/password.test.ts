import { test } from "node:test";
import assert from "node:assert/strict";
import { signIn, signUp } from "./password";
import type { AuthAccount, PasswordAuth, PasswordSignInResult, UserDirectory } from "./ports";

/** A fake password provider that records what it was asked. */
function fakeAuth(signInResult: PasswordSignInResult) {
  const calls = { signIn: 0, signOut: 0 };
  const auth: PasswordAuth = {
    signInWithPassword: async () => {
      calls.signIn += 1;
      return signInResult;
    },
    signUp: async () => ({ ok: true }),
    signOut: async () => {
      calls.signOut += 1;
    },
  };
  return { auth, calls };
}

const verified: AuthAccount = { authUserId: "auth-1", email: "nino@example.com", emailConfirmed: true };

const directory: UserDirectory = {
  findByAuthUserId: async (id) => (id === "auth-1" ? { userId: "user-42", email: "nino@example.com" } : null),
  summarize: async () => ({ hasCard: false, hasActiveMandate: false, hasMcpSecret: false }),
};

const validInput = { email: " Nino@Example.com", password: "correct horse battery" };

test("sign-in refuses malformed input without asking the provider", async () => {
  const { auth, calls } = fakeAuth({ ok: true, account: verified });

  const result = await signIn({ email: "not-an-email", password: "" }, { auth, directory });

  assert.deepEqual(result, { ok: false, code: "invalid_request" });
  assert.equal(calls.signIn, 0);
});

test("sign-in answers a wrong email or password with one generic code", async () => {
  const { auth } = fakeAuth({ ok: false, reason: "invalid_credentials" });

  const result = await signIn(validInput, { auth, directory });

  assert.deepEqual(result, { ok: false, code: "invalid_credentials" });
});

test("sign-in signs an unverified account straight back out", async () => {
  const { auth, calls } = fakeAuth({ ok: true, account: { ...verified, emailConfirmed: false } });

  const result = await signIn(validInput, { auth, directory });

  assert.deepEqual(result, { ok: false, code: "email_not_confirmed" });
  assert.equal(calls.signOut, 1);
});

test("sign-in returns our user for a verified account with a users row", async () => {
  const { auth } = fakeAuth({ ok: true, account: verified });

  const result = await signIn(validInput, { auth, directory });

  assert.deepEqual(result, { ok: true, user: { userId: "user-42", email: "nino@example.com" } });
});

test("sign-in signs out and reports account_not_ready when the users row is missing", async () => {
  const { auth, calls } = fakeAuth({ ok: true, account: { ...verified, authUserId: "auth-unknown" } });

  const result = await signIn(validInput, { auth, directory });

  assert.deepEqual(result, { ok: false, code: "account_not_ready" });
  assert.equal(calls.signOut, 1);
});

/** A fake that records the sign-up call. */
function fakeSignUp() {
  const calls: { email: string; confirmUrl: string }[] = [];
  const auth: PasswordAuth = {
    signInWithPassword: async () => ({ ok: false, reason: "invalid_credentials" }),
    signUp: async (email, _password, confirmUrl) => {
      calls.push({ email, confirmUrl });
      return { ok: true };
    },
    signOut: async () => {},
  };
  return { auth, calls };
}

test("sign-up refuses a password shorter than 8 characters without asking the provider", async () => {
  const { auth, calls } = fakeSignUp();

  const result = await signUp({ email: "nino@example.com", password: "short" }, { auth, appUrl: "https://wallet.example" });

  assert.deepEqual(result, { ok: false, code: "weak_password" });
  assert.equal(calls.length, 0);
});

test("sign-up sends the confirmation link to our own confirm route, built from APP_URL", async () => {
  const { auth, calls } = fakeSignUp();

  const result = await signUp(
    { email: " Nino@Example.com", password: "correct horse battery" },
    { auth, appUrl: "https://wallet.example/" },
  );

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(calls, [{ email: "nino@example.com", confirmUrl: "https://wallet.example/api/auth/confirm" }]);
});

test("sign-up passes the provider's rate limit through so the form can say 'try later'", async () => {
  const auth: PasswordAuth = { ...fakeSignUp().auth, signUp: async () => ({ ok: false, reason: "rate_limited" }) };

  const result = await signUp(validInput, { auth, appUrl: "https://wallet.example" });

  assert.deepEqual(result, { ok: false, code: "rate_limited" });
});
