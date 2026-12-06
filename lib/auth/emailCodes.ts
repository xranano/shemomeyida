import type { AuthFormCode } from "./password";
import type { AuthCodeIssuer, AuthMailer, SendThrottle } from "./ports";

/**
 * Sign-up confirmation and password-reset emails, sent by us instead of Supabase.
 * They carry a one-time code the user types into the site: no link, so no redirect settings
 * can send anyone to the wrong address.
 *
 * Both answer the same way whether or not the account exists, so the forms can't be
 * used to find out who has an account.
 */
export interface EmailCodeDeps {
  codes: AuthCodeIssuer;
  mailer: AuthMailer;
  throttle: SendThrottle;
}

export type EmailCodeResult = { ok: true } | { ok: false; code: AuthFormCode };

export async function sendSignupCode(email: string, password: string, deps: EmailCodeDeps): Promise<EmailCodeResult> {
  // Checked before anything else, so even "already confirmed" answers are rate limited the same way.
  if (!deps.throttle.allow(`signup:${email}`)) return { ok: false, code: "rate_limited" };

  const issued = await deps.codes.signupCode(email, password);
  if (!issued.ok) return issued.reason === "weak_password" ? { ok: false, code: "weak_password" } : { ok: true };

  await deps.mailer.sendSignupCode(email, issued.code);
  return { ok: true };
}

export async function sendRecoveryCode(email: string, deps: EmailCodeDeps): Promise<EmailCodeResult> {
  if (!deps.throttle.allow(`recovery:${email}`)) return { ok: false, code: "rate_limited" };

  const issued = await deps.codes.recoveryCode(email);
  if (!issued.ok) return { ok: true };

  await deps.mailer.sendPasswordResetCode(email, issued.code);
  return { ok: true };
}

/**
 * One email per address per window, remembered in this server instance's memory.
 * shortcut: Vercel can run several instances, so a determined sender gets a few more through;
 * a shared store (database row or Redis) would make this exact.
 */
export function memoryThrottle(windowMs: number, now: () => number = Date.now): SendThrottle {
  const lastSent = new Map<string, number>();
  return {
    allow(key) {
      const previous = lastSent.get(key);
      if (previous !== undefined && now() - previous < windowMs) return false;
      lastSent.set(key, now());
      return true;
    },
  };
}
