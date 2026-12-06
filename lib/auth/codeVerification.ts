import { z } from "zod";
import { email, MAX_PASSWORD_LENGTH, MIN_NEW_PASSWORD_LENGTH, type AuthFormCode } from "./password";
import type { EmailCodeVerifier, PasswordUpdater } from "./ports";

// The user types the one-time code (6 to 10 digits) from our email into the site (sign-up, or forgot password).
// A short code can be guessed if nothing stops retries, so wrong codes per email are counted
// and the email is locked for a while after a few (Supabase also limits verify calls per IP).

export interface AttemptLimiter {
  isLocked(key: string): boolean;
  recordFailure(key: string): void;
  clear(key: string): void;
}

export interface CodeVerificationDeps {
  verifier: EmailCodeVerifier;
  updater: PasswordUpdater;
  attempts: AttemptLimiter;
}

export type CodeResult = { ok: true } | { ok: false; code: AuthFormCode };

/**
 * 6 to 10 digits: Supabase's "Email OTP Length" can be set anywhere in that range
 * (our project currently sends 8). Spaces the user typed (or pasted) are forgiven.
 */
const emailCode = z
  .string()
  .transform((value) => value.replace(/\s+/g, ""))
  .pipe(z.string().regex(/^\d{6,10}$/));

const SignUpCodeInput = z.object({ email, code: emailCode });
const ResetCodeInput = z.object({ email, code: emailCode, password: z.string().max(MAX_PASSWORD_LENGTH) });

/** The sign-up code: confirms the email and signs the user in on this session. */
export async function verifySignUpCode(input: unknown, deps: CodeVerificationDeps): Promise<CodeResult> {
  const parsed = SignUpCodeInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_code" };
  return checkCode(parsed.data.email, parsed.data.code, "signup", deps);
}

/** Forgot password: the recovery code and the new password, on one form. */
export async function resetPasswordWithCode(input: unknown, deps: CodeVerificationDeps): Promise<CodeResult> {
  const parsed = ResetCodeInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_code" };
  // Checked first: a code is single-use, so it must not be spent on a password we'd refuse.
  if (parsed.data.password.length < MIN_NEW_PASSWORD_LENGTH) return { ok: false, code: "weak_password" };

  const checked = await checkCode(parsed.data.email, parsed.data.code, "recovery", deps);
  if (!checked.ok) return checked;
  const updated = await deps.updater.updatePassword(parsed.data.password);
  return updated.ok ? { ok: true } : { ok: false, code: updated.reason };
}

async function checkCode(
  address: string,
  code: string,
  purpose: "signup" | "recovery",
  deps: CodeVerificationDeps,
): Promise<CodeResult> {
  const key = `${purpose}:${address}`;
  if (deps.attempts.isLocked(key)) return { ok: false, code: "too_many_attempts" };
  if (!(await deps.verifier.verifyCode(address, code, purpose))) {
    deps.attempts.recordFailure(key);
    return { ok: false, code: "invalid_code" };
  }
  deps.attempts.clear(key);
  return { ok: true };
}

/**
 * Counts wrong codes per key inside a window, in this server instance's memory.
 * shortcut: Vercel can run several instances, each counting separately; Supabase's own
 * per-IP limit on verify calls still applies. A shared store would make this exact.
 */
export function memoryAttemptLimiter(options: { maxFailures: number; windowMs: number; now?: () => number }): AttemptLimiter {
  const now = options.now ?? Date.now;
  const failures = new Map<string, number[]>();
  const recent = (key: string) => (failures.get(key) ?? []).filter((at) => now() - at < options.windowMs);
  return {
    isLocked: (key) => recent(key).length >= options.maxFailures,
    recordFailure(key) {
      failures.set(key, [...recent(key), now()]);
    },
    clear(key) {
      failures.delete(key);
    },
  };
}
