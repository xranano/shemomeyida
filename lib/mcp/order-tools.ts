import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { StandingOrder } from "@/lib/contracts";
import { notifyOrderCreated } from "@/lib/email/notify";
import { formatGel } from "@/lib/money";
import { WalletError } from "@/lib/wallet/errors";
import { getActiveMandate, getMandateBudget } from "@/lib/wallet/mandates";
import { cancelOrder, createOrder, listOrders } from "@/lib/wallet/orders";
import { userIdFrom } from "./tools";

// Anano (A3): standing-order tools. The data and the state machine live in lib/wallet (U3);
// these tools only add the agent-facing checks and messages.
// The model proposes, code decides: the agent never picks the mandate, cannot confirm or
// resume an order, and cannot create or widen a mandate.

type ToolResult = {
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(result: Record<string, unknown>): ToolResult {
  return { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result };
}

/** An expected "no": a normal answer the agent explains to the user. Not an error. */
function refusal(reason: string, messageKa: string, messageEn: string, details: Record<string, unknown> = {}) {
  return ok({ ok: false, reason, message_ka: messageKa, message_en: messageEn, ...details });
}

/** A real failure (database unreachable and the like). */
function failure(messageKa: string, messageEn: string): ToolResult {
  return { content: [{ type: "text", text: `${messageKa} / ${messageEn}` }], isError: true };
}

/** Log the failure without secrets or user data. */
function logFailure(tool: string, err: unknown): void {
  console.error(`[mcp] ${tool}:`, err instanceof Error ? err.message : "unknown error");
}

/** What the agent sees for one order: money in tetri plus a ready-made GEL string. */
function toView(order: StandingOrder) {
  return {
    order_id: order.id,
    description: order.description,
    model: order.model,
    condition: order.condition,
    max_total: order.max_total,
    max_total_gel: formatGel(order.max_total),
    deadline: order.deadline,
    max_purchases: order.max_purchases,
    status: order.status,
  };
}

const DB_DOWN_KA = "საფულე ახლა მიუწვდომელია, სცადე ცოტა ხანში.";
const DB_DOWN_EN = "The wallet is unavailable right now, try again in a moment.";

export function registerOrderTools(server: McpServer): void {
  server.registerTool(
    "create_standing_order",
    {
      title: "Create standing order",
      description:
        "Set up a standing order for the connected user: the wallet buys `model` later, when a shop offers it " +
        "new with price + delivery at or below `max_total`, before `deadline`. Call search_products first and " +
        "copy `model` exactly as it appears there: the watcher matches on it, so a different spelling never fires. " +
        "Money is in tetri (integer, 45000 = 450.00 GEL). The order is saved as `pending_confirmation`: the user " +
        "must confirm it in the wallet (orders page) before it becomes active. You cannot confirm it. " +
        "A refusal (`ok: false`) is a normal answer: explain `message_ka` to the user, do not retry with other values " +
        "unless the user asks. " +
        "მუდმივი შეკვეთის შექმნა: საფულე იყიდის პროდუქტს მოგვიანებით, როცა ფასი ზღვარს ქვემოთ ჩამოვა. " +
        "მომხმარებელმა უნდა დაადასტუროს საფულეში.",
      inputSchema: {
        description: z
          .string()
          .trim()
          .min(1)
          .max(500)
          .describe("The user's own words for this order, e.g. \"buy AirPods 4 when the total is under 450 lari\""),
        model: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .describe("Exact `model` from search_products, e.g. \"AirPods 4\""),
        max_total: z
          .number()
          .int()
          .positive()
          .describe("Highest acceptable price + delivery, in tetri (45000 = 450.00 GEL)"),
        deadline: z
          .string()
          .trim()
          .min(1)
          .max(40)
          .describe("ISO date or date-time in the future, e.g. \"2026-12-31\" or \"2026-12-31T00:00:00Z\""),
        max_purchases: z
          .number()
          .int()
          .min(1)
          .max(10)
          .optional()
          .describe("How many times the order may buy. Default 1."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ description, model, max_total, deadline, max_purchases }, extra) => {
      const userId = userIdFrom(extra); // from the secret, never from the agent
      try {
        const mandate = await getActiveMandate(userId);
        if (!mandate) {
          return refusal(
            "no_mandate",
            "აქტიური მანდატი არ გაქვს. ჯერ საფულეში მოაწერე ხელი მანდატს.",
            "There is no active mandate. Sign one in the wallet first.",
          );
        }

        const deadlineTime = Date.parse(deadline);
        if (Number.isNaN(deadlineTime)) {
          return refusal(
            "bad_deadline",
            "ვადა ვერ გავიგე. მიუთითე თარიღი ISO ფორმატში, მაგ. 2026-12-31.",
            "The deadline is not a valid date. Use ISO format, e.g. 2026-12-31.",
          );
        }
        if (deadlineTime <= Date.now()) {
          return refusal(
            "deadline_in_past",
            "ვადა უკვე გასულია. მიუთითე მომავალი თარიღი.",
            "The deadline is in the past. Choose a future date.",
          );
        }
        const expiresAt = mandate.expires_at;
        if (deadlineTime > Date.parse(expiresAt)) {
          return refusal(
            "deadline_after_mandate",
            `ვადა მანდატის ვადაზე გვიანაა (${expiresAt.slice(0, 10)}). მიუთითე უფრო ადრეული თარიღი.`,
            `The deadline is after the mandate expires (${expiresAt.slice(0, 10)}). Choose an earlier date.`,
            { mandate_expires_at: expiresAt },
          );
        }
        if (max_total > mandate.monthly_limit) {
          const limit = formatGel(mandate.monthly_limit);
          return refusal(
            "over_monthly_limit",
            `ზღვარი (${formatGel(max_total)}) აღემატება მანდატის თვიურ ლიმიტს (${limit}).`,
            `The maximum (${formatGel(max_total)}) is above the mandate's monthly limit (${limit}).`,
            { monthly_limit: mandate.monthly_limit, monthly_limit_gel: limit },
          );
        }

        const order = await createOrder(userId, {
          description,
          model,
          max_total,
          deadline: new Date(deadlineTime).toISOString(),
          max_purchases,
        });

        // Nino (N5/N6): "confirm your new order" email with signed confirm / cancel links. Never throws.
        await notifyOrderCreated(order);

        return ok({
          ok: true,
          order: toView(order),
          next_step: "user_confirms_in_wallet",
          message_ka:
            `მუდმივი შეკვეთა შეიქმნა: ${order.model}, მაქსიმუმ ${formatGel(order.max_total)}. ` +
            "ის აქტიური გახდება მხოლოდ მას შემდეგ, რაც დაადასტურებ: ელფოსტაში მოსული ბმულით ან საფულეში (შეკვეთების გვერდზე).",
          message_en:
            `Standing order created: ${order.model}, at most ${formatGel(order.max_total)}. ` +
            "It becomes active only after you confirm it: with the link in the email we just sent, or in the wallet (orders page). The agent cannot confirm it.",
        });
      } catch (err) {
        if (err instanceof WalletError && err.code === "no_mandate") {
          // The mandate was revoked or expired between the check and the insert.
          return refusal(
            "no_mandate",
            "აქტიური მანდატი არ გაქვს. ჯერ საფულეში მოაწერე ხელი მანდატს.",
            "There is no active mandate. Sign one in the wallet first.",
          );
        }
        logFailure("create_standing_order", err);
        return failure(DB_DOWN_KA, DB_DOWN_EN);
      }
    },
  );

  server.registerTool(
    "list_standing_orders",
    {
      title: "List standing orders",
      description:
        "The connected user's standing orders, newest first, with status " +
        "(pending_confirmation, active, paused, done, cancelled) and money in tetri plus GEL strings. " +
        "Also returns the active mandate's monthly limit, what was spent this month and what remains. " +
        "მომხმარებლის მუდმივი შეკვეთები და მანდატის დარჩენილი ბიუჯეტი.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (extra) => {
      const userId = userIdFrom(extra);
      try {
        const [orders, budget] = await Promise.all([listOrders(userId), getMandateBudget(userId)]);
        return ok({
          count: orders.length,
          orders: orders.map(toView),
          mandate: budget
            ? {
                monthly_limit: budget.monthly_limit,
                monthly_limit_gel: formatGel(budget.monthly_limit),
                spent_this_month: budget.spent_this_month,
                spent_this_month_gel: formatGel(budget.spent_this_month),
                remaining: budget.remaining,
                remaining_gel: formatGel(budget.remaining),
              }
            : null,
        });
      } catch (err) {
        logFailure("list_standing_orders", err);
        return failure(DB_DOWN_KA, DB_DOWN_EN);
      }
    },
  );

  server.registerTool(
    "cancel_standing_order",
    {
      title: "Cancel standing order",
      description:
        "Cancel one of the connected user's standing orders (from pending_confirmation, active or paused). " +
        "Take `order_id` from list_standing_orders or create_standing_order. Cancelling cannot be undone. " +
        "A refusal (`ok: false`) is a normal answer: explain `message_ka` to the user. " +
        "მუდმივი შეკვეთის გაუქმება.",
      inputSchema: {
        order_id: z.string().trim().min(1).max(100).describe("`order_id` of the order to cancel"),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ order_id }, extra) => {
      const userId = userIdFrom(extra);
      try {
        const order = await cancelOrder(userId, order_id);
        return ok({
          ok: true,
          order: toView(order),
          message_ka: `მუდმივი შეკვეთა გაუქმდა: ${order.model}.`,
          message_en: `Standing order cancelled: ${order.model}.`,
        });
      } catch (err) {
        if (err instanceof WalletError && err.code === "not_found") {
          // Also the answer for another user's order: never reveal that it exists.
          return refusal(
            "not_found",
            "ასეთი შეკვეთა ვერ ვიპოვე.",
            "No such order was found.",
            { order_id },
          );
        }
        if (err instanceof WalletError && err.code === "bad_transition") {
          const from = err.details.from ?? "unknown";
          return refusal(
            "bad_transition",
            `შეკვეთის გაუქმება შეუძლებელია, რადგან მისი სტატუსია „${from}“.`,
            `The order cannot be cancelled because its status is "${from}".`,
            { order_id, status: from },
          );
        }
        logFailure("cancel_standing_order", err);
        return failure(DB_DOWN_KA, DB_DOWN_EN);
      }
    },
  );
}
