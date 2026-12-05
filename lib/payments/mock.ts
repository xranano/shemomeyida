import type { PaymentAdapter } from "@/lib/contracts";
import type { ChargeErrorCode } from "./errors";
import { TEST_CARD_DECLINE } from "./test-cards";

// The development provider (task S3). Saving the published decline test card gives a token that
// every charge declines, so the failure path can be demoed without Flitt.
// The same purchaseId never charges twice: a repeat returns the first result.

type ChargeResponse = Awaited<ReturnType<PaymentAdapter["charge"]>>;

const DECLINED: ChargeErrorCode = "card_declined";

/** `ledger` records one result per purchaseId. Tests pass their own to count charges. */
export function createMockAdapter(ledger: Map<string, ChargeResponse> = new Map()): PaymentAdapter {
  return {
    async startCardSave(userId) {
      const appUrl = process.env.APP_URL ?? "http://localhost:3000";
      return { redirectUrl: `${appUrl}/api/payments/callback?mock=1&user=${encodeURIComponent(userId)}` };
    },
    async handleCallback(payload) {
      const { userId, card } = payload as { userId: string; card?: string };
      const decline = card === TEST_CARD_DECLINE;
      return {
        userId,
        cardToken: decline ? `mock-token-decline-${userId}` : `mock-token-${userId}`,
        maskedCard: "4444 **** **** 6666",
      };
    },
    async charge(cardToken, _amount, purchaseId) {
      const existing = ledger.get(purchaseId);
      if (existing) return existing;
      const result: ChargeResponse = cardToken.includes("decline")
        ? { ok: false, error: DECLINED }
        : { ok: true, providerPaymentId: `mock-pay-${purchaseId}` };
      ledger.set(purchaseId, result);
      return result;
    },
  };
}

export const mockAdapter: PaymentAdapter = createMockAdapter();
