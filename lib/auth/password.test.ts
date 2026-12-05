import { test } from "node:test";
import assert from "node:assert/strict";
import { signIn, signUp } from "./password";
import type { EmailLinkDeps } from "./emailLinks";
import type { AuthAccount, PasswordAuth, PasswordSignInResult, UserDirectory } from "./ports";

/** A fake password provider that records what it was asked. */
function fakeAuth(signInResult: PasswordSignInResult) {
  const calls = { signIn: 0, signOut: 0 };
  const auth: PasswordAuth = {
    signInWithPassword: async () => {
      calls.signIn += 1;
      return signInResult;
    },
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

/** Sign-up deps that record what would be emailed. */
function signUpDeps() {
  const sent: string[] = [];
  const deps: EmailLinkDeps = {
    links: { signupLink: async () => ({ ok: true, tokenHash: "t1" }), recoveryLink: async () => ({ ok: true, tokenHash: "t1" }) },
    mailer: { sendSignupConfirmation: async (email) => void sent.push(email), sendPasswordReset: async () => {} },
    throttle: { allow: () => true },
    appUrl: "https://wallet.example",
  };
  return { deps, sent };
}

test("sign-up refuses a password shorter than 8 characters without emailing anything", async () => {
  const { deps, sent } = signUpDeps();

  const result = await signUp({ email: "nino@example.com", password: "short" }, deps);

  assert.deepEqual(result, { ok: false, code: "weak_password" });
  assert.equal(sent.length, 0);
});

test("sign-up refuses a malformed email", async () => {
  const { deps, sent } = signUpDeps();

  assert.deepEqual(await signUp({ email: "nope", password: "a good password" }, deps), { ok: false, code: "invalid_request" });
  assert.equal(sent.length, 0);
});

test("sign-up normalises the email before sending the confirmation", async () => {
  const { deps, sent } = signUpDeps();

  const result = await signUp(validInput, deps);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(sent, ["nino@example.com"]);
});
