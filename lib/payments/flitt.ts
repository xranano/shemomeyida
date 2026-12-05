import { z } from "zod";
import type { PaymentAdapter, Tetri } from "@/lib/contracts";
import { CallbackError, type ChargeErrorCode } from "./errors";
import { sign, verify } from "./flitt-signature";

// Flitt in test mode (docs.flitt.com). Amounts are sent as tetri, which is
// what Flitt expects (minor units), so no conversion happens here.
// Card save: hosted checkout with required_rectoken=Y and verification=Y.
// Charge: host-to-host POST /api/recurring with the saved rectoken. The purchaseId is the order_id;
// When the answer is unclear (a duplicate order_id 1013, a timeout, a network error, an unreadable or
// unverifiable answer), one POST /api/status/order_id says how the order ended. If that doesn't settle it
// either, the result is provider_outcome_unknown: the card may have been charged. Never retried with a new id.
// Every request times out after 10 s.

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
  response_code: optionalText,
  error_message: z.string().optional(),
  error_code: optionalText,
});

type ChargeResponse = Awaited<ReturnType<PaymentAdapter["charge"]>>;

// Response codes from https://docs.flitt.com/api/response-codes/
/** "Duplicate order {order_id} for merchant {merchant_id}": this order_id was already sent. */
const ERROR_DUPLICATE_ORDER = "1013";
/** "Application error": a fault on Flitt's side, so the order may or may not have gone through. */
const ERROR_APPLICATION = "1002";
/** order_status values that are not final (docs.flitt.com/api/order-parameters/). */
const NOT_FINAL = new Set(["created", "processing"]);
/** Token not found (1035), deactivated by the bank (1078), expired (1082): the card must be saved again. */
const TOKEN_ERRORS = new Set(["1035", "1078", "1082"]);
/** The charge answer is not final: ask /status/order_id. */
const ASK_STATUS = Symbol("ask_status");
/** The request failed or its answer could not be read. */
const UNKNOWN = Symbol("unknown");
const OUTCOME_UNKNOWN: ChargeErrorCode = "provider_outcome_unknown";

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
      const sent = await send(deps, "/recurring", request, purchaseId);
      if (sent !== UNKNOWN) {
        const result = chargeResult(sent, config.secretKey, purchaseId, cardToken);
        if (result !== ASK_STATUS) return result;
      }
      // The charge may have happened without a clear answer: a duplicate order_id (a retry), a timeout, a
      // network error, an unreadable answer, or an approval we cannot verify. Ask once before giving up.
      logFlitt("charge_status_lookup", { order_id: purchaseId });
      const status = signed({ merchant_id: Number(config.merchantId), order_id: purchaseId }, config.secretKey);
      const known = await send(deps, "/status/order_id", status, purchaseId);
      return known === UNKNOWN ? { ok: false, error: OUTCOME_UNKNOWN } : statusResult(known, config.secretKey, purchaseId);
    },
  };
}

type Answer = { raw: Record<string, unknown>; r: z.infer<typeof recurringResponseSchema> };

/** Sends one signed request. UNKNOWN when it failed or the answer could not be read: Flitt may still have acted on it. */
async function send(
  deps: FlittDeps,
  path: "/recurring" | "/status/order_id",
  request: Record<string, unknown>,
  purchaseId: string,
): Promise<Answer | typeof UNKNOWN> {
  let raw: Record<string, unknown>;
  try {
    raw = await post(deps, path, request);
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    logFlitt("charge_error", { order_id: purchaseId, path, error: timedOut ? "timeout" : "request_failed" });
    return UNKNOWN;
  }
  const response = recurringResponseSchema.safeParse(raw);
  if (!response.success) {
    logFlitt("charge_error", { order_id: purchaseId, path, error: "bad_response" });
    return UNKNOWN;
  }
  const r = response.data;
  logFlitt("charge", {
    order_id: purchaseId,
    path,
    response_status: r.response_status,
    order_status: r.order_status,
    payment_id: r.payment_id,
    error_code: r.error_code,
    response_code: r.response_code,
  });
  return { raw, r };
}

/** An approved order, with a valid signature and a payment id, or null. */
function approved({ raw, r }: Answer, secretKey: string, purchaseId: string, path: string): ChargeResponse | null {
  if (r.order_status !== "approved") return null;
  if (!verify(raw, secretKey)) {
    logFlitt("charge_error", { order_id: purchaseId, path, error: "bad_response_signature" });
    return { ok: false, error: "bad_response_signature" };
  }
  if (!r.payment_id) return { ok: false, error: "missing_payment_id" };
  return { ok: true, providerPaymentId: r.payment_id };
}

/** Flitt's answer to a charge request, or ASK_STATUS when it doesn't say for sure how the order ended. */
function chargeResult(
  answer: Answer,
  secretKey: string,
  purchaseId: string,
  cardToken: string,
): ChargeResponse | typeof ASK_STATUS {
  const { r } = answer;
  if (r.error_code === ERROR_DUPLICATE_ORDER || r.error_code === ERROR_APPLICATION) return ASK_STATUS;
  if (r.order_status && NOT_FINAL.has(r.order_status)) return ASK_STATUS;
  const ok = approved(answer, secretKey, purchaseId, "/recurring");
  if (ok) return ok.ok ? ok : ASK_STATUS;
  const code = r.error_code ?? r.response_code;
  if (code !== undefined && TOKEN_ERRORS.has(code)) return { ok: false, error: "card_token_invalid" };
  if (r.order_status === "declined") return { ok: false, error: "card_declined" };
  // Flitt's signature errors repeat the signed string, which holds the token.
  const message = r.response_description || r.error_message || r.order_status || "declined";
  return { ok: false, error: message.split(cardToken).join("[token]") };
}

/** What the order-status lookup says. Only approved and declined are final; anything else stays unknown. */
function statusResult(answer: Answer, secretKey: string, purchaseId: string): ChargeResponse {
  const ok = approved(answer, secretKey, purchaseId, "/status/order_id");
  if (ok?.ok) return ok;
  if (ok) return { ok: false, error: OUTCOME_UNKNOWN }; // said approved, but we cannot verify it
  if (answer.r.order_status === "declined") return { ok: false, error: "card_declined" };
  return { ok: false, error: OUTCOME_UNKNOWN };
}

export const flittAdapter: PaymentAdapter = createFlittAdapter();
