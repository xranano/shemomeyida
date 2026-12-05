import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { AuthLookupError, resolveUser } from "@/lib/mcp/auth";
import { createMcpServer } from "@/lib/mcp/server";

// Anano (A1): MCP over Streamable HTTP. Stateless: one server and transport per request.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(request: Request): Promise<Response> {
  let userId: string | null;
  try {
    userId = await resolveUser(request);
  } catch (err) {
    if (!(err instanceof AuthLookupError)) throw err;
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
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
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
