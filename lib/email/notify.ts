import type { PurchaseRequest, PurchaseResult, Tetri } from "@/lib/contracts";
import { db } from "@/lib/db";
import { APPROVAL_TTL_MS } from "@/lib/gateway/approval";
import { getShopItem } from "@/lib/shop/catalog";
import { shopName } from "@/lib/shop/shops";
import { actionUrl, linksConfigured } from "./links";
import { sendEmail, type SendResult } from "./send";
import type { StandingOrder } from "@/lib/contracts";
import { approvalNeeded, orderConfirmation, purchaseDenied, purchaseMade, type EmailMessage } from "./templates";

// Nino (N5): the one call that turns a gateway decision into an email.
//
//   const result = await decide(request);          // or Ilo's processPurchase()
//   await notifyPurchase(request, result);
//
// approved       -> "purchase made" (price split, card, what is left in the mandate)
// denied         -> "purchase denied", with the reason in Georgian
// needs_approval -> "approval needed", with signed approve / reject links
//
// Call it exactly once per decision. Never throws; a failed email does not
// fail the purchase.
//
// notifyOrderCreated(order) is the other email: "confirm your new standing order",
// with signed confirm / cancel links (N6). Call it after the agent creates an order.
// Extra details (card, mandate, order) are best effort: if one is missing the
// row is left out, the email is still sent.

function usingDatabase(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

/** The user's email: users.email, or DEMO_USER_EMAIL without a database. */
async function emailFor(userId: string): Promise<string | null> {
  if (!usingDatabase()) return process.env.DEMO_USER_EMAIL || null;
  const { data, error } = await db().from("users").select("email").eq("id", userId).maybeSingle();
  if (error) throw new Error(`users: ${error.message}`);
  return (data?.email as string | undefined) ?? null;
}

interface OrderInfo {
  description: string;
  max_total: Tetri;
  done: boolean;
}

async function orderInfo(orderId: string | null): Promise<OrderInfo | null> {
  if (!orderId || !usingDatabase()) return null;
  const { data } = await db()
    .from("standing_orders")
    .select("description, max_total, max_purchases, purchases_made, status")
    .eq("id", orderId)
    .maybeSingle();
  if (!data) return null;
  return {
    description: data.description as string,
    max_total: data.max_total as Tetri,
    done: data.status === "done" || (data.purchases_made as number) >= (data.max_purchases as number),
  };
}

interface WalletInfo {
  card_masked: string | null;
  mandate: { remaining: Tetri; limit: Tetri } | null;
}

/** The user's active mandate (limit minus this month's spend) and its card. */
async function walletInfo(userId: string): Promise<WalletInfo> {
  const none: WalletInfo = { card_masked: null, mandate: null };
  if (!usingDatabase()) return none;
  try {
    const { data: mandate } = await db()
      .from("mandates")
      .select("id, card_id, monthly_limit")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("signed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const cardQuery = db().from("cards").select("masked_card").eq("user_id", userId).eq("status", "active");
    const { data: card } = await (mandate?.card_id ? cardQuery.eq("id", mandate.card_id) : cardQuery).limit(1).maybeSingle();
    let info: WalletInfo["mandate"] = null;
    if (mandate) {
      const { data: spent } = await db().rpc("mandate_spent_this_month", { p_mandate_id: mandate.id });
      const limit = mandate.monthly_limit as Tetri;
      info = { limit, remaining: Math.max(0, limit - Number(spent ?? 0)) };
    }
    return { card_masked: (card?.masked_card as string | undefined) ?? null, mandate: info };
  } catch {
    return none;
  }
}

/** Approve / reject links last as long as the gateway waits for an answer (APPROVAL_TTL_MS, 24 h). */
const APPROVAL_TTL = APPROVAL_TTL_MS / 1000;

export type NotifyResult = SendResult | { ok: false; error: "no_email_address" | "nothing_to_send" };

export async function notifyPurchase(req: PurchaseRequest, result: PurchaseResult): Promise<NotifyResult> {
  try {
    const to = await emailFor(req.user_id);
    if (!to) return { ok: false, error: "no_email_address" };

    const item = await getShopItem(req.product_id);
    const productName = item?.name ?? req.product_id;
    const shop = shopName(req.shop_id);
    const catalogTotal = item ? item.price + item.delivery_fee : null;
    const order = await orderInfo(req.standing_order_id);

    let message: EmailMessage;
    if (result.decision === "approved") {
      const total = result.charged_total ?? catalogTotal ?? req.claimed_total;
      const delivery = item?.delivery_fee ?? 0;
      const wallet = await walletInfo(req.user_id);
      message = purchaseMade({
        product_name: productName,
        shop_name: shop,
        price: total - delivery,
        delivery_fee: delivery,
        total,
        at: new Date().toISOString(),
        activity_url: `${appUrl()}/`,
        order: order && { description: order.description, done: order.done },
        previous_price: item?.regular_price ?? null,
        card_masked: wallet.card_masked,
        mandate: wallet.mandate,
      });
    } else if (result.decision === "denied") {
      const reason = result.reason ?? "wrong_product";
      message = purchaseDenied({
        product_name: productName,
        shop_name: shop,
        reason,
        message_ka: result.message_ka,
        flagged_text: reason === "flagged_content" ? (item?.description ?? null) : null,
        from_standing_order: req.source === "standing_order",
        details_url: `${appUrl()}/`,
      });
    } else {
      // needs_approval: the links act on the purchase; without a secret, send the user to the wallet.
      const canLink = linksConfigured() && result.purchase_id;
      const wallet = await walletInfo(req.user_id);
      message = approvalNeeded({
        product_name: productName,
        shop_name: shop,
        total: catalogTotal ?? req.claimed_total,
        reason: result.reason ?? "over_limit",
        message_ka: result.message_ka,
        order_limit: order?.max_total ?? null,
        mandate_remaining: wallet.mandate?.remaining ?? null,
        approve_url: canLink ? actionUrl("approve_purchase", result.purchase_id!, APPROVAL_TTL) : `${appUrl()}/`,
        reject_url: canLink ? actionUrl("reject_purchase", result.purchase_id!, APPROVAL_TTL) : `${appUrl()}/`,
      });
    }
    return await sendEmail(to, message);
  } catch (error) {
    const text = error instanceof Error ? error.message : "notify failed";
    console.error(`notifyPurchase: ${text}`);
    return { ok: false, error: text } as NotifyResult;
  }
}

/**
 * "Confirm your new standing order": call once after the agent creates an order in
 * pending_confirmation. The links confirm or cancel it (N6). Never throws.
 */
export async function notifyOrderCreated(order: StandingOrder): Promise<NotifyResult> {
  try {
    if (!linksConfigured()) return { ok: false, error: "nothing_to_send" };
    const to = await emailFor(order.user_id);
    if (!to) return { ok: false, error: "no_email_address" };
    let shops: string[] = [];
    if (usingDatabase()) {
      const { data } = await db().from("mandates").select("allowed_shops").eq("id", order.mandate_id).maybeSingle();
      shops = ((data?.allowed_shops as string[] | undefined) ?? []).map(shopName);
    }
    return await sendEmail(
      to,
      orderConfirmation({
        description: order.description,
        model: order.model,
        max_total: order.max_total,
        shop_names: shops,
        deadline: order.deadline,
        confirm_url: actionUrl("confirm_order", order.id),
        not_me_url: actionUrl("cancel_order", order.id),
      }),
    );
  } catch (error) {
    const text = error instanceof Error ? error.message : "notify failed";
    console.error(`notifyOrderCreated: ${text}`);
    return { ok: false, error: text } as NotifyResult;
  }
}
