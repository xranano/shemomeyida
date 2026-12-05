import type { PurchaseRequest, PurchaseResult } from "@/lib/contracts";
import { db } from "@/lib/db";
import { getProduct } from "@/lib/shop/catalog";
import { shopName } from "@/lib/shop/shops";
import { actionUrl, linksConfigured } from "./links";
import { sendEmail, type SendResult } from "./send";
import { approvalNeeded, purchaseDenied, purchaseMade, type EmailMessage } from "./templates";

// Nino (N5): the one call that turns a gateway decision into an email.
//
//   const result = await decide(request);          // or Ilo's processPurchase()
//   await notifyPurchase(request, result);
//
// approved       -> "purchase made"
// denied         -> "purchase denied", with the reason in Georgian
// needs_approval -> "approval needed", with signed approve / reject links
//
// Call it exactly once per decision. Never throws; a failed email does not
// fail the purchase. Order confirmation has no email: users confirm in the wallet.

function usingDatabase(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/** The user's email: users.email, or DEMO_USER_EMAIL without a database. */
async function emailFor(userId: string): Promise<string | null> {
  if (!usingDatabase()) return process.env.DEMO_USER_EMAIL || null;
  const { data, error } = await db().from("users").select("email").eq("id", userId).maybeSingle();
  if (error) throw new Error(`users: ${error.message}`);
  return (data?.email as string | undefined) ?? null;
}

async function orderDescription(orderId: string | null): Promise<string | null> {
  if (!orderId || !usingDatabase()) return null;
  const { data } = await db().from("standing_orders").select("description").eq("id", orderId).maybeSingle();
  return (data?.description as string | undefined) ?? null;
}

export type NotifyResult = SendResult | { ok: false; error: "no_email_address" | "nothing_to_send" };

export async function notifyPurchase(req: PurchaseRequest, result: PurchaseResult): Promise<NotifyResult> {
  try {
    const to = await emailFor(req.user_id);
    if (!to) return { ok: false, error: "no_email_address" };

    const product = await getProduct(req.product_id);
    const productName = product?.name ?? req.product_id;
    const shop = shopName(req.shop_id);
    const catalogTotal = product ? product.price + product.delivery_fee : null;

    let message: EmailMessage;
    if (result.decision === "approved") {
      message = purchaseMade({
        product_name: productName,
        shop_name: shop,
        total: result.charged_total ?? catalogTotal ?? req.claimed_total,
        order_description: await orderDescription(req.standing_order_id),
        at: new Date().toISOString(),
      });
    } else if (result.decision === "denied") {
      message = purchaseDenied({
        product_name: productName,
        shop_name: shop,
        total: catalogTotal,
        reason: result.reason ?? "wrong_product",
        message_ka: result.message_ka,
      });
    } else {
      // needs_approval: the links act on the purchase; without a secret, send the user to the wallet.
      const wallet = process.env.APP_URL ?? "http://localhost:3000";
      const canLink = linksConfigured() && result.purchase_id;
      message = approvalNeeded({
        product_name: productName,
        shop_name: shop,
        total: catalogTotal ?? req.claimed_total,
        reason: result.reason ?? "over_limit",
        message_ka: result.message_ka,
        approve_url: canLink ? actionUrl("approve_purchase", result.purchase_id!) : wallet,
        reject_url: canLink ? actionUrl("reject_purchase", result.purchase_id!) : wallet,
      });
    }
    return await sendEmail(to, message);
  } catch (error) {
    const text = error instanceof Error ? error.message : "notify failed";
    console.error(`notifyPurchase: ${text}`);
    return { ok: false, error: text } as NotifyResult;
  }
}
