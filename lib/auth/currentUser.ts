import type { AuthProvider, UserDirectory } from "./ports";

/** The signed-in wallet user making this request. */
export interface Principal {
  userId: string;
  email: string;
}

export interface CurrentUserDeps {
  provider: AuthProvider;
  directory: UserDirectory;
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
  if (!token) return null;

  const account = await deps.provider.verifyAccessToken(token);
  if (!account) return null;
  // Supabase also refuses to sign in unverified accounts; this is the second lock (decision 8).
  if (!account.emailConfirmed) return null;

  const user = await deps.directory.findByAuthUserId(account.authUserId);
  if (!user) return null;
  return { userId: user.userId, email: user.email };
}
