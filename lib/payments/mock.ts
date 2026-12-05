import type { PaymentAdapter } from "@/lib/contracts";
import type { ChargeErrorCode } from "./errors";

// The development provider (task S3). A card saved with outcome "decline" gets a token that every
// charge declines, so the failure path can be demoed without Flitt. No card number is ever involved.
// The same purchaseId never charges twice: a repeat returns the first result.

type ChargeResponse = Awaited<ReturnType<PaymentAdapter["charge"]>>;

export type MockCardOutcome = "approve" | "decline";

const DECLINE_PREFIX = "mock-token-decline-";
const DECLINED: ChargeErrorCode = "card_declined";

/** `ledger` records one result per purchaseId. Tests pass their own to count charges. */
export function createMockAdapter(ledger: Map<string, ChargeResponse> = new Map()): PaymentAdapter {
  return {
    // No user id in the URL: the callback saves the card for the signed-in caller, never for an id it is sent.
    async startCardSave() {
      const appUrl = process.env.APP_URL ?? "http://localhost:3000";
      return { redirectUrl: `${appUrl}/api/payments/callback?mock=1` };
    },
    async handleCallback(payload) {
      const { userId, outcome } = payload as { userId: string; outcome?: MockCardOutcome };
      return {
        userId,
        cardToken: outcome === "decline" ? `${DECLINE_PREFIX}${userId}` : `mock-token-${userId}`,
        maskedCard: "4444 **** **** 6666",
      };
    },
    async charge(cardToken, _amount, purchaseId) {
      const existing = ledger.get(purchaseId);
      if (existing) return existing;
      const result: ChargeResponse = cardToken.startsWith(DECLINE_PREFIX)
        ? { ok: false, error: DECLINED }
        : { ok: true, providerPaymentId: `mock-pay-${purchaseId}` };
      ledger.set(purchaseId, result);
      return result;
    },
  };
}

export const mockAdapter: PaymentAdapter = createMockAdapter();

/**
 * True when a browser says the request came from another site (`Sec-Fetch-Site`). The mock card page
 * is a GET that saves a card, so a link on another site must not trigger it for a signed-in user.
 * `same-origin` (our own redirect) and `none` (typed or bookmarked) pass; so does a missing header
 * (not a browser, so no cookie came along to abuse).
 */
export function isCrossSiteRequest(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  return site !== null && site !== "same-origin" && site !== "none";
}
