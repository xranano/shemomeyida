import { getCaller } from "@/lib/auth";
import { AuthUnavailableError } from "@/lib/auth/ports";
import { authUnavailableResponse } from "@/lib/auth/authenticate";
import { processPurchase } from "@/lib/gateway/purchase";
import { handlePurchase } from "@/lib/gateway/purchaseHandler";

// Ilo (I2): a signed-in user or their agent buys for themselves: checks, record, charge once, shop order.
export async function POST(request: Request) {
  try {
    return await handlePurchase(request, { getCaller, purchase: (purchaseRequest) => processPurchase(purchaseRequest) });
  } catch (error) {
    if (error instanceof AuthUnavailableError) return authUnavailableResponse();
    throw error;
  }
}
