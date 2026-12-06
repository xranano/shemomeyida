import type { ChargeInput, ChargeResult } from "@/lib/payments/charge";
import { assess } from "./index";
import type { PurchaseDeps, StoredPurchase } from "./purchase";
import type { StoredApproval } from "./approval";
import type { AuditPayload } from "./audit";
import type { RateLimiter } from "./rateLimit";
import { world } from "./testWorld";

// In-memory purchase collaborators for gateway tests. Not imported by production code.

/** In-memory stand-ins for the database, the card charge and the shop. */
export function fakes(
  options: {
    worldData?: Parameters<typeof world>[0];
    chargeFails?: boolean;
    shopFails?: boolean;
    slotsLeft?: number;
    rateLimiter?: RateLimiter;
  } = {},
) {
  const purchases = new Map<string, StoredPurchase>();
  const charges: ChargeInput[] = [];
  const shopOrders: string[] = [];
  const audit: string[] = [];
  const auditPayloads: AuditPayload[] = [];
  let assessCalls = 0;
  const approvals = new Map<string, StoredApproval>();
  let slotsLeft = options.slotsLeft ?? 1;
  const readers = world(options.worldData);

  const deps: PurchaseDeps = {
    assess: (request, options) => {
      assessCalls += 1;
      return assess(request, readers, options);
    },
    purchases: {
      async find(id) {
        return purchases.get(id) ?? null;
      },
      async insert(row) {
        if (purchases.has(row.id)) return "exists";
        purchases.set(row.id, { ...row });
        return "inserted";
      },
      async update(id, fromStatus, changes) {
        const row = purchases.get(id);
        if (!row || row.status !== fromStatus) return false;
        Object.assign(row, changes);
        return true;
      },
      async setShopOrder(id, shopOrderId) {
        purchases.get(id)!.shop_order_id = shopOrderId;
      },
    },
    orderSlots: {
      async claim() {
        if (slotsLeft <= 0) return false;
        slotsLeft -= 1;
        return true;
      },
      async release() {
        slotsLeft += 1;
      },
    },
    async charge(input): Promise<ChargeResult> {
      const row = purchases.get(input.purchaseId)!;
      if (row.status !== "approved") return { ok: row.status === "charged" };
      charges.push(input);
      if (options.chargeFails) {
        row.status = "failed";
        return { ok: false, reason: "payment_failed", message_ka: "ბარათმა უარი თქვა.", error: "card_declined" };
      }
      row.status = "charged";
      row.charged_total = input.amount;
      return { ok: true, providerPaymentId: "pay-1" };
    },
    shop: {
      async place(productId, purchaseId) {
        if (options.shopFails) return { ok: false, error: "out_of_stock" };
        shopOrders.push(`${productId}:${purchaseId}`);
        return { ok: true, orderId: `shop-order-${shopOrders.length}` };
      },
    },
    approvals: {
      async create(approval) {
        approvals.set(approval.purchase_id, { ...approval, status: "pending", created_at: new Date().toISOString() });
      },
      async find(purchaseId) {
        return approvals.get(purchaseId) ?? null;
      },
      async close(purchaseId, status) {
        const approval = approvals.get(purchaseId);
        if (!approval || approval.status !== "pending") return false;
        approval.status = status;
        return true;
      },
    },
    async audit(event, payload) {
      audit.push(event);
      auditPayloads.push(payload);
      return true;
    },
    // Lets every request through unless a test brings its own limiter.
    rateLimiter: options.rateLimiter ?? { allow: () => true },
  };
  return { deps, purchases, charges, shopOrders, audit, approvals, auditPayloads, assessCalls: () => assessCalls };
}
