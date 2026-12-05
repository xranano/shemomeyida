import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "./tools";

// Expanded in A4: always search before buying, never invent prices, explain denials.
const INSTRUCTIONS = [
  "You are connected to the Shemomeyida wallet. You can search shops, buy inside the user's mandate, and draft standing orders.",
  "Use search_products to find items and their real prices, then buy_now to ask the wallet to buy. The wallet decides; explain any denial to the user.",
  "შენ დაკავშირებული ხარ შემომეყიდა საფულესთან.",
].join("\n");

/** A fresh server per request: the route is stateless so it runs on serverless hosts. */
export function createMcpServer(): McpServer {
  const server = new McpServer(
    { name: "shemomeyida-wallet", version: "0.1.0" },
    { instructions: INSTRUCTIONS },
  );
  registerTools(server);
  return server;
}
