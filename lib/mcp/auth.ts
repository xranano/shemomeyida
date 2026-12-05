import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Find the caller's per-user secret (decision 15) and map it to a user id.
 *
 * The secret comes only from a header: `Authorization: Bearer <secret>` or
 * `x-mcp-secret: <secret>`. Never from the URL: URLs end up in server, proxy and
 * Vercel logs (issue #9). Never log the secret or its hash.
 *
 * Until the database exists (U1), secrets live in MCP_USER_KEYS:
 *   MCP_USER_KEYS="secret-one:user-demo,secret-two:user-other"
 * After U1 is seeded, replace lookupUser() with:
 *   select id from users where mcp_secret_hash = <lowercase sha256 hex of the secret>
 */
export function resolveUser(request: Request): string | null {
  const secret = readSecret(request);
  if (!secret) return null;
  return lookupUser(secret);
}

function readSecret(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) {
    const token = header.slice(7).trim();
    if (token) return token;
  }
  return request.headers.get("x-mcp-secret")?.trim() || null;
}

function lookupUser(secret: string): string | null {
  const pairs = (process.env.MCP_USER_KEYS ?? "")
    .split(",")
    .map((pair) => pair.trim())
    .filter(Boolean);

  const given = digest(secret);
  for (const pair of pairs) {
    const sep = pair.lastIndexOf(":");
    if (sep <= 0) continue;
    const known = pair.slice(0, sep);
    const userId = pair.slice(sep + 1);
    // Compare fixed-length digests so the check takes the same time for any input.
    if (userId && timingSafeEqual(given, digest(known))) return userId;
  }
  return null;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}
