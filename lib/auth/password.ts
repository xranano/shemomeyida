import { z } from "zod";
import type { Principal } from "./currentUser";
import { sendSignupCode, type EmailCodeDeps } from "./emailCodes";
import { AUTH_LIMITS } from "./limits";
import type { PasswordAuth, UserDirectory } from "./ports";

export const MAX_PASSWORD_LENGTH = AUTH_LIMITS.maxPasswordLength;

export const email = z.string().trim().toLowerCase().pipe(z.email());

const SignInInput = z.object({ email, password: z.string().min(1).max(MAX_PASSWORD_LENGTH) });

export const MIN_NEW_PASSWORD_LENGTH = AUTH_LIMITS.minPasswordLength;

export type AuthFormCode =
  | "invalid_request"
  | "invalid_credentials"
  | "email_not_confirmed"
  | "account_not_ready"
  | "weak_password"
  | "rate_limited"
  | "wrong_current_password"
  | "same_password"
  | "invalid_code"
  | "too_many_attempts";

export type SignInResult = { ok: true; user: Principal } | { ok: false; code: AuthFormCode };

export interface SignInDeps {
  auth: PasswordAuth;
  directory: UserDirectory;
}

export async function signIn(input: unknown, deps: SignInDeps): Promise<SignInResult> {
  const parsed = SignInInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_request" };

  const outcome = await deps.auth.signInWithPassword(parsed.data.email, parsed.data.password);
  if (!outcome.ok) return { ok: false, code: outcome.reason };

  // Second lock: Supabase should already refuse unverified accounts (decision 8).
  if (!outcome.account.emailConfirmed) {
    await deps.auth.signOut();
    return { ok: false, code: "email_not_confirmed" };
  }

  const user = await deps.directory.findByAuthUserId(outcome.account.authUserId);
  if (!user) {
    // Verified, but the verification trigger has not created our users row. Don't leave a half-session.
    await deps.auth.signOut();
    return { ok: false, code: "account_not_ready" };
  }
  return { ok: true, user: { userId: user.userId, email: user.email } };
}

const SignUpInput = z.object({ email, password: z.string().max(MAX_PASSWORD_LENGTH) });

export type SignUpOutcome = { ok: true } | { ok: false; code: AuthFormCode };

/** Validates the form, then creates the account and emails the one-time confirmation code (see emailCodes.ts). */
export async function signUp(input: unknown, deps: EmailCodeDeps): Promise<SignUpOutcome> {
  const parsed = SignUpInput.safeParse(input);
  if (!parsed.success) return { ok: false, code: "invalid_request" };
  if (parsed.data.password.length < MIN_NEW_PASSWORD_LENGTH) return { ok: false, code: "weak_password" };

  return sendSignupCode(parsed.data.email, parsed.data.password, deps);
}
