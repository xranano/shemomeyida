import type { PaymentAdapter } from "@/lib/contracts";

// Ujera (U2): Flitt test mode. Card save with required_rectoken=Y and
// verification=Y; charge via POST /api/recurring.
export const flittAdapter: PaymentAdapter = {
  async startCardSave() {
    throw new Error("Flitt adapter not implemented yet (U2)");
  },
  async handleCallback() {
    throw new Error("Flitt adapter not implemented yet (U2)");
  },
  async charge() {
    throw new Error("Flitt adapter not implemented yet (U2)");
  },
};
