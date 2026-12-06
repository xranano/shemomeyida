import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { AuthUnavailableError } from "@/lib/auth/ports";
import { AuthLookupError, resolveUser } from "@/lib/mcp/auth";
import { looksLikeJwt, userIdFromOAuthToken, wwwAuthenticate } from "@/lib/mcp/oauth";
import { createMcpServer } from "@/lib/mcp/server";

// Anano (A1): MCP over Streamable HTTP. Stateless: one server and transport per request.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// wait_for_order_confirmation holds a request open for up to ~75 s.
export const maxDuration = 120;

async function handle(request: Request): Promise<Response> {
  let userId: string | null;
  try {
    // 1. The per-user secret (decision 15), for Claude Code and other clients with headers.
    // 2. Otherwise a Supabase OAuth token, from a claude.ai / Desktop / mobile connector.
    userId = (await resolveUser(request)) ?? (await oauthUser(request));
  } catch (err) {
    if (!(err instanceof AuthLookupError || err instanceof AuthUnavailableError)) throw err;
    return Response.json(
      { jsonrpc: "2.0", error: { code: -32002, message: "Sign-in check unavailable, try again" }, id: null },
      { status: 503 },
    );
  }
  if (!userId) {
    return Response.json(
      {
        jsonrpc: "2.0",
        error: { code: -32001, message: "Missing or invalid key" },
        id: null,
      },
      // The header tells Claude where to start the OAuth sign-in (RFC 9728). Only on 401.
      { status: 401, headers: { "WWW-Authenticate": wwwAuthenticate() } },
    );
  }

  const server = createMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // stateless
    enableJsonResponse: true, // plain JSON replies, no long-lived stream
  });
  await server.connect(transport);

  try {
    return await transport.handleRequest(request, {
      authInfo: { token: "", clientId: userId, scopes: [], extra: { userId } },
    });
  } finally {
    // With JSON responses the reply is complete here, so release the server.
    void server.close();
  }
}

/** The Bearer token as a Supabase OAuth access token: the user who approved the connector. */
async function oauthUser(request: Request): Promise<string | null> {
  const header = request.headers.get("authorization");
  if (!header?.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  // Per-user secrets are hex, never a JWT: skip the Supabase call for them.
  return token && looksLikeJwt(token) ? userIdFromOAuthToken(token) : null;
}

/**
 * Stateless server: there is no long-lived stream to open (GET) and no session to
 * end (DELETE). The spec says to answer 405 so the client keeps using POST only.
 * Answering GET with an empty stream makes clients such as Claude think the
 * server dropped the connection ("Couldn't reach").
 */
function methodNotAllowed(): Response {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null },
    { status: 405, headers: { Allow: "POST" } },
  );
}

export { handle as POST, methodNotAllowed as GET, methodNotAllowed as DELETE };
