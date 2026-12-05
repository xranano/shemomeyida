import { z } from "zod";
import type { PaymentAdapter, Tetri } from "@/lib/contracts";
import { CallbackError } from "./errors";
import { sign, verify } from "./flitt-signature";

// Flitt in test mode (docs.flitt.com). Amounts are sent as tetri, which is
// what Flitt expects (minor units), so no conversion happens here.
// Card save: hosted checkout with required_rectoken=Y and verification=Y.
// Charge: host-to-host POST /api/recurring with the saved rectoken.

const API_BASE = "https://pay.flitt.com/api";
const TIMEOUT_MS = 10_000;
const VERIFICATION_AMOUNT: Tetri = 100; // held on the card, then reversed by Flitt
/** The public Flitt test merchant. Live merchants are refused (AGENTS.md rule 11). */
export const FLITT_TEST_MERCHANT_ID = "1549901";

export interface FlittConfig {
  merchantId: string;
  secretKey: string;
  appUrl: string;
}

export function loadFlittConfig(): FlittConfig {
  const merchantId = process.env.FLITT_MERCHANT_ID ?? "";
  const secretKey = process.env.FLITT_SECRET_KEY ?? "";
  const appUrl = (process.env.APP_URL ?? "").replace(/\/+$/, "");
  if (!merchantId || !secretKey || !appUrl) {
    throw new Error("FLITT_MERCHANT_ID, FLITT_SECRET_KEY and APP_URL must be set");
  }
  if (merchantId !== FLITT_TEST_MERCHANT_ID) {
    throw new Error("FLITT_MERCHANT_ID must be the public test merchant; live merchants are not allowed");
  }
  return { merchantId, secretKey, appUrl };
}

export interface FlittDeps {
  config: () => FlittConfig;
  fetch: typeof fetch;
}

const defaultDeps: FlittDeps = { config: loadFlittConfig, fetch: (...args) => fetch(...args) };

const apiResponseSchema = z.object({ response: z.record(z.string(), z.unknown()) });

const checkoutResponseSchema = z.object({
  response_status: z.string(),
  checkout_url: z.url().optional(),
  error_message: z.string().optional(),
  error_code: z.union([z.string(), z.number()]).optional(),
});

const optionalText = z
  .union([z.string(), z.number()])
  .optional()
  .transform((value) => (value === undefined ? undefined : String(value)));

const recurringResponseSchema = z.object({
  response_status: z.string().optional(),
  order_status: z.string().optional(),
  payment_id: optionalText,
  response_description: z.string().optional(),
  error_message: z.string().optional(),
  error_code: optionalText,
});

const callbackSchema = z.object({
  order_id: z.string().min(1),
  order_status: z.string(),
  rectoken: z.string().optional(),
  masked_card: z.string().optional(),
  merchant_data: z.string().min(1),
  verification_status: z.string().optional(),
});

const merchantDataSchema = z.object({ userId: z.string().min(1) });

/** Only these fields are ever logged; never the token or the whole payload. */
function logFlitt(event: string, fields: Record<string, string | undefined>): void {
  console.info(`[flitt] ${event}`, JSON.stringify(fields));
}

async function post(
  deps: FlittDeps,
  path: string,
  request: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await deps.fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ request }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body: unknown = await res.json();
  return apiResponseSchema.parse(body).response;
}

function signed(request: Record<string, unknown>, secretKey: string): Record<string, unknown> {
  return { ...request, signature: sign(request, secretKey) };
}

/** A saved card that was verified may arrive as approved, or as reversed once Flitt returns the hold. */
function isSuccessfulSave(status: string, verificationStatus: string | undefined): boolean {
  return status === "approved" || (status === "reversed" && verificationStatus === "verified");
}

