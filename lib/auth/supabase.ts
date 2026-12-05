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
      };
    },
  };
}
