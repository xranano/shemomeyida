import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmEmail } from "./confirm";
import type { ConfirmationLink, EmailConfirmer } from "./ports";

function fakeConfirmer(accepts: boolean) {
  const seen: ConfirmationLink[] = [];
  const confirmer: EmailConfirmer = {
    confirm: async (link) => {
      seen.push(link);
      return accepts;
    },
  };
  return { confirmer, seen };
}

test("a good confirmation code sends the user to sign-in with a confirmed notice", async () => {
  const { confirmer, seen } = fakeConfirmer(true);

  const redirectTo = await confirmEmail(new URL("https://wallet.example/api/auth/confirm?code=abc"), { confirmer });

  assert.equal(redirectTo, "/sign-in?confirmed=1");
  assert.deepEqual(seen, [{ kind: "code", code: "abc", purpose: "signup" }]);
});

test("a used or forged code lands on sign-in with a link_invalid notice", async () => {
  const { confirmer } = fakeConfirmer(false);

  const redirectTo = await confirmEmail(new URL("https://wallet.example/api/auth/confirm?code=used"), { confirmer });

  assert.equal(redirectTo, "/sign-in?error=link_invalid");
});

test("a link with nothing to confirm is refused without asking the provider", async () => {
  const { confirmer, seen } = fakeConfirmer(true);

  const redirectTo = await confirmEmail(new URL("https://wallet.example/api/auth/confirm"), { confirmer });

  assert.equal(redirectTo, "/sign-in?error=link_invalid");
  assert.equal(seen.length, 0);
});

test("a sign-up token_hash link is confirmed too (custom email template)", async () => {
  const { confirmer, seen } = fakeConfirmer(true);

  const redirectTo = await confirmEmail(
    new URL("https://wallet.example/api/auth/confirm?token_hash=th1&type=signup"),
    { confirmer },
  );

  assert.equal(redirectTo, "/sign-in?confirmed=1");
  assert.deepEqual(seen, [{ kind: "token_hash", tokenHash: "th1", purpose: "signup" }]);
});

test("ignores any next= or redirect_to= in the link, so it can't bounce users to another site", async () => {
  const { confirmer } = fakeConfirmer(true);

  const redirectTo = await confirmEmail(
    new URL("https://wallet.example/api/auth/confirm?code=abc&next=https://evil.example&redirect_to=//evil.example"),
    { confirmer },
  );

  assert.equal(redirectTo, "/sign-in?confirmed=1");
});

test("a password-reset link signs the user in and sends them to set a new password", async () => {
  const { confirmer, seen } = fakeConfirmer(true);

  const redirectTo = await confirmEmail(
    new URL("https://wallet.example/api/auth/confirm?token_hash=th2&type=recovery"),
    { confirmer },
  );

  assert.equal(redirectTo, "/reset-password");
  assert.deepEqual(seen, [{ kind: "token_hash", tokenHash: "th2", purpose: "recovery" }]);
});

test("a password-reset code (type=recovery in our redirect URL) is a recovery too", async () => {
  const { confirmer, seen } = fakeConfirmer(true);

  const redirectTo = await confirmEmail(
    new URL("https://wallet.example/api/auth/confirm?type=recovery&code=c2"),
    { confirmer },
  );

  assert.equal(redirectTo, "/reset-password");
  assert.deepEqual(seen, [{ kind: "code", code: "c2", purpose: "recovery" }]);
});

test("a bad password-reset link goes back to forgot-password with a notice", async () => {
  const { confirmer } = fakeConfirmer(false);

  const redirectTo = await confirmEmail(
    new URL("https://wallet.example/api/auth/confirm?token_hash=old&type=recovery"),
    { confirmer },
  );

  assert.equal(redirectTo, "/forgot-password?error=link_invalid");
});
