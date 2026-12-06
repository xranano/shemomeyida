import type { PurchaseRequest } from "@/lib/contracts";
import { db } from "@/lib/db";
import { renderActionPage, runAction, showAction, type ActionDeps, type ActionPage } from "@/lib/email/action";
import { notifyPurchase } from "@/lib/email/notify";
import { resolveApproval } from "@/lib/gateway/approval";
import { getShopItem } from "@/lib/shop/catalog";
import { shopName } from "@/lib/shop/shops";
import { cancelOrder, confirmOrderById } from "@/lib/wallet/orders";

// Nino (N6): the links in emails: approve / reject a purchase, confirm / cancel a standing order.
// GET shows the purchase and a button; POST (the button) acts once. See lib/email/action.ts.

export const dynamic = "force-dynamic";

const UNIQUE_VIOLATION = "23505";

function deps(): ActionDeps {
  return {
    async findApproval(purchaseId) {
      const { data, error } = await db()
        .from("approvals")
        .select("user_id, request, status")
        .eq("purchase_id", purchaseId)
        .maybeSingle();
      if (error) throw new Error(`approvals: ${error.message}`);
      if (!data) return null;
      const request = data.request as PurchaseRequest;
      const item = await getShopItem(request.product_id);
      return {
        user_id: data.user_id as string,
        request,
        status: data.status,
        product_name: item?.name ?? request.product_id,
        shop_name: shopName(request.shop_id),
        total: item ? item.price + item.delivery_fee : request.claimed_total,
      };
    },
    async findOrder(orderId) {
      const { data, error } = await db()
        .from("standing_orders")
        .select("user_id, status, description, model, max_total, deadline")
        .eq("id", orderId)
        .maybeSingle();
      if (error) throw new Error(`standing_orders: ${error.message}`);
      return data;
    },
    async useJti(jti) {
      const { error } = await db().from("used_action_links").insert({ jti });
      if (error?.code === UNIQUE_VIOLATION) return false;
      if (error) throw new Error(`used_action_links: ${error.message}`);
      return true;
    },
    async releaseJti(jti) {
      await db().from("used_action_links").delete().eq("jti", jti);
    },
    resolve: (purchaseId, answer) => resolveApproval(purchaseId, answer),
    confirmOrder: (orderId) => confirmOrderById(orderId),
    cancelOrder: (userId, orderId) => cancelOrder(userId, orderId),
    notify: notifyPurchase,
  };
}

function respond(page: ActionPage): Response {
  const wallet = `${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "")}/`;
  const { status, html } = renderActionPage(page, wallet);
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer", // the token is in the URL
      "x-robots-tag": "noindex",
    },
  });
}

async function handle(run: () => Promise<ActionPage>): Promise<Response> {
  try {
    return respond(await run());
  } catch (error) {
    console.error(`email action: ${error instanceof Error ? error.message : error}`);
    return respond({ kind: "error" });
  }
}

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  return handle(() => showAction(token, deps()));
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const token = form?.get("token");
  return handle(() => runAction(typeof token === "string" ? token : null, deps()));
}
