import type { PurchaseRequest, PurchaseResult } from "@/lib/contracts";

/**
 * decide(request) -> decision. Task I1 replaces this stub.
 * The model proposes, code decides: every purchase passes through here.
 */
export async function decide(req: PurchaseRequest): Promise<PurchaseResult> {
  void req;
  return {
    decision: "approved",
    reason: null,
    message_ka: null,
    purchase_id: crypto.randomUUID(),
    charged_total: null,
  };
}
