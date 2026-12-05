import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { db } from "@/lib/db";
import type { PaymentAdapter, Tetri } from "@/lib/contracts";
import { getPaymentAdapter } from "./adapter";
import type { ChargeErrorCode } from "./errors";
import { decryptToken } from "./token-crypto";

const OUTCOME_UNKNOWN: ChargeErrorCode = "provider_outcome_unknown";

// chargeOnce(): the only way the gateway takes money. It charges an `approved` purchase at most once,
// however often or however concurrently it is called, and always leaves the row `charged` or `failed`.
// It reads the card itself (not through lib/wallet, which imports lib/payments).

export type ChargeResult = {
  ok: boolean;
  providerPaymentId?: string;
  reason?: "payment_failed";
  message_ka?: string;
  error?: string;
};

export type ChargeInput = { purchaseId: string; userId: string; amount: Tetri };

export interface ChargeDeps {
  db: SupabaseClient;
  adapter: PaymentAdapter;
}

/** What the user sees when a charge fails. Same informal register as the wallet's MESSAGES_KA. */
export const PAYMENT_MESSAGES_KA = {
  card_declined: "გადახდა უარყოფილია. სცადე სხვა საბანკო ბარათით.",
  card_token_invalid: "შენახული ბარათის მოქმედების ვადა ამოიწურა. დაამატე მოქმედი საბანკო ბარათი.",
  provider_outcome_unknown:
    "გადახდის სერვისმა არ უპასუხა, ამიტომ ჯერ არ ვიცით, ჩამოგეჭრა თუ არა თანხა. სანამ თავიდან სცდი, შეამოწმე ბარათის ამონაწერი.",
  no_card: "შენახული ბარათი ვერ მოიძებნა. ხელახლა დაამატე საბანკო ბარათი.",
  other: "გადახდა ვერ შესრულდა. სცადე მოგვიანებით.",
} as const;

/** The user's message for an adapter error code (see ChargeErrorCode). */
export function messageFor(error: string | undefined): string {
  switch (error) {
    case "card_declined":
      return PAYMENT_MESSAGES_KA.card_declined;
    case "card_token_invalid":
      return PAYMENT_MESSAGES_KA.card_token_invalid;
    case "provider_outcome_unknown":
      return PAYMENT_MESSAGES_KA.provider_outcome_unknown;
    case "no_card":
      return PAYMENT_MESSAGES_KA.no_card;
    default:
      return PAYMENT_MESSAGES_KA.other;
  }
}

const claimedRow = z.object({ id: z.string(), standing_order_id: z.string().nullable() });

const existingRow = z.object({
  status: z.string(),
  provider_payment_id: z.string().nullable(),
  message_ka: z.string().nullable(),
});

const cardRow = z.object({ card_token_enc: z.string() });

/** Only ids and codes are logged; never the token, an email or a message. */
function logCharge(event: string, fields: Record<string, string | number | null | undefined>): void {
  console.info(`[charge] ${event}`, JSON.stringify(fields));
}

/** What an earlier or concurrent call already did with this purchase. Never calls the provider. */
async function existingResult(input: ChargeInput, client: SupabaseClient): Promise<ChargeResult> {
  const { data, error } = await client
    .from("purchases")
    .select("status, provider_payment_id, message_ka")
    .eq("id", input.purchaseId)
    .eq("user_id", input.userId)
    .maybeSingle();
  if (error) throw new Error(`reading the purchase failed (${error.code})`);
  if (!data) return { ok: false, error: "not_found" };
  const row = existingRow.parse(data);
  switch (row.status) {
    case "charged":
      return { ok: true, providerPaymentId: row.provider_payment_id ?? undefined };
    case "failed":
      return { ok: false, reason: "payment_failed", message_ka: row.message_ka ?? PAYMENT_MESSAGES_KA.other };
    case "charging":
      return { ok: false, error: "in_progress" };
    default:
      return { ok: false, error: "not_approved" };
  }
}

/** The decrypted token of the user's active card, or null. */
async function activeCardToken(client: SupabaseClient, userId: string): Promise<string | null> {
  const { data, error } = await client
    .from("cards")
    .select("card_token_enc")
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw new Error(`reading the card failed (${error.code})`);
  return data ? decryptToken(cardRow.parse(data).card_token_enc) : null;
}

/** The purchase is already final, so a failure here is logged, not thrown. */
async function callRpc(client: SupabaseClient, fn: string, orderId: string, purchaseId: string): Promise<void> {
  try {
    const { error } = await client.rpc(fn, { p_order_id: orderId });
    if (error) logCharge(`${fn}_failed`, { purchase_id: purchaseId, order_id: orderId, code: error.code });
  } catch (thrown) {
    logCharge(`${fn}_failed`, { purchase_id: purchaseId, order_id: orderId, code: errorName(thrown) });
  }
}

const FINISH_ATTEMPTS = 3;

/**
 * Moves a `charging` row to its final state. Retries, because a row left in `charging` is stuck.
 * Never throws: if the database refuses every attempt, it logs the purchase for a human to fix.
 */
