import type { PaymentAdapter } from "@/lib/contracts";
import { mockAdapter } from "./mock";
import { flittAdapter } from "./flitt";

export type { PaymentAdapter };

/** Pick the provider from PAYMENT_PROVIDER ("mock" by default). */
export function getPaymentAdapter(): PaymentAdapter {
  return process.env.PAYMENT_PROVIDER === "flitt" ? flittAdapter : mockAdapter;
}
