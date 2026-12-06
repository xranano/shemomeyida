import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { UrlElicitationRequiredError } from "@modelcontextprotocol/sdk/types.js";
import { appBaseUrl } from "@/lib/shops/registry";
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

/** The phone confirm screen for this order. Confirming still needs the signed-in human there. */
export function confirmUrl(orderId: string): string {
  return `${appBaseUrl()}/orders/${encodeURIComponent(orderId)}`;
}

/**
 * request_order_confirmation shows a button through MCP URL elicitation. Off for now: claude.ai may
 * show the elicitation error as a failed tool call, and the plain `confirm_url` link works everywhere.
 */
const URL_ELICITATION = false;

const DB_DOWN_KA = "საფულე ახლა მიუწვდომელია, სცადე ცოტა ხანში.";
const DB_DOWN_EN = "The wallet is unavailable right now, try again in a moment.";

/** wait_for_order_confirmation: poll every few seconds, give up well inside the route's maxDuration. */
const WAIT_TIMEOUT_MS = 75_000;
const WAIT_POLL_MS = 3_000;

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
  });
}

export function registerOrderTools(server: McpServer): void {
  server.registerTool(
    "create_standing_order",
    {
      title: "Create standing order",
      description:
        "Use this whenever the user asks to buy something later or when the price drops (\"buy X when it is " +
        "under Y lari\", \"by 31 December\"): the wallet itself watches prices and buys automatically. Never use " +
        "reminders, scheduled tasks or your own price checks instead, and do not ask what to do when the price " +
        "drops: buying is the point. " +
        "Set up a standing order for the connected user: the wallet buys `model` later, when a shop offers it " +
        "new with price + delivery at or below `max_total`, before `deadline`. Call search_products first and " +
        "copy `model` exactly as it appears there: the watcher matches on it, so a different spelling never fires. " +
        "Money is in tetri (integer, 45000 = 450.00 GEL). The order is saved as `pending_confirmation`: the user " +
        "must confirm it in the wallet (orders page) before it becomes active. You cannot confirm it. " +
        "After a successful create, reply in at most three short lines: what will be bought and the limit, the " +
        "deadline, and `confirm_url` as a markdown link (\"[დაადასტურე საფულეში](confirm_url)\"). Then call " +
        "wait_for_order_confirmation to learn when it is active. Do not list the user's other orders unless " +
        "they ask. " +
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
          // Give this to the user as a link: the phone confirm screen for this order.
          confirm_url: confirmUrl(order.id),
          message_ka:
            `მუდმივი შეკვეთა შეიქმნა: ${order.model}, მაქსიმუმ ${formatGel(order.max_total)}. ` +
            "ის აქტიური გახდება მხოლოდ მას შემდეგ, რაც დაადასტურებ: ბმულით (confirm_url) ან ელფოსტაში მოსული ბმულით.",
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

  if (URL_ELICITATION) server.registerTool(
    "request_order_confirmation",
    {
      title: "Ask the user to confirm a standing order",
      description:
        "Show the user a button that opens the wallet on a pending standing order, where they confirm it " +
        "themselves. Call it right after create_standing_order succeeds, with its `order_id`. It changes nothing: " +
        "the order stays pending until the user clicks confirm in the wallet. If the app cannot show the button, " +
        "give the user `confirm_url` as a link instead. " +
        "მომხმარებელს აჩვენე ღილაკი, რომელიც საფულეში ბრძანების დასადასტურებლად გახსნის.",
      inputSchema: {
        order_id: z.string().trim().min(1).max(100).describe("`order_id` from create_standing_order"),
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ order_id }, extra) => {
      const userId = userIdFrom(extra);
      let order: StandingOrder | undefined;
      try {
        order = (await listOrders(userId)).find((o) => o.id === order_id);
      } catch (err) {
        logFailure("request_order_confirmation", err);
        return failure(DB_DOWN_KA, DB_DOWN_EN);
      }
      if (!order) {
        // Also the answer for another user's order: never reveal that it exists.
        return refusal("not_found", "ასეთი ბრძანება ვერ ვიპოვე.", "No such order was found.", { order_id });
      }
      if (order.status !== "pending_confirmation") {
        return refusal(
          "not_pending",
          `ეს ბრძანება დადასტურებას აღარ ელოდება (სტატუსი: „${order.status}“).`,
          `This order is not waiting for confirmation (status: "${order.status}").`,
          { order: toView(order) },
        );
      }
      // MCP URL elicitation (spec 2025-11-25): the app shows the user a button to open this URL; the model
      // never sees or follows it. Sent as an error so it works on our stateless transport: no reply is awaited.
      throw new UrlElicitationRequiredError([
        {
          mode: "url",
          elicitationId: `confirm-${order.id}`,
          url: confirmUrl(order.id),
          message:
            `დაადასტურე ბრძანება საფულეში: ${order.model}, მაქსიმუმ ${formatGel(order.max_total)}. ` +
            `Confirm the standing order in your wallet: ${order.model}, at most ${formatGel(order.max_total)}.`,
        },
      ]);
    },
  );

  server.registerTool(
    "wait_for_order_confirmation",
    {
      title: "Wait for the user to confirm a standing order",
      description:
        "Wait up to about 75 seconds for the user to confirm a pending standing order in the wallet. " +
        "Call it right after you give the user the confirm link (request_order_confirmation / `confirm_url`), " +
        "with the same `order_id`. It returns as soon as the status changes: `confirmed: true` when the order is " +
        "active, tell the user it is active. On `timed_out: true` the order is still pending: tell the user you " +
        "are still waiting and they can confirm in the wallet any time; do not call it again in a loop unless " +
        "the user asks. It only reads the status, it never confirms anything. " +
        "დაელოდე, სანამ მომხმარებელი საფულეში ბრძანებას დაადასტურებს (მაქს. ~75 წამი).",
      inputSchema: {
        order_id: z.string().trim().min(1).max(100).describe("`order_id` from create_standing_order"),
      },
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ order_id }, extra) => {
      const userId = userIdFrom(extra);
      const deadline = Date.now() + WAIT_TIMEOUT_MS;
      let order: StandingOrder | undefined;
      for (;;) {
        try {
          order = (await listOrders(userId)).find((o) => o.id === order_id);
        } catch (err) {
          logFailure("wait_for_order_confirmation", err);
          return failure(DB_DOWN_KA, DB_DOWN_EN);
        }
        if (!order) {
          // Also the answer for another user's order: never reveal that it exists.
          return refusal("not_found", "ასეთი ბრძანება ვერ ვიპოვე.", "No such order was found.", { order_id });
        }
        if (order.status !== "pending_confirmation") break;
        if (Date.now() + WAIT_POLL_MS > deadline || extra.signal.aborted) {
          return ok({
            ok: true,
            confirmed: false,
            timed_out: true,
            order: toView(order),
            confirm_url: confirmUrl(order.id),
            message_ka: "ბრძანება ჯერ ისევ დადასტურებას ელოდება. დაადასტურე საფულეში, როცა მოგიხერხდება.",
            message_en: "The order is still waiting for confirmation. Confirm it in the wallet whenever you can.",
          });
        }
        await sleep(WAIT_POLL_MS, extra.signal);
      }
      if (order.status === "active") {
        return ok({
          ok: true,
          confirmed: true,
          order: toView(order),
          message_ka: `✅ მუდმივი შეკვეთა აქტიურია: ${order.model}, მაქსიმუმ ${formatGel(order.max_total)}.`,
          message_en: `✅ The standing order is active: ${order.model}, at most ${formatGel(order.max_total)}.`,
        });
      }
      // Cancelled (or otherwise moved on) instead of confirmed.
      return ok({
        ok: true,
        confirmed: false,
        timed_out: false,
        order: toView(order),
        message_ka: `ბრძანება არ გააქტიურდა (სტატუსი: „${order.status}“).`,
        message_en: `The order was not activated (status: "${order.status}").`,
      });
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
