import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryThrottle, sendRecoveryCode, sendSignupCode, type EmailCodeDeps } from "./emailCodes";
import type { AuthCodeIssuer, IssuedCode } from "./ports";

function deps(issued: IssuedCode, allow = true) {
  const sent: { kind: string; email: string; code: string }[] = [];
  const codes: AuthCodeIssuer = { signupCode: async () => issued, recoveryCode: async () => issued };
  const codeDeps: EmailCodeDeps = {
    codes,
    mailer: {
      sendSignupCode: async (email, code) => void sent.push({ kind: "signup", email, code }),
      sendPasswordResetCode: async (email, code) => void sent.push({ kind: "recovery", email, code }),
    },
    throttle: { allow: () => allow },
  };
  return { codeDeps, sent };
}

test("sign-up emails the 6-digit confirmation code, not a link", async () => {
  const { codeDeps, sent } = deps({ ok: true, code: "482913" });

  const result = await sendSignupCode("nino@example.com", "a good password", codeDeps);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(sent, [{ kind: "signup", email: "nino@example.com", code: "482913" }]);
});

test("sign-up for an already confirmed account answers ok and sends nothing (no account probing)", async () => {
  const { codeDeps, sent } = deps({ ok: false, reason: "already_confirmed" });

  const result = await sendSignupCode("nino@example.com", "a good password", codeDeps);

  assert.deepEqual(result, { ok: true });
  assert.equal(sent.length, 0);
});

test("sign-up passes the provider's weak-password answer through", async () => {
  const { codeDeps } = deps({ ok: false, reason: "weak_password" });

  assert.deepEqual(await sendSignupCode("nino@example.com", "password", codeDeps), { ok: false, code: "weak_password" });
});

test("a second email to the same address too soon is refused as rate_limited", async () => {
  const { codeDeps, sent } = deps({ ok: true, code: "482913" }, false);

  const result = await sendSignupCode("nino@example.com", "a good password", codeDeps);

  assert.deepEqual(result, { ok: false, code: "rate_limited" });
  assert.equal(sent.length, 0);
});

test("password reset emails a 6-digit recovery code", async () => {
  const { codeDeps, sent } = deps({ ok: true, code: "771204" });

  const result = await sendRecoveryCode("nino@example.com", codeDeps);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(sent, [{ kind: "recovery", email: "nino@example.com", code: "771204" }]);
});

test("password reset for an unknown email answers ok and sends nothing", async () => {
  const { codeDeps, sent } = deps({ ok: false, reason: "unknown_user" });

  assert.deepEqual(await sendRecoveryCode("nobody@example.com", codeDeps), { ok: true });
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
  const { codeDeps, sent } = deps({ ok: true, code: "111111" });
  const shared = { ...codeDeps, throttle };

  await sendSignupCode("nino@example.com", "a good password", shared);
  const reset = await sendRecoveryCode("nino@example.com", shared);

  assert.deepEqual(reset, { ok: true });
  assert.deepEqual(sent.map((s) => s.kind), ["signup", "recovery"]);
});
