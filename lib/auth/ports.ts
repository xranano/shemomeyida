// The two things auth needs from the outside world. Logic and routes depend on
// these interfaces, never on Supabase directly, so tests can pass in fakes and
// the provider can be swapped without touching the logic.

/** A sign-in account, as confirmed by the auth provider's server. */
export interface AuthAccount {
  authUserId: string;
  email: string;
  emailConfirmed: boolean;
  /**
   * Set when the token was issued to an outside app through Supabase's OAuth server
   * (Claude's connector, for example): the app's client id. Absent for the wallet's own sessions.
   */
  oauthClientId?: string | null;
}

export interface AuthProvider {
  /**
   * Checks an access token with the provider's server (signature, expiry, revocation).
   * Returns null for a token that is invalid or expired.
   * Throws AuthUnavailableError when the provider cannot be asked.
   */
  verifyAccessToken(accessToken: string): Promise<AuthAccount | null>;
}

export type PasswordSignInResult =
  | { ok: true; account: AuthAccount }
  | { ok: false; reason: "invalid_credentials" | "email_not_confirmed" };

export type SignUpResult = { ok: true } | { ok: false; reason: "weak_password" | "rate_limited" };

/** Email + password sign-in that keeps the session in a cookie. Supabase hashes the password. */
export interface PasswordAuth {
  signInWithPassword(email: string, password: string): Promise<PasswordSignInResult>;
  /** confirmUrl: where the verification email's link sends the user back to. */
  signUp(email: string, password: string, confirmUrl: string): Promise<SignUpResult>;
  signOut(): Promise<void>;
}

/** The account signed in through the session cookie, checked with the provider. Null when none. */
export interface SessionReader {
  getSessionAccount(): Promise<AuthAccount | null>;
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

/** Why the email link was sent: to confirm a new account, or to reset a forgotten password. */
export type LinkPurpose = "signup" | "recovery";

/** What the email link carried: a PKCE code, or a token hash from a custom email template. */
export type ConfirmationLink =
  | { kind: "code"; code: string; purpose: LinkPurpose }
  | { kind: "token_hash"; tokenHash: string; purpose: LinkPurpose };

/** Turns a confirmation link into a verified email (and a session cookie). False when the link is bad or used. */
export interface EmailConfirmer {
  confirm(link: ConfirmationLink): Promise<boolean>;
}

export type PasswordUpdateResult = { ok: true } | { ok: false; reason: "weak_password" | "same_password" };

/** Sets a new password for whoever is signed in on this session. */
export interface PasswordUpdater {
  updatePassword(newPassword: string): Promise<PasswordUpdateResult>;
}

/** Emails a password-reset link. Says nothing about whether the email has an account. */
export interface PasswordResetSender {
  sendPasswordReset(email: string, redirectUrl: string): Promise<{ ok: true } | { ok: false; reason: "rate_limited" }>;
}
