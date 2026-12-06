import { isAuthApiError, type SupabaseClient } from "@supabase/supabase-js";
import { db } from "@/lib/db";
import { AuthUnavailableError, type AuthCodeIssuer, type IssuedCode } from "./ports";

/**
 * AuthCodeIssuer backed by Supabase's admin API (service key, server only).
 * generateLink creates the account when needed and returns the one-time email code (email_otp)
 * WITHOUT sending an email; lib/auth/mailer.ts sends it. We never use the link it also returns.
 */
export function supabaseCodeIssuer(client: SupabaseClient = db()): AuthCodeIssuer {
  async function issue(params: Parameters<SupabaseClient["auth"]["admin"]["generateLink"]>[0]): Promise<IssuedCode> {
    const { data, error } = await client.auth.admin.generateLink(params);
    if (error) {
      if (error.code === "email_exists" || error.code === "user_already_exists") return { ok: false, reason: "already_confirmed" };
      if (error.code === "user_not_found") return { ok: false, reason: "unknown_user" };
      if (error.code === "weak_password") return { ok: false, reason: "weak_password" };
      // Never log the email or token; status and code are enough.
      const status = isAuthApiError(error) ? error.status : "network";
      throw new AuthUnavailableError(`generate link failed (${status}${error.code ? `, ${error.code}` : ""})`);
    }
    const code = data.properties?.email_otp;
    if (!code) throw new AuthUnavailableError("generate link returned no code");
    return { ok: true, code };
  }

  return {
    signupCode: (email, password) => issue({ type: "signup", email, password }),
    recoveryCode: (email) => issue({ type: "recovery", email }),
  };
}
