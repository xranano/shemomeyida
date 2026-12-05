import { authenticate, type AuthenticateResult } from "./authenticate";
import type { CurrentUserDeps } from "./currentUser";
import { dbUserDirectory } from "./directory";
import { supabaseAuthProvider } from "./supabase";

export type { Principal } from "./currentUser";
export type { AuthenticateResult } from "./authenticate";

function productionDeps(): CurrentUserDeps {
  return { provider: supabaseAuthProvider(), directory: dbUserDirectory() };
}

/**
 * The one way a wallet route finds out who is calling.
 * The browser sends the Supabase access token as `Authorization: Bearer <token>`.
 *
 *   const auth = await requireUser(request);
 *   if (!auth.ok) return auth.response;   // 401 not_signed_in, or 503 auth_unavailable
 *   const { userId } = auth.user;         // filter every query by this, never by a client-sent id
 */
export function requireUser(request: Request): Promise<AuthenticateResult> {
  return authenticate(request, productionDeps());
}
