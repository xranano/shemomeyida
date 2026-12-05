import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryThrottle, sendRecoveryLink, sendSignupLink, type EmailLinkDeps } from "./emailLinks";
import type { AuthLinkIssuer, IssuedLink } from "./ports";

function deps(issued: IssuedLink, allow = true) {
  const sent: { kind: string; email: string; link: string }[] = [];
  const links: AuthLinkIssuer = { signupLink: async () => issued, recoveryLink: async () => issued };
  const linkDeps: EmailLinkDeps = {
    links,
    mailer: {
      sendSignupConfirmation: async (email, link) => void sent.push({ kind: "signup", email, link }),
      sendPasswordReset: async (email, link) => void sent.push({ kind: "recovery", email, link }),
    },
    throttle: { allow: () => allow },
    appUrl: "https://wallet.example/",
  };
  return { linkDeps, sent };
}

test("sign-up emails a confirmation link to our own confirm route, built from APP_URL", async () => {
  const { linkDeps, sent } = deps({ ok: true, tokenHash: "abc123" });

  const result = await sendSignupLink("nino@example.com", "a good password", linkDeps);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(sent, [
    { kind: "signup", email: "nino@example.com", link: "https://wallet.example/api/auth/confirm?token_hash=abc123&type=signup" },
  ]);
});

test("sign-up for an already confirmed account answers ok and sends nothing (no account probing)", async () => {
  const { linkDeps, sent } = deps({ ok: false, reason: "already_confirmed" });

  const result = await sendSignupLink("nino@example.com", "a good password", linkDeps);

  assert.deepEqual(result, { ok: true });
  assert.equal(sent.length, 0);
});

test("sign-up passes the provider's weak-password answer through", async () => {
  const { linkDeps } = deps({ ok: false, reason: "weak_password" });

  assert.deepEqual(await sendSignupLink("nino@example.com", "password", linkDeps), { ok: false, code: "weak_password" });
});

test("a second email to the same address too soon is refused as rate_limited", async () => {
  const { linkDeps, sent } = deps({ ok: true, tokenHash: "abc123" }, false);

  const result = await sendSignupLink("nino@example.com", "a good password", linkDeps);

  assert.deepEqual(result, { ok: false, code: "rate_limited" });
  assert.equal(sent.length, 0);
});

test("password reset emails a recovery link to our confirm route", async () => {
  const { linkDeps, sent } = deps({ ok: true, tokenHash: "r9" });

  const result = await sendRecoveryLink("nino@example.com", linkDeps);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(sent, [
    { kind: "recovery", email: "nino@example.com", link: "https://wallet.example/api/auth/confirm?token_hash=r9&type=recovery" },
  ]);
});

test("password reset for an unknown email answers ok and sends nothing", async () => {
  const { linkDeps, sent } = deps({ ok: false, reason: "unknown_user" });

  assert.deepEqual(await sendRecoveryLink("nobody@example.com", linkDeps), { ok: true });
  assert.equal(sent.length, 0);
});

test("the memory throttle allows one email per address per window", () => {
  let now = 1_000;
  const throttle = memoryThrottle(60_000, () => now);

  assert.equal(throttle.allow("nino@example.com"), true);
  assert.equal(throttle.allow("nino@example.com"), false);
  assert.equal(throttle.allow("ana@example.com"), true);
  now += 60_001;
  assert.equal(throttle.allow("nino@example.com"), true);
});

test("a sign-up email doesn't use up the limit for a password-reset email to the same address", async () => {
  const throttle = memoryThrottle(60_000);
  const { linkDeps, sent } = deps({ ok: true, tokenHash: "x" });
  const shared = { ...linkDeps, throttle };

  await sendSignupLink("nino@example.com", "a good password", shared);
  const reset = await sendRecoveryLink("nino@example.com", shared);

  assert.deepEqual(reset, { ok: true });
  assert.deepEqual(sent.map((s) => s.kind), ["signup", "recovery"]);
});
