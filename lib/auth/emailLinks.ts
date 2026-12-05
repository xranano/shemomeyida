import type { AuthFormCode } from "./password";
import type { AuthLinkIssuer, AuthMailer, LinkPurpose, SendThrottle } from "./ports";

/**
 * Sign-up confirmation and password-reset emails, sent by us instead of Supabase.
 * Supabase's built-in mailer allows only a few emails an hour, which broke sign-up.
 *
 * Both answer the same way whether or not the account exists, so the forms can't be
 * used to find out who has an account.
 */
export interface EmailLinkDeps {
  links: AuthLinkIssuer;
  mailer: AuthMailer;
  throttle: SendThrottle;
  /** Our own public URL (APP_URL). Links are built from it, never from the request. */
  appUrl: string;
}

export type EmailLinkResult = { ok: true } | { ok: false; code: AuthFormCode };

/** /api/auth/confirm checks the token and sends the user on to sign-in or /reset-password. */
function confirmLink(appUrl: string, tokenHash: string, purpose: LinkPurpose): string {
  const url = new URL("/api/auth/confirm", appUrl);
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", purpose);
  return url.toString();
}

export async function sendSignupLink(email: string, password: string, deps: EmailLinkDeps): Promise<EmailLinkResult> {
  // Checked before anything else, so even "already confirmed" answers are rate limited the same way.
  if (!deps.throttle.allow(`signup:${email}`)) return { ok: false, code: "rate_limited" };

  const issued = await deps.links.signupLink(email, password);
  if (!issued.ok) return issued.reason === "weak_password" ? { ok: false, code: "weak_password" } : { ok: true };

  await deps.mailer.sendSignupConfirmation(email, confirmLink(deps.appUrl, issued.tokenHash, "signup"));
  return { ok: true };
}

export async function sendRecoveryLink(email: string, deps: EmailLinkDeps): Promise<EmailLinkResult> {
  if (!deps.throttle.allow(`recovery:${email}`)) return { ok: false, code: "rate_limited" };

  const issued = await deps.links.recoveryLink(email);
  if (!issued.ok) return { ok: true };

  await deps.mailer.sendPasswordReset(email, confirmLink(deps.appUrl, issued.tokenHash, "recovery"));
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
