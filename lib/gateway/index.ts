import type { PurchaseRequest, PurchaseResult } from "@/lib/contracts";
import type { GatewayReaders } from "./readers";
import { databaseReaders } from "./readers.db";
import { REASON_MESSAGES } from "./messages";
import { catalogTotal, type Check, type PurchaseFacts, type Refusal } from "./checks/types";
import { mandateIsActive, shopIsAllowed } from "./checks/mandate";
import { productIsInGel, productIsInStock, productIsListed } from "./checks/product";
import { listingIsClean } from "./checks/firewall";
import {
  isForStandingOrder,
  productMatchesStandingOrder,
  standingOrderHasTimeAndSlots,
  standingOrderIsActive,
} from "./checks/standingOrder";
import { fitsMandateBudget, fitsStandingOrderLimit } from "./checks/budget";

/** The checks, in order. The first one that refuses decides. Add a check by adding it here. */
const CHECKS: readonly Check[] = [
  mandateIsActive,
  shopIsAllowed,
  productIsListed,
  productIsInGel,
  productIsInStock,
  listingIsClean,
  standingOrderIsActive,
  standingOrderHasTimeAndSlots,
  productMatchesStandingOrder,
  fitsMandateBudget, // the hard limit goes first: never ask the user to approve what the mandate forbids
  fitsStandingOrderLimit,
];

/**
 * decide(request) -> decision. The model proposes, code decides: every purchase passes through here.
 * Prices come from the catalog; `claimed_total` is never trusted.
 */
export async function decide(
  request: PurchaseRequest,
  readers: GatewayReaders = databaseReaders(),
): Promise<PurchaseResult> {
  return (await assess(request, readers)).result;
}

/** The decision plus the facts it was based on, for the purchase flow (I2) to record. */
export interface Assessment {
  result: PurchaseResult;
  mandateId: string | null;
  productName: string | null;
}

export interface AssessOptions {
  /**
   * The user has approved this purchase (I4). Every check runs again on today's data except the
   * standing order's own max_total, which is the limit the user just chose to go over.
   */
  approvedByUser?: boolean;
}

export async function assess(
  request: PurchaseRequest,
  readers: GatewayReaders = databaseReaders(),
  options: AssessOptions = {},
): Promise<Assessment> {
  const facts = await loadFacts(request, readers);
  const checks = options.approvedByUser ? CHECKS.filter((check) => check !== fitsStandingOrderLimit) : CHECKS;
  const refusal = firstRefusal(facts, checks);
  return {
    result: refusal ? refused(refusal) : approved(facts),
    mandateId: facts.mandate?.id ?? null,
    productName: facts.product?.name ?? null,
  };
}

async function loadFacts(request: PurchaseRequest, readers: GatewayReaders): Promise<PurchaseFacts> {
  const orderId = isForStandingOrder(request) ? request.standing_order_id : null;
  const [mandate, product, standingOrder] = await Promise.all([
    readers.activeMandate(request.user_id),
    readers.product(request.product_id),
    orderId ? readers.standingOrder(orderId) : null,
  ]);
  const spentThisMonth = mandate ? await readers.spentThisMonth(mandate.id) : 0;
  return { request, mandate, product, standingOrder, spentThisMonth, now: new Date() };
}

function firstRefusal(facts: PurchaseFacts, checks: readonly Check[]): Refusal | null {
  for (const check of checks) {
    const refusal = check(facts);
    if (refusal) return refusal;
  }
  return null;
}

function refused({ decision, reason }: Refusal): PurchaseResult {
  const message = REASON_MESSAGES[reason];
  return {
    decision,
    reason,
    message_ka: message.ka,
    message_en: message.en,
    purchase_id: crypto.randomUUID(),
    charged_total: null,
  };
}

function approved(facts: PurchaseFacts): PurchaseResult {
  return {
    decision: "approved",
    reason: null,
    message_ka: null,
    message_en: null,
    purchase_id: crypto.randomUUID(),
    charged_total: facts.product ? catalogTotal(facts.product) : null,
  };
}
