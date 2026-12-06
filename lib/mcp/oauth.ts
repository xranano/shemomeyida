import { dbUserDirectory } from "@/lib/auth/directory";
import type { AuthProvider, UserDirectory } from "@/lib/auth/ports";
import { supabaseAuthProvider } from "@/lib/auth/supabase";
import { appBaseUrl } from "@/lib/shops/registry";

// Anano: sign-in for Claude's connector (claude.ai, Desktop, mobile) through Supabase's OAuth 2.1 server.
// The person adds the connector, signs in to the wallet, approves on /oauth/consent, and Claude
// gets a Supabase access token for that person. /api/mcp accepts it next to the per-user secret.
//
// Only tokens issued to an outside app (they carry `client_id`) count here. The wallet API refuses
// exactly those tokens (lib/auth/currentUser.ts), so the agent never gets the human's powers.

/** The MCP endpoint as Claude knows it. Must equal the URL in the connector, path included. */
export function mcpResourceUrl(): string {
  return `${appBaseUrl()}/api/mcp`;
}

/** Where Claude reads which authorization server to use (RFC 9728). */
export function protectedResourceMetadataUrl(): string {
  return `${appBaseUrl()}/.well-known/oauth-protected-resource/api/mcp`;
}

/** Supabase Auth's issuer, or null when Supabase is not configured. */
export function authorizationServer(): string | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL)?.trim().replace(/\/+$/, "");
  return url ? `${url}/auth/v1` : null;
}

/** RFC 9728 protected resource metadata for /api/mcp. */
export function protectedResourceMetadata() {
  const issuer = authorizationServer();
  return {
    resource: mcpResourceUrl(),
    authorization_servers: issuer ? [issuer] : [],
    bearer_methods_supported: ["header"],
    resource_name: "შემომეყიდა wallet",
  };
}

/** The `WWW-Authenticate` value for a 401 from /api/mcp: points Claude to the metadata. */
export function wwwAuthenticate(): string {
  return `Bearer resource_metadata="${protectedResourceMetadataUrl()}"`;
}

/** A JWT has three dot-separated parts; our per-user secrets are plain hex. */
export function looksLikeJwt(token: string): boolean {
  return token.split(".").length === 3;
}

export interface OAuthDeps {
  provider: AuthProvider;
  directory: UserDirectory;
}

/**
 * The wallet user behind an OAuth access token, or null.
 * Throws AuthUnavailableError when Supabase cannot be asked (the route answers 503).
 */
export async function userIdFromOAuthToken(
  token: string,
  deps: OAuthDeps = { provider: supabaseAuthProvider(), directory: dbUserDirectory() },
): Promise<string | null> {
  if (!looksLikeJwt(token)) return null;
  const account = await deps.provider.verifyAccessToken(token);
  // Only tokens issued to an outside app: the wallet's own session token is not an agent key.
  if (!account?.oauthClientId || !account.emailConfirmed) return null;
  const user = await deps.directory.findByAuthUserId(account.authUserId);
  return user?.userId ?? null;
}

// Authorization ids from Supabase are UUIDs. Anything else is not passed on.
const AUTHORIZATION_ID = /^[A-Za-z0-9-]{1,64}$/;

export function isAuthorizationId(value: unknown): value is string {
  return typeof value === "string" && AUTHORIZATION_ID.test(value);
}

/** The consent page for one authorization request. */
export function consentPath(authorizationId: string): string {
  return `/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`;
}

/**
 * Where sign-in may send the browser afterwards: only back to the consent page, so `next`
 * can never become an open redirect. Anything else gives null (the caller uses "/").
 */
export function safeConsentReturn(next: unknown): string | null {
  if (typeof next !== "string") return null;
  const prefix = "/oauth/consent?authorization_id=";
  if (!next.startsWith(prefix)) return null;
  const id = next.slice(prefix.length);
  return isAuthorizationId(id) ? consentPath(id) : null;
}
