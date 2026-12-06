import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryAttemptLimiter, resetPasswordWithCode, verifySignUpCode, type CodeVerificationDeps } from "./codeVerification";
import type { CodePurpose, PasswordUpdateResult } from "./ports";

/** The provider knows one valid code per purpose for nino@example.com. */
function fakes(options: { update?: PasswordUpdateResult } = {}) {
  const checked: { email: string; code: string; purpose: CodePurpose }[] = [];
  const updated: string[] = [];
  const deps: CodeVerificationDeps = {
    verifier: {
      async verifyCode(email, code, purpose) {
        checked.push({ email, code, purpose });
        const valid = purpose === "signup" ? "482913" : "771204";
        return email === "nino@example.com" && code === valid;
      },
    },
    updater: {
      async updatePassword(password) {
        updated.push(password);
        return options.update ?? { ok: true };
      },
    },
    attempts: memoryAttemptLimiter({ maxFailures: 5, windowMs: 15 * 60_000 }),
  };
  return { deps, checked, updated };
}

test("the right sign-up code confirms the email and signs the user in", async () => {
  const { deps, checked } = fakes();

  const result = await verifySignUpCode({ email: " Nino@Example.com ", code: "482913" }, deps);

  assert.deepEqual(result, { ok: true });
  assert.deepEqual(checked, [{ email: "nino@example.com", code: "482913", purpose: "signup" }]);
});

test("a wrong sign-up code is refused", async () => {
  const { deps } = fakes();
  assert.deepEqual(await verifySignUpCode({ email: "nino@example.com", code: "000000" }, deps), { ok: false, code: "invalid_code" });
});

test("an 8-digit code (Supabase's current length) is checked with the provider", async () => {
  const { deps, checked } = fakes();

  await verifySignUpCode({ email: "nino@example.com", code: "4829 1375" }, deps);

  assert.deepEqual(checked, [{ email: "nino@example.com", code: "48291375", purpose: "signup" }]);
});

test("a code shorter than 6 or longer than 10 digits is refused without asking the provider", async () => {
  const { deps, checked } = fakes();

  assert.deepEqual(await verifySignUpCode({ email: "nino@example.com", code: "12345" }, deps), { ok: false, code: "invalid_code" });
  assert.deepEqual(await verifySignUpCode({ email: "nino@example.com", code: "12345678901" }, deps), { ok: false, code: "invalid_code" });
  assert.equal(checked.length, 0);
});

test("a code with letters is refused without asking the provider (spaces are forgiven)", async () => {
  const { deps, checked } = fakes();

  assert.deepEqual(await verifySignUpCode({ email: "nino@example.com", code: "12ab" }, deps), { ok: false, code: "invalid_code" });
  assert.equal(checked.length, 0);
  assert.deepEqual(await verifySignUpCode({ email: "nino@example.com", code: "482 913" }, deps), { ok: true });
});

test("after 5 wrong codes the email is locked for a while, even for the right code", async () => {
  const { deps, checked } = fakes();
  for (let i = 0; i < 5; i += 1) await verifySignUpCode({ email: "nino@example.com", code: "000000" }, deps);

  const result = await verifySignUpCode({ email: "nino@example.com", code: "482913" }, deps);

  assert.deepEqual(result, { ok: false, code: "too_many_attempts" });
  assert.equal(checked.length, 5, "the locked attempt never reaches the provider");
});

test("the lock opens again after the window", () => {
  let now = 0;
  const limiter = memoryAttemptLimiter({ maxFailures: 2, windowMs: 1_000, now: () => now });
  limiter.recordFailure("k");
  limiter.recordFailure("k");
  assert.equal(limiter.isLocked("k"), true);
  now = 1_001;
  assert.equal(limiter.isLocked("k"), false);
});

test("the right recovery code with a good new password sets the password", async () => {
  const { deps, checked, updated } = fakes();

  const result = await resetPasswordWithCode({ email: "nino@example.com", code: "771204", password: "a brand new pass" }, deps);

  assert.deepEqual(result, { ok: true });
  assert.equal(checked[0].purpose, "recovery");
  assert.deepEqual(updated, ["a brand new pass"]);
});

test("a short new password is refused before the code is checked, so the code isn't used up", async () => {
  const { deps, checked, updated } = fakes();

  const result = await resetPasswordWithCode({ email: "nino@example.com", code: "771204", password: "short" }, deps);

  assert.deepEqual(result, { ok: false, code: "weak_password" });
  assert.equal(checked.length, 0);
  assert.equal(updated.length, 0);
});

test("a wrong recovery code never changes the password", async () => {
  const { deps, updated } = fakes();

  const result = await resetPasswordWithCode({ email: "nino@example.com", code: "000000", password: "a brand new pass" }, deps);

  assert.deepEqual(result, { ok: false, code: "invalid_code" });
  assert.equal(updated.length, 0);
});

test("a sign-up code can't be used as a password-reset code", async () => {
  const { deps, updated } = fakes();

  const result = await resetPasswordWithCode({ email: "nino@example.com", code: "482913", password: "a brand new pass" }, deps);

  assert.deepEqual(result, { ok: false, code: "invalid_code" });
  assert.equal(updated.length, 0);
});
