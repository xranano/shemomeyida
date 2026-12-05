import { createHash, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";

/**
 * Find the caller's per-user secret (decision 15) and map it to a user id.
 *
 * The secret comes only from a header: `Authorization: Bearer <secret>` or
 * `x-mcp-secret: <secret>`. Never from the URL: URLs end up in server, proxy and
 * Vercel logs (issue #9). Never log the secret or its hash.
 *
 * Lookup:
 * - When Supabase is configured (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY), the user is
 *   found by `users.mcp_secret_hash` = lowercase hex SHA-256 of the secret (U1).
 * - Otherwise, for local work without database keys, MCP_USER_KEYS="secret:user-id,..." is used.
 *
 * Returns the user id, or null when the secret is missing or unknown.
 * Throws AuthLookupError when the database cannot be asked (the route answers 503).
 */
export async function resolveUser(request: Request): Promise<string | null> {
  const secret = readSecret(request);
  if (!secret) return null;
  return supabaseConfigured() ? lookupInDatabase(secret) : lookupInEnv(secret);
}

export class AuthLookupError extends Error {}

/** Lowercase hex SHA-256, the format stored in users.mcp_secret_hash. */
export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function readSecret(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) {
    const token = header.slice(7).trim();
    if (token) return token;
  }
  return request.headers.get("x-mcp-secret")?.trim() || null;
}

function supabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function lookupInDatabase(secret: string): Promise<string | null> {
  const { data, error } = await db()
    .from("users")
    .select("id")
    .eq("mcp_secret_hash", hashSecret(secret))
    .maybeSingle();
  if (error) {
    // Log the failure, never the secret or the hash.
    console.error("[mcp/auth] user lookup failed:", error.message);
    throw new AuthLookupError("user lookup failed");
  }
  return data?.id ?? null;
}

function lookupInEnv(secret: string): string | null {
  const pairs = (process.env.MCP_USER_KEYS ?? "")
    .split(",")
    .map((pair) => pair.trim())
    .filter(Boolean);

  const given = Buffer.from(hashSecret(secret), "hex");
  for (const pair of pairs) {
    const sep = pair.lastIndexOf(":");
    if (sep <= 0) continue;
    const known = Buffer.from(hashSecret(pair.slice(0, sep)), "hex");
    const userId = pair.slice(sep + 1);
    // Compare fixed-length digests so the check takes the same time for any input.
    if (userId && timingSafeEqual(given, known)) return userId;
  }
  return null;
}
