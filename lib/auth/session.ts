import { createServerClient } from "@supabase/ssr";
import { isAuthApiError, isAuthSessionMissingError, type AuthError, type User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import {
  AuthUnavailableError,
  type AuthAccount,
  type EmailConfirmer,
  type PasswordAuth,
  type PasswordResetSender,
  type PasswordUpdater,
  type SessionReader,
} from "./ports";

export type CookieSession = SessionReader & PasswordAuth & EmailConfirmer & PasswordUpdater & PasswordResetSender;

/**
 * The browser's Supabase session, kept in HttpOnly cookies. The only file in lib/auth that
 * touches cookies. Uses the public anon key: the service key never goes near a session.
 *
 * Create one per request (Supabase's rule): it remembers cache headers from its first write.
 */
export async function cookieSession(): Promise<CookieSession> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new AuthUnavailableError("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set");

  const cookieStore = await cookies();
  const client = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server components cannot set cookies. middleware.ts refreshes the session instead.
        }
      },
    },
  });

  return {
    async getSessionAccount() {
      // getUser() asks the Auth server. getSession() would trust whatever the cookie says.
      const { data, error } = await client.auth.getUser();
      if (error) {
        if (isAuthSessionMissingError(error) || isClientError(error)) return null;
        throw unavailable(error);
      }
      return toAccount(data.user);
    },

    async signInWithPassword(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) {
        if (error.code === "email_not_confirmed") return { ok: false, reason: "email_not_confirmed" };
        if (isClientError(error)) return { ok: false, reason: "invalid_credentials" };
        throw unavailable(error);
      }
      const account = toAccount(data.user);
      return account ? { ok: true, account } : { ok: false, reason: "invalid_credentials" };
    },

    async signUp(email, password, confirmUrl) {
      const { error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: confirmUrl } });
      if (!error) return { ok: true };
      if (error.code === "weak_password") return { ok: false, reason: "weak_password" };
      if (error.status === 429 || error.code?.startsWith("over_")) return { ok: false, reason: "rate_limited" };
      // Never tell the form an email is taken: that would let anyone probe for accounts.
      if (error.code === "user_already_exists" || error.code === "email_exists") return { ok: true };
      throw unavailable(error);
    },

    async signOut() {
      // Only this browser's session. Other devices stay signed in.
      await client.auth.signOut({ scope: "local" });
    },

    async confirm(link) {
      const { error } =
        link.kind === "code"
          ? await client.auth.exchangeCodeForSession(link.code)
          : await client.auth.verifyOtp({
              token_hash: link.tokenHash,
              type: link.purpose === "recovery" ? "recovery" : "email",
            });
      if (!error) return true;
      if (isClientError(error)) return false;
      throw unavailable(error);
    },

    async updatePassword(newPassword) {
      const { error } = await client.auth.updateUser({ password: newPassword });
      if (!error) return { ok: true };
      if (error.code === "same_password") return { ok: false, reason: "same_password" };
      if (error.code === "weak_password") return { ok: false, reason: "weak_password" };
      throw unavailable(error);
    },

    async sendPasswordReset(email, redirectUrl) {
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl });
      if (!error) return { ok: true };
      if (error.status === 429 || error.code?.startsWith("over_")) return { ok: false, reason: "rate_limited" };
      // Any other "client" error (for example an unknown email) still gets the generic answer.
      if (isClientError(error)) return { ok: true };
      throw unavailable(error);
    },
  };
}

function toAccount(user: User | null): AuthAccount | null {
  if (!user?.email) return null;
  return { authUserId: user.id, email: user.email.toLowerCase(), emailConfirmed: Boolean(user.email_confirmed_at) };
}

/** 4xx from Supabase: the request was wrong (bad password, used link). Not an outage. */
function isClientError(error: AuthError): boolean {
  return isAuthApiError(error) && error.status < 500;
}

function unavailable(error: AuthError): AuthUnavailableError {
  return new AuthUnavailableError(`auth server error (${error.status ?? "network"}${error.code ? `, ${error.code}` : ""})`);
}
