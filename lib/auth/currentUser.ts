import type { AuthAccount, AuthProvider, SessionReader, UserDirectory } from "./ports";

/** The signed-in wallet user making this request. */
export interface Principal {
  userId: string;
  email: string;
}

export interface CurrentUserDeps {
  provider: AuthProvider;
  directory: UserDirectory;
  /** Cookie session (wallet pages, forms). Optional: without it only Bearer tokens count. */
  session?: SessionReader;
}

/** The Supabase access token from `Authorization: Bearer <token>`, or null. */
function readBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) return null;
  return header.slice("bearer ".length).trim() || null;
}

/** Who is calling, or null for nobody. */
export async function getCurrentUser(request: Request, deps: CurrentUserDeps): Promise<Principal | null> {
  const token = readBearerToken(request);
  // A Bearer header decides on its own: a bad token never falls back to the cookie.
  const account: AuthAccount | null = token
    ? await deps.provider.verifyAccessToken(token)
    : ((await deps.session?.getSessionAccount()) ?? null);
  // A token issued to an outside app (Claude's connector) is the agent, not the human:
  // it may only call /api/mcp, never the wallet API where mandates are signed and orders confirmed.
  if (account?.oauthClientId) return null;
  return toPrincipal(account, deps.directory);
}

/** For wallet pages and server actions, which have no Request: the user behind the session cookie. */
export async function getSessionUser(deps: { session: SessionReader; directory: UserDirectory }): Promise<Principal | null> {
  return toPrincipal(await deps.session.getSessionAccount(), deps.directory);
}

async function toPrincipal(account: AuthAccount | null, directory: UserDirectory): Promise<Principal | null> {
  if (!account) return null;
  // Supabase also refuses to sign in unverified accounts; this is the second lock (decision 8).
  if (!account.emailConfirmed) return null;

  const user = await directory.findByAuthUserId(account.authUserId);
  if (!user) return null;
  return { userId: user.userId, email: user.email };
}
