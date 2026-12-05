import { redirect } from "next/navigation";
import type { MeResponse } from "@/lib/contracts";
import { authenticate, type AuthenticateResult } from "./authenticate";
import { resolveCaller, type Caller, type CallerDeps } from "./caller";
import { getSessionUser as sessionUserFrom, type Principal } from "./currentUser";
import { dbUserDirectory } from "./directory";
import { buildMe } from "./me";
import type { SessionReader } from "./ports";
import { cookieSession } from "./session";
import { supabaseAuthProvider } from "./supabase";

export { requireHuman } from "./caller";
export type { Caller } from "./caller";
export type { Principal } from "./currentUser";
export type { AuthenticateResult } from "./authenticate";

// Opened only when a request actually has no Bearer token, so Bearer-only callers never need cookies.
const sessionCookie: SessionReader = {
  getSessionAccount: async () => (await cookieSession()).getSessionAccount(),
};

function productionDeps(): CallerDeps {
  const directory = dbUserDirectory();
  return { provider: supabaseAuthProvider(), directory, secrets: directory, session: sessionCookie };
}

/**
 * Who a wallet request is for: a signed-in human (`Authorization: Bearer <Supabase token>`,
 * or the session cookie from the wallet site) or the chat agent (`x-mcp-secret`).
 * Cookie sessions count for POST/PATCH/DELETE only from our own origin (CSRF). Null means 401. Throws when Supabase cannot be asked.
 * Filter every query by `caller.userId`, never by an id the client sent.
 */
export async function getCaller(request: Request): Promise<Caller | null> {
  return resolveCaller(request, productionDeps());
}

/**
 * Signed-in humans only, with ready error responses (401 / 503):
 *
 *   const auth = await requireUser(request);
 *   if (!auth.ok) return auth.response;
 */
export async function requireUser(request: Request): Promise<AuthenticateResult> {
  return authenticate(request, productionDeps());
}

/**
 * For wallet pages and server actions: the signed-in user from the session cookie, or null.
 *
 *   const user = await getSessionUser();
 *   if (!user) redirect("/sign-in");
 */
// async: a missing database setting becomes a rejected promise that callers can .catch(), not a throw.
export async function getSessionUser(): Promise<Principal | null> {
  return sessionUserFrom({ session: sessionCookie, directory: dbUserDirectory() });
}

/**
 * For wallet pages and their server actions: the signed-in user, or a redirect to /sign-in.
 * An action is a public POST endpoint, so call this in every action too, not only in the page.
 */
export async function requirePageUser(): Promise<Principal> {
  const user = await getSessionUser();
  if (!user) redirect("/sign-in");
  return user;
}

/** What the profile page shows: email, and whether a card, mandate and agent secret exist. */
export async function getAccountSummary(user: Principal): Promise<MeResponse> {
  return buildMe(user, dbUserDirectory());
}
