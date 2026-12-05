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
