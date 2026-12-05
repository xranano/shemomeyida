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

export type PasswordSignInResult =
  | { ok: true; account: AuthAccount }
  | { ok: false; reason: "invalid_credentials" | "email_not_confirmed" };


/** Email + password sign-in that keeps the session in a cookie. Supabase hashes the password. */
export interface PasswordAuth {
  signInWithPassword(email: string, password: string): Promise<PasswordSignInResult>;
  /** confirmUrl: where the verification email's link sends the user back to. */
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

/**
 * Creates the account (or finds it) and hands back the email-link token instead of letting
 * Supabase send the email. We send it ourselves, so Supabase's mail limit doesn't apply.
 */
export type IssuedLink =
  | { ok: true; tokenHash: string }
  | { ok: false; reason: "already_confirmed" | "unknown_user" | "weak_password" };

export interface AuthLinkIssuer {
  signupLink(email: string, password: string): Promise<IssuedLink>;
  recoveryLink(email: string): Promise<IssuedLink>;
}

/** Sends the account emails. Throws AuthUnavailableError when the email can't be sent. */
export interface AuthMailer {
  sendSignupConfirmation(email: string, link: string): Promise<void>;
  sendPasswordReset(email: string, link: string): Promise<void>;
}

/** Says whether another email may go to this address now (stops inbox flooding). */
export interface SendThrottle {
  allow(key: string): boolean;
}
