import { test } from "node:test";
import assert from "node:assert/strict";
import { changePassword, requestPasswordReset } from "./passwordReset";
import type { EmailCodeDeps } from "./emailCodes";
import type { PasswordAuth, PasswordUpdater, PasswordUpdateResult } from "./ports";

function resetDeps() {
  const sent: string[] = [];
  const deps: EmailCodeDeps = {
    codes: { signupCode: async () => ({ ok: true, code: "654321" }), recoveryCode: async () => ({ ok: true, code: "654321" }) },
    mailer: { sendSignupCode: async () => {}, sendPasswordResetCode: async (email) => void sent.push(email) },
    throttle: { allow: () => true },
  };
  return { deps, sent };
}

function fakeUpdater(result: PasswordUpdateResult = { ok: true }) {
  const updated: string[] = [];
  const updater: PasswordUpdater = {
    updatePassword: async (password) => {
      updated.push(password);
      return result;
    },
  };
  return { updater, updated };
}

/** Knows one password for nino@example.com. */
const auth: Pick<PasswordAuth, "signInWithPassword"> = {
  signInWithPassword: async (email, password) =>
    email === "nino@example.com" && password === "old password 1"
      ? { ok: true, account: { authUserId: "auth-1", email, emailConfirmed: true } }
      : { ok: false, reason: "invalid_credentials" },
};

test("forgot-password normalises the email and sends the reset code", async () => {
  const { deps, sent } = resetDeps();

  const result = await requestPasswordReset({ email: " Nino@Example.com " }, deps);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(sent, ["nino@example.com"]);
});

test("forgot-password refuses a malformed email without sending anything", async () => {
  const { deps, sent } = resetDeps();

  const result = await requestPasswordReset({ email: "nope" }, deps);

  assert.deepEqual(result, { ok: false, code: "invalid_request" });
  assert.equal(sent.length, 0);
});

test("changing the password needs the current one; a wrong one changes nothing", async () => {
  const { updater, updated } = fakeUpdater();

  const result = await changePassword(
    { currentPassword: "guess", newPassword: "brand new password" },
    { auth, updater, email: "nino@example.com" },
  );

  assert.deepEqual(result, { ok: false, code: "wrong_current_password" });
  assert.equal(updated.length, 0);
});

test("changing the password with the right current one updates it", async () => {
  const { updater, updated } = fakeUpdater();

  const result = await changePassword(
    { currentPassword: "old password 1", newPassword: "brand new password" },
    { auth, updater, email: "nino@example.com" },
  );

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(updated, ["brand new password"]);
});

test("changing to the same password is reported, not silently accepted", async () => {
  const { updater } = fakeUpdater({ ok: false, reason: "same_password" });

  const result = await changePassword(
    { currentPassword: "old password 1", newPassword: "old password 1" },
    { auth, updater, email: "nino@example.com" },
  );

  assert.deepEqual(result, { ok: false, code: "same_password" });
});
