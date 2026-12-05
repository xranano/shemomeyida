import type { PaymentAdapter } from "@/lib/contracts";
import { mockAdapter } from "./mock";
import { flittAdapter } from "./flitt";

export type { PaymentAdapter };

export type PaymentProvider = "mock" | "flitt";

/** The provider named by PAYMENT_PROVIDER ("mock" by default). */
export function getPaymentProvider(): PaymentProvider {
  return process.env.PAYMENT_PROVIDER === "flitt" ? "flitt" : "mock";
}

/** Pick the provider from PAYMENT_PROVIDER ("mock" by default). */
export function getPaymentAdapter(): PaymentAdapter {
  return getPaymentProvider() === "flitt" ? flittAdapter : mockAdapter;
}
