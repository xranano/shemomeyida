import { test } from "node:test";
import assert from "node:assert/strict";
import { changePassword, requestPasswordReset, setNewPassword } from "./passwordReset";
import type { PasswordAuth, PasswordResetSender, PasswordUpdater, PasswordUpdateResult } from "./ports";

function fakeSender(result: Awaited<ReturnType<PasswordResetSender["sendPasswordReset"]>> = { ok: true }) {
  const sent: { email: string; redirectUrl: string }[] = [];
  const sender: PasswordResetSender = {
    sendPasswordReset: async (email, redirectUrl) => {
      sent.push({ email, redirectUrl });
      return result;
    },
  };
  return { sender, sent };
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

test("forgot-password sends a reset link pointing at our confirm route, built from APP_URL", async () => {
  const { sender, sent } = fakeSender();

  const result = await requestPasswordReset({ email: " Nino@Example.com " }, { sender, appUrl: "https://wallet.example/" });

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(sent, [{ email: "nino@example.com", redirectUrl: "https://wallet.example/api/auth/confirm?type=recovery" }]);
});

test("forgot-password refuses a malformed email without sending anything", async () => {
  const { sender, sent } = fakeSender();

  const result = await requestPasswordReset({ email: "nope" }, { sender, appUrl: "https://wallet.example" });

  assert.deepEqual(result, { ok: false, code: "invalid_request" });
  assert.equal(sent.length, 0);
});

test("forgot-password passes the provider's rate limit through", async () => {
  const { sender } = fakeSender({ ok: false, reason: "rate_limited" });

  const result = await requestPasswordReset({ email: "nino@example.com" }, { sender, appUrl: "https://wallet.example" });

  assert.deepEqual(result, { ok: false, code: "rate_limited" });
});

test("setting a new password after a reset link refuses short passwords", async () => {
  const { updater, updated } = fakeUpdater();

  const result = await setNewPassword({ password: "short" }, { updater });

  assert.deepEqual(result, { ok: false, code: "weak_password" });
  assert.equal(updated.length, 0);
});

test("setting a new password after a reset link updates it", async () => {
  const { updater, updated } = fakeUpdater();

  const result = await setNewPassword({ password: "brand new password" }, { updater });

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(updated, ["brand new password"]);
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
