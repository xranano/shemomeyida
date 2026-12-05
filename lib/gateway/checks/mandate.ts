import { deny, isInFuture, type Check } from "./types";

/** The user has an active mandate that has not expired. */
export const mandateIsActive: Check = ({ mandate, now }) => {
  if (!mandate || mandate.status !== "active") return deny("mandate_inactive");
  if (!isInFuture(mandate.expires_at, now)) return deny("mandate_inactive");
  return null;
};

/** The shop the agent wants to buy from is one the user allowed. */
export const shopIsAllowed: Check = ({ mandate, request }) =>
  mandate?.allowed_shops.includes(request.shop_id) ? null : deny("shop_not_allowed");
