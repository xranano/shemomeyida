import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { resolveUser } from "@/lib/mcp/auth";
import { createMcpServer } from "@/lib/mcp/server";

// Anano (A1): MCP over Streamable HTTP. Stateless: one server and transport per request.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(request: Request): Promise<Response> {
  const userId = resolveUser(request);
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

export { handle as GET, handle as POST, handle as DELETE };