export function createFlittAdapter(deps: FlittDeps = defaultDeps): PaymentAdapter {
  return {
    async startCardSave(userId) {
      const config = deps.config();
      const orderId = `save_${userId}_${Date.now()}`;
      const request = signed(
        {
          merchant_id: Number(config.merchantId),
          order_id: orderId,
          order_desc: "ბარათის შენახვა",
          amount: VERIFICATION_AMOUNT,
          currency: "GEL",
          required_rectoken: "Y",
          verification: "Y",
          merchant_data: JSON.stringify({ userId }),
          server_callback_url: `${config.appUrl}/api/payments/callback`,
          response_url: `${config.appUrl}/api/payments/callback?return=1`,
        },
        config.secretKey,
      );
      const response = checkoutResponseSchema.parse(await post(deps, "/checkout/url", request));
      logFlitt("checkout", {
        order_id: orderId,
        response_status: response.response_status,
        error_code: response.error_code === undefined ? undefined : String(response.error_code),
      });
      if (response.response_status !== "success" || !response.checkout_url) {
        throw new Error(
          `Flitt checkout failed: ${response.error_message ?? "no checkout_url"} (code ${response.error_code ?? "none"})`,
        );
      }
      return { redirectUrl: response.checkout_url };
    },

    async handleCallback(payload) {
      const raw = z.record(z.string(), z.unknown()).safeParse(payload);
      if (!raw.success) throw new CallbackError("bad_payload");
      const config = deps.config();
      if (!verify(raw.data, config.secretKey)) throw new CallbackError("bad_signature");

      const fields = callbackSchema.safeParse(raw.data);
      if (!fields.success) throw new CallbackError("bad_payload");
      const { order_id, order_status, rectoken, masked_card, merchant_data, verification_status } =
        fields.data;
      logFlitt("callback", { order_id, order_status, verification_status });

      if (!isSuccessfulSave(order_status, verification_status) || !rectoken) {
        throw new CallbackError("not_approved");
      }
      let userId: string;
      try {
        userId = merchantDataSchema.parse(JSON.parse(merchant_data)).userId;
      } catch {
        throw new CallbackError("bad_payload");
      }
      return { userId, cardToken: rectoken, maskedCard: masked_card ?? "" };
    },

    async charge(cardToken, amount, purchaseId) {
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        throw new Error("charge amount must be a positive integer number of tetri");
      }
      const config = deps.config();
      const request = signed(
        {
          merchant_id: Number(config.merchantId),
          order_id: purchaseId,
          order_desc: `შემომეყიდა · ${purchaseId}`,
          amount,
          currency: "GEL",
          rectoken: cardToken,
        },
        config.secretKey,
      );

      let raw: Record<string, unknown>;
      try {
        raw = await post(deps, "/recurring", request);
      } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        logFlitt("charge_error", { order_id: purchaseId, error: timedOut ? "timeout" : "request_failed" });
        return { ok: false, error: timedOut ? "provider_timeout" : "provider_unreachable" };
      }

      const response = recurringResponseSchema.safeParse(raw);
      if (!response.success) {
        logFlitt("charge_error", { order_id: purchaseId, error: "bad_response" });
        return { ok: false, error: "bad_provider_response" };
      }
      const r = response.data;
      logFlitt("charge", {
        order_id: purchaseId,
        response_status: r.response_status,
        order_status: r.order_status,
        payment_id: r.payment_id,
        error_code: r.error_code,
      });

      if (r.order_status === "approved") {
        if (!verify(raw, config.secretKey)) {
          logFlitt("charge_error", { order_id: purchaseId, error: "bad_response_signature" });
          return { ok: false, error: "bad_response_signature" };
        }
        if (!r.payment_id) return { ok: false, error: "missing_payment_id" };
        return { ok: true, providerPaymentId: r.payment_id };
      }
      // Flitt's signature errors repeat the signed string, which holds the token.
      const message = r.response_description || r.error_message || r.order_status || "declined";
      return { ok: false, error: message.split(cardToken).join("[token]") };
    },
  };
}

export const flittAdapter: PaymentAdapter = createFlittAdapter();
