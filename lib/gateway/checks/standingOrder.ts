import type { PurchaseRequest } from "@/lib/contracts";
import { deny, isInFuture, type Check } from "./types";

/** A purchase made for a standing order (by the watcher), rather than straight from chat. */
export function isForStandingOrder(request: PurchaseRequest): boolean {
  return request.source === "standing_order" || request.standing_order_id !== null;
}

/** The standing order exists, is this user's, was signed under the active mandate, and is active. */
export const standingOrderIsActive: Check = ({ request, standingOrder, mandate }) => {
  if (!isForStandingOrder(request)) return null;
  if (!standingOrder) return deny("order_not_confirmed");
  if (standingOrder.user_id !== request.user_id) return deny("order_not_confirmed");
  if (standingOrder.mandate_id !== mandate?.id) return deny("order_not_confirmed");
  if (standingOrder.status !== "active") return deny("order_not_confirmed");
  return null;
};

/** The order's deadline has not passed and it still has purchases left. */
export const standingOrderHasTimeAndSlots: Check = ({ standingOrder, now }) => {
  if (!standingOrder) return null;
  if (!isInFuture(standingOrder.deadline, now)) return deny("order_expired");
  if (standingOrder.purchases_made >= standingOrder.max_purchases) return deny("order_expired");
  return null;
};

/** The product is exactly the model the user asked for, and new. No fuzzy matching: that is how traps slip in. */
export const productMatchesStandingOrder: Check = ({ standingOrder, product }) => {
  if (!standingOrder || !product) return null;
  if (sameModel(product.model, standingOrder.model) && product.condition === standingOrder.condition) {
    return null;
  }
  return deny("wrong_product");
};

function sameModel(a: string, b: string): boolean {
  return normalizeModel(a) === normalizeModel(b);
}

function normalizeModel(model: string): string {
  return model.trim().replace(/\s+/g, " ").toLowerCase();
}
