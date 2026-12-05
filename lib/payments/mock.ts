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
    async startCardSave(userId) {
      const appUrl = process.env.APP_URL ?? "http://localhost:3000";
      return { redirectUrl: `${appUrl}/api/payments/callback?mock=1&user=${encodeURIComponent(userId)}` };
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
