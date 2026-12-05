import { getCaller } from "@/lib/auth";
import { AuthUnavailableError } from "@/lib/auth/ports";
import { authUnavailableResponse } from "@/lib/auth/authenticate";
import { decide } from "@/lib/gateway";
import { handlePurchase } from "@/lib/gateway/purchaseHandler";

// Ilo (I2): on approval create the purchase row, charge, place the shop order.
export async function POST(request: Request) {
  try {
    return await handlePurchase(request, { getCaller, decide });
  } catch (error) {
    if (error instanceof AuthUnavailableError) return authUnavailableResponse();
    throw error;
  }
}
