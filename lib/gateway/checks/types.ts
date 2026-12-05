import type { Decision, Mandate, PurchaseRequest, ReasonCode, Tetri } from "@/lib/contracts";
import type { CatalogProduct, StandingOrderState } from "../readers";

/** Everything a check may look at, loaded once before the checks run. */
export interface PurchaseFacts {
  request: PurchaseRequest;
  mandate: Mandate | null;
  product: CatalogProduct | null;
  standingOrder: StandingOrderState | null;
  spentThisMonth: Tetri;
  now: Date;
}

/** A check that did not pass: what to decide and why. */
export interface Refusal {
  decision: Exclude<Decision, "approved">;
  reason: ReasonCode;
}

/** A check returns null when the purchase passes it. Checks are pure: no I/O. */
export type Check = (facts: PurchaseFacts) => Refusal | null;

export function deny(reason: ReasonCode): Refusal {
  return { decision: "denied", reason };
}

/** What the user would pay: the catalog price plus delivery. Never the agent's claimed total. */
export function catalogTotal(product: CatalogProduct): Tetri {
  return product.price + product.delivery_fee;
}

/** True only for a valid date after `now`. An unreadable date counts as past, so checks fail closed. */
export function isInFuture(isoDate: string, now: Date): boolean {
  const time = new Date(isoDate).getTime();
  return Number.isFinite(time) && time > now.getTime();
}
