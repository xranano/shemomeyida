import { z } from "zod";
import type { ApiError, PurchaseRequest, PurchaseResult } from "@/lib/contracts";
import type { Caller } from "@/lib/auth";
import { MESSAGES_KA } from "@/lib/wallet/errors";

export interface PurchaseHandlerDeps {
  getCaller(request: Request): Promise<Caller | null>;
  /** The whole purchase: checks, record, charge once, shop order (processPurchase, I2). */
  purchase(request: PurchaseRequest): Promise<PurchaseResult>;
}

// user_id is not read from the body: the purchase is always for whoever is calling.
const PurchaseBody = z.object({
  source: z.enum(["chat", "standing_order"]),
  standing_order_id: z.string().min(1).nullable(),
  shop_id: z.string().min(1),
  product_id: z.string().min(1),
  claimed_total: z.number().int(), // logged only, never trusted
  request_id: z.string().min(1).max(200).optional(), // the same id on a retry never charges twice
});

function errorResponse(body: ApiError, status: number): Response {
  return Response.json(body, { status });
}

/** POST /api/gateway/purchase: only a signed-in user or their agent may buy, and only for themselves. */
export async function handlePurchase(request: Request, deps: PurchaseHandlerDeps): Promise<Response> {
  const caller = await deps.getCaller(request);
  if (!caller) return errorResponse({ error: "unauthorized", message_ka: MESSAGES_KA.unauthorized }, 401);

  const parsed = PurchaseBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorResponse({ error: "bad_request", message_ka: MESSAGES_KA.bad_request }, 400);

  const result = await deps.purchase({ ...parsed.data, user_id: caller.userId });
  return Response.json(result);
}
