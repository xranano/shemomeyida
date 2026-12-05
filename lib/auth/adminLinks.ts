import { isAuthApiError, type SupabaseClient } from "@supabase/supabase-js";
import { db } from "@/lib/db";
import { AuthUnavailableError, type AuthLinkIssuer, type IssuedLink } from "./ports";

/**
 * AuthLinkIssuer backed by Supabase's admin API (service key, server only).
 * generateLink creates the account when needed and returns the email token
 * WITHOUT sending an email; lib/auth/mailer.ts sends it.
 */
export function supabaseLinkIssuer(client: SupabaseClient = db()): AuthLinkIssuer {
  async function issue(params: Parameters<SupabaseClient["auth"]["admin"]["generateLink"]>[0]): Promise<IssuedLink> {
    const { data, error } = await client.auth.admin.generateLink(params);
    if (error) {
      if (error.code === "email_exists" || error.code === "user_already_exists") return { ok: false, reason: "already_confirmed" };
      if (error.code === "user_not_found") return { ok: false, reason: "unknown_user" };
      if (error.code === "weak_password") return { ok: false, reason: "weak_password" };
      // Never log the email or token; status and code are enough.
      const status = isAuthApiError(error) ? error.status : "network";
      throw new AuthUnavailableError(`generate link failed (${status}${error.code ? `, ${error.code}` : ""})`);
    }
    const tokenHash = data.properties?.hashed_token;
    if (!tokenHash) throw new AuthUnavailableError("generate link returned no token");
    return { ok: true, tokenHash };
  }

  return {
    signupLink: (email, password) => issue({ type: "signup", email, password }),
    recoveryLink: (email) => issue({ type: "recovery", email }),
  };
}
