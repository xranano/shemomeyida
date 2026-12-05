import { authenticate, type AuthenticateResult } from "./authenticate";
import { resolveCaller, type Caller, type CallerDeps } from "./caller";
import { dbUserDirectory } from "./directory";
import { supabaseAuthProvider } from "./supabase";

export { requireHuman } from "./caller";
export type { Caller } from "./caller";
export type { Principal } from "./currentUser";
export type { AuthenticateResult } from "./authenticate";

function productionDeps(): CallerDeps {
  const directory = dbUserDirectory();
  return { provider: supabaseAuthProvider(), directory, secrets: directory };
}

/**
 * Who a wallet request is for: a signed-in human (`Authorization: Bearer <Supabase token>`)
 * or the chat agent (`x-mcp-secret`). Null means 401. Throws when Supabase cannot be asked.
 * Filter every query by `caller.userId`, never by an id the client sent.
 */
export function getCaller(request: Request): Promise<Caller | null> {
  return resolveCaller(request, productionDeps());
}

/**
 * Signed-in humans only, with ready error responses (401 / 503):
 *
 *   const auth = await requireUser(request);
 *   if (!auth.ok) return auth.response;
 */
export function requireUser(request: Request): Promise<AuthenticateResult> {
  return authenticate(request, productionDeps());
}