async function finish(
  client: SupabaseClient,
  purchaseId: string,
  values: Record<string, string | number | null>,
): Promise<void> {
  for (let attempt = 1; attempt <= FINISH_ATTEMPTS; attempt++) {
    try {
      const { error } = await client.from("purchases").update(values).eq("id", purchaseId).eq("status", "charging");
      if (!error) return;
      logCharge("finish_retry", { purchase_id: purchaseId, status: String(values.status), attempt, code: error.code });
    } catch (thrown) {
      logCharge("finish_retry", { purchase_id: purchaseId, status: String(values.status), attempt, code: errorName(thrown) });
    }
  }
  console.error(
    "[charge] stuck_in_charging",
    JSON.stringify({ purchase_id: purchaseId, status: String(values.status), payment_id: values.provider_payment_id ?? null }),
  );
}

function errorName(thrown: unknown): string {
  return thrown instanceof Error ? thrown.name : "unknown";
}

/**
 * Charges an `approved` purchase exactly once.
 *
 * 1. Atomically claims it (approved → charging, charged_total = amount, so the mandate budget counts it).
 *    If the claim finds nothing, returns what the purchase already holds and never calls the provider.
 * 2. Charges the user's active card with purchaseId as the provider's idempotency key.
 * 3. Ends in `charged` (with provider_payment_id) or `failed` (reason payment_failed, a Georgian
 *    message_ka, charged_total null), on every path, exceptions included.
 * 4. For a standing order: finish_order_if_full() after a charge, release_order_slot() after a failure,
 *    except provider_outcome_unknown (the card may have been charged), which keeps the slot and logs
 *    [charge] ambiguous_outcome for a person to check. claim_order_slot() is the gateway's job.
 *
 * Throws only before the claim (a bad amount, or the database refusing the claim), when nothing has changed.
 */
export async function chargeOnce(
  input: ChargeInput,
  deps: ChargeDeps = { db: db(), adapter: getPaymentAdapter() },
): Promise<ChargeResult> {
  const { purchaseId, userId, amount } = input;
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("charge amount must be a positive integer number of tetri");
  }

  const { data, error } = await deps.db
    .from("purchases")
    .update({ status: "charging", charged_total: amount })
    .eq("id", purchaseId)
    .eq("user_id", userId)
    .eq("status", "approved")
    .select("id, standing_order_id");
  if (error) throw new Error(`claiming the purchase failed (${error.code})`);
  const rows: unknown[] = Array.isArray(data) ? data : [];
  if (rows.length === 0) {
    const result = await existingResult(input, deps.db);
    logCharge("not_claimed", { purchase_id: purchaseId, user_id: userId, error: result.error ?? null });
    return result;
  }
  // From here on the row is ours and in `charging`: nothing may throw before it is final.
  const claimed = claimedRow.safeParse(rows[0]);
  if (!claimed.success) {
    logCharge("claim_unreadable", { purchase_id: purchaseId, user_id: userId });
    return failPurchase(deps.db, purchaseId, "exception");
  }
  const orderId = claimed.data.standing_order_id;

  // An adapter throws only before it sends anything (configuration or programmer errors), so a throw means no charge.
  let response: Awaited<ReturnType<PaymentAdapter["charge"]>>;
  try {
    const token = await activeCardToken(deps.db, userId);
    response = token ? await deps.adapter.charge(token, amount, purchaseId) : { ok: false, error: "no_card" };
  } catch (thrown) {
    logCharge("error", { purchase_id: purchaseId, error: errorName(thrown) });
    response = { ok: false, error: "exception" };
  }

  let result: ChargeResult;
  if (response.ok && response.providerPaymentId) {
    await finish(deps.db, purchaseId, { status: "charged", provider_payment_id: response.providerPaymentId });
    result = { ok: true, providerPaymentId: response.providerPaymentId };
  } else {
    result = await failPurchase(deps.db, purchaseId, response.ok ? "missing_payment_id" : (response.error ?? "declined"));
  }

  logCharge(result.ok ? "charged" : "failed", { purchase_id: purchaseId, user_id: userId, error: result.error ?? null });
  // The card may have been charged: a person checks with the provider before anyone tries again.
  const ambiguous = result.error === OUTCOME_UNKNOWN;
  if (ambiguous) {
    console.error("[charge] ambiguous_outcome", JSON.stringify({ purchase_id: purchaseId, user_id: userId, order_id: orderId }));
  }
  if (orderId && result.ok) await callRpc(deps.db, "finish_order_if_full", orderId, purchaseId);
  // An ambiguous charge keeps its slot, so the watcher can't buy the same thing again under a new id.
  if (orderId && !result.ok && !ambiguous) await callRpc(deps.db, "release_order_slot", orderId, purchaseId);
  return result;
}

/** Ends a claimed purchase as failed / payment_failed, with the Georgian message for the failure. */
async function failPurchase(client: SupabaseClient, purchaseId: string, failure: string): Promise<ChargeResult> {
  const message_ka = messageFor(failure);
  await finish(client, purchaseId, { status: "failed", reason: "payment_failed", message_ka, charged_total: null });
  return { ok: false, reason: "payment_failed", message_ka, error: failure };
}
