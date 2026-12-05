import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

// Anano (A2, A3): the five MCP tools the chat agent calls.
// The agent never holds card data and cannot activate an order or create a mandate.
export const TOOL_NAMES = [
  "search_products",
  "buy_now",
  "create_standing_order",
  "list_standing_orders",
  "cancel_standing_order",
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

/** The user id the route attached to this request (see app/api/mcp/route.ts). */
export function userIdFrom(extra: { authInfo?: { extra?: Record<string, unknown> } }): string {
  const userId = extra.authInfo?.extra?.userId;
  if (typeof userId !== "string") throw new Error("No authenticated user on this request");
  return userId;
}

export function registerTools(server: McpServer): void {
  // A1 test tool. Remove or keep as a health check once A2 lands.
  server.registerTool(
    "whoami",
    {
      title: "Who am I",
      description:
        "Test tool: returns the wallet user this connection belongs to and the server time. " +
        "სატესტო ხელსაწყო: აბრუნებს მომხმარებელს, ვისაც ეს კავშირი ეკუთვნის.",
      annotations: { readOnlyHint: true },
    },
    async (extra) => {
      const result = { user_id: userIdFrom(extra), server_time: new Date().toISOString() };
      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
        structuredContent: result,
      };
    },
  );
}
