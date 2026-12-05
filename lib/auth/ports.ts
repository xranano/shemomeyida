// The two things auth needs from the outside world. Logic and routes depend on
// these interfaces, never on Supabase directly, so tests can pass in fakes and
// the provider can be swapped without touching the logic.

/** A sign-in account, as confirmed by the auth provider's server. */
export interface AuthAccount {
  authUserId: string;
  email: string;
  emailConfirmed: boolean;
}

export interface AuthProvider {
  /**
   * Checks an access token with the provider's server (signature, expiry, revocation).
   * Returns null for a token that is invalid or expired.
   * Throws AuthUnavailableError when the provider cannot be asked.
   */
  verifyAccessToken(accessToken: string): Promise<AuthAccount | null>;
}

/** A row in our own `users` table. */
export interface AppUser {
  userId: string;
  email: string;
}

export interface AccountSummary {
  hasCard: boolean;
  hasActiveMandate: boolean;
  hasMcpSecret: boolean;
}

export interface UserDirectory {
  findByAuthUserId(authUserId: string): Promise<AppUser | null>;
  summarize(userId: string): Promise<AccountSummary>;
}

/** Finds the user behind a chat-agent (MCP) secret. Only the secret's hash is stored. */
export interface McpSecretLookup {
  findUserIdByMcpSecret(secret: string): Promise<string | null>;
}

/** Thrown when the provider or the database cannot be asked. Routes answer 503, never 200. */
export class AuthUnavailableError extends Error {}
