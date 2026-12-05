import type { PaymentAdapter } from "@/lib/contracts";

// Always succeeds (task S3). Same purchaseId never charges twice.
const charged = new Map<string, string>();

export const mockAdapter: PaymentAdapter = {
  async startCardSave(userId) {
    const appUrl = process.env.APP_URL ?? "http://localhost:3000";
    return { redirectUrl: `${appUrl}/api/payments/callback?mock=1&user=${userId}` };
  },
  async handleCallback(payload) {
    const { userId } = payload as { userId: string };
    return { userId, cardToken: `mock-token-${userId}`, maskedCard: "4444 **** **** 6666" };
  },
  async charge(_cardToken, _amount, purchaseId) {
    const existing = charged.get(purchaseId);
    if (existing) return { ok: true, providerPaymentId: existing };
    const id = `mock-pay-${purchaseId}`;
    charged.set(purchaseId, id);
    return { ok: true, providerPaymentId: id };
  },
};
