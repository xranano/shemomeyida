import { catalogTotal, deny, type Check } from "./types";

/** Hard limit: the catalog total fits what is left of the mandate's monthly budget. */
export const fitsMandateBudget: Check = ({ mandate, product, spentThisMonth }) => {
  if (!mandate || !product) return null;
  const leftThisMonth = mandate.monthly_limit - spentThisMonth;
  return catalogTotal(product) <= leftThisMonth ? null : deny("over_limit");
};

/** Soft limit: above the standing order's max_total, the user decides (I4), not the agent. */
export const fitsStandingOrderLimit: Check = ({ standingOrder, product }) => {
  if (!standingOrder || !product) return null;
  if (catalogTotal(product) <= standingOrder.max_total) return null;
  return { decision: "needs_approval", reason: "over_limit" };
};
