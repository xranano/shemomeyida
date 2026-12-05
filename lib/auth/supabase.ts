import { isAuthApiError, type SupabaseClient } from "@supabase/supabase-js";
import { db } from "@/lib/db";
import { AuthUnavailableError, type AuthProvider } from "./ports";

/**
 * AuthProvider backed by Supabase Auth. The only file in lib/auth that knows Supabase.
 *
 * getUser(token) asks the Supabase Auth server, which checks the signature, expiry and
 * whether the session was revoked. Decoding the JWT ourselves would skip the revocation check.
 */
export function supabaseAuthProvider(client: SupabaseClient = db()): AuthProvider {
  return {
    async verifyAccessToken(accessToken) {
      const { data, error } = await client.auth.getUser(accessToken);
      if (error) {
        // 4xx: the token is bad, expired or revoked. Anything else: Supabase could not answer.
        if (isAuthApiError(error) && error.status < 500) return null;
        throw new AuthUnavailableError(`auth server error (${error.status ?? "network"})`);
      }
      const user = data.user;
      if (!user?.email) return null;
      return {
        authUserId: user.id,
        email: user.email.toLowerCase(),
        emailConfirmed: Boolean(user.email_confirmed_at),
        oauthClientId: oauthClientIdOf(accessToken),
      };
    },
  };
}

/**
 * The `client_id` claim of a token Supabase's OAuth server issued to an outside app, or null.
 * Read only after getUser() has accepted the token, so the payload is already verified.
 */
export function oauthClientIdOf(accessToken: string): string | null {
  const payload = accessToken.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { client_id?: unknown };
    return typeof claims.client_id === "string" && claims.client_id ? claims.client_id : null;
  } catch {
    return null;
  }
}
