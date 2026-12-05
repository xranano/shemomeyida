// U5 check against the shared Supabase project, with the mock provider (never Flitt, never user-demo).
// Usage: npx tsx --env-file=.env scripts/test-charge-once.ts
// 1. Two parallel chargeOnce() calls for one approved purchase make exactly one provider call; the row is `charged`.
// 2. claim_order_slot() on an order with max_purchases=1 succeeds exactly once, even when called in parallel.
// 3. A declining card ends the purchase `failed` / `payment_failed` with a Georgian message, and gives the slot back.
// 4. An unknown provider outcome also ends `failed`, but keeps the standing order's slot.
// It creates a throwaway user (user-u5-test) with its own rows, deletes all of them in `finally`, and prints what's left.
// It never writes to audit_log (those rows can't be deleted).

import { db } from "@/lib/db";
import type { PaymentAdapter } from "@/lib/contracts";
import { chargeOnce, PAYMENT_MESSAGES_KA } from "@/lib/payments/charge";
import { createMockAdapter } from "@/lib/payments/mock";

const USER = "user-u5-test";
const EMAIL = "u5-test@example.com";
const SHOP = "shop-a";
const AMOUNT = 1000;
const TABLES = ["purchases", "standing_orders", "mandates", "cards", "users"] as const;

/** Throws, so the cleanup in main's finally still runs. */
function fail(message: string): never {
  throw new Error(message);
}

function check(condition: boolean, message: string): void {
  if (!condition) fail(message);
  console.log(`  ok: ${message}`);
}

async function insert(table: string, row: Record<string, unknown>): Promise<string> {
  const { data, error } = await db().from(table).insert(row).select("id").single();
  if (error || !data) fail(`insert into ${table} failed (${error?.code ?? "no row"})`);
  return (data as { id: string }).id;
}

async function readPurchase(id: string) {
  const { data, error } = await db()
    .from("purchases")
    .select("status, reason, message_ka, charged_total, provider_payment_id")
    .eq("id", id)
    .single();
  if (error || !data) fail(`reading purchase failed (${error?.code ?? "no row"})`);
  return data as {
    status: string;
    reason: string | null;
    message_ka: string | null;
    charged_total: number | null;
    provider_payment_id: string | null;
  };
}

async function readSlots(orderId: string): Promise<number> {
  const { data, error } = await db().from("standing_orders").select("purchases_made").eq("id", orderId).single();
  if (error || !data) fail(`reading order failed (${error?.code ?? "no row"})`);
  return Number((data as { purchases_made: number }).purchases_made);
}

/** The mock adapter, counting real provider calls. */
function countingAdapter() {
  const inner = createMockAdapter();
  const counter = { calls: 0 };
  const adapter: PaymentAdapter = {
    ...inner,
    async charge(token, amount, purchaseId) {
      counter.calls++;
      await new Promise((resolve) => setTimeout(resolve, 50));
      return inner.charge(token, amount, purchaseId);
    },
  };
  return { adapter, counter };
}

async function cleanup(): Promise<void> {
  for (const table of TABLES) {
    const column = table === "users" ? "id" : "user_id";
    const { error } = await db().from(table).delete().eq(column, USER);
    if (error) console.error(`cleanup of ${table} failed (${error.code})`);
  }
}

async function leftovers(): Promise<string> {
  const counts: string[] = [];
  for (const table of TABLES) {
    const column = table === "users" ? "id" : "user_id";
    const { count, error } = await db().from(table).select("id", { count: "exact", head: true }).eq(column, USER);
    counts.push(`${table}=${error ? "?" : (count ?? "?")}`);
  }
  return counts.join(" ");
}

async function main() {
  // A previous run that was killed mid-way may have left rows behind.
  await cleanup();

  await insert("users", { id: USER, email: EMAIL });
  const approvingCard = await insert("cards", {
    user_id: USER,
    provider: "mock",
    card_token_enc: `mock-token-${USER}`,
    masked_card: "4444 **** **** 6666",
    status: "active",
  });
  const tomorrow = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
  const mandateId = await insert("mandates", {
    user_id: USER,
    card_id: approvingCard,
    monthly_limit: 100000,
    allowed_shops: [SHOP],
    expires_at: tomorrow,
    status: "active",
  });
  const purchase = (extra: Record<string, unknown> = {}) =>
    insert("purchases", {
      user_id: USER,
      mandate_id: mandateId,
      source: "chat",
      shop_id: SHOP,
      product_id: "u5-test",
      product_name: "U5 charge test",
      claimed_total: AMOUNT,
      decision: "approved",
      status: "approved",
      ...extra,
    });

  console.log("1. two parallel chargeOnce calls for one purchase");
  const first = await purchase();
  const { adapter, counter } = countingAdapter();
  const input = { purchaseId: first, userId: USER, amount: AMOUNT };
  const results = await Promise.all([chargeOnce(input, { db: db(), adapter }), chargeOnce(input, { db: db(), adapter })]);
  console.log(`  results: ${JSON.stringify(results)}`);
  check(counter.calls === 1, `exactly one provider call (got ${counter.calls})`);
  check(results.filter((r) => r.ok).length >= 1, "at least one call reports the charge");
  check(results.every((r) => r.ok || r.error === "in_progress"), "the other call reports ok or in_progress, never a failure");
  const charged = await readPurchase(first);
  check(charged.status === "charged", `row is charged (got ${charged.status})`);
  check(Number(charged.charged_total) === AMOUNT, `charged_total = ${AMOUNT}`);
  check(charged.provider_payment_id === `mock-pay-${first}`, "provider_payment_id is stored");
  const { data: spent, error: spentError } = await db().rpc("mandate_spent_this_month", { p_mandate_id: mandateId });
  check(!spentError && Number(spent) === AMOUNT, `mandate_spent_this_month counts it (${spent})`);
  const retry = await chargeOnce(input, { db: db(), adapter });
  check(retry.ok && counter.calls === 1, "a later retry returns the stored charge without calling the provider");

  console.log("2. claim_order_slot on an order with max_purchases=1");
  const orderId = await insert("standing_orders", {
    user_id: USER,
    mandate_id: mandateId,
    description: "U5 test order",
    model: "u5-test",
    max_total: AMOUNT,
    deadline: tomorrow,
    max_purchases: 1,
    status: "active",
    confirmed_at: new Date().toISOString(),
  });
  const claims = await Promise.all([
    db().rpc("claim_order_slot", { p_order_id: orderId }),
    db().rpc("claim_order_slot", { p_order_id: orderId }),
  ]);
  if (claims.some((c) => c.error)) fail("claim_order_slot errored");
  const granted = claims.filter((c) => c.data === true).length;
  check(granted === 1, `exactly one of two parallel claims succeeds (got ${granted})`);
  check((await readSlots(orderId)) === 1, "purchases_made = 1");

  console.log("3. a declined card");
  const { error: removeError } = await db().from("cards").update({ status: "removed" }).eq("id", approvingCard);
  if (removeError) fail(`removing the approving card failed (${removeError.code})`);
  await insert("cards", {
    user_id: USER,
    provider: "mock",
    card_token_enc: `mock-token-decline-${USER}`,
    masked_card: "4444 **** **** 6666",
    status: "active",
  });
  const second = await purchase({ source: "standing_order", standing_order_id: orderId });
  const declined = await chargeOnce({ purchaseId: second, userId: USER, amount: AMOUNT }, { db: db(), adapter });
  console.log(`  result: ${JSON.stringify(declined)}`);
  check(!declined.ok && declined.reason === "payment_failed", "chargeOnce returns payment_failed");
  check(declined.message_ka === PAYMENT_MESSAGES_KA.card_declined, "with the Georgian decline message");
  const failed = await readPurchase(second);
  check(failed.status === "failed" && failed.reason === "payment_failed", `row is failed / payment_failed (got ${failed.status} / ${failed.reason})`);
  check(failed.charged_total === null, "charged_total is back to null");
  check(failed.message_ka === PAYMENT_MESSAGES_KA.card_declined, "message_ka is stored");
  check((await readSlots(orderId)) === 0, "release_order_slot gave the slot back (purchases_made = 0)");

  console.log("4. an unknown provider outcome (the card may have been charged)");
  const reclaim = await db().rpc("claim_order_slot", { p_order_id: orderId });
  check(!reclaim.error && reclaim.data === true, "the order's slot is claimed again");
  const third = await purchase({ source: "standing_order", standing_order_id: orderId });
  const unsure: PaymentAdapter = { ...adapter, charge: async () => ({ ok: false, error: "provider_outcome_unknown" }) };
  const unknown = await chargeOnce({ purchaseId: third, userId: USER, amount: AMOUNT }, { db: db(), adapter: unsure });
  console.log(`  result: ${JSON.stringify(unknown)}`);
  check(unknown.reason === "payment_failed" && unknown.error === "provider_outcome_unknown", "chargeOnce returns payment_failed / provider_outcome_unknown");
  check((await readPurchase(third)).status === "failed", "row is failed, not left in charging");
  check((await readSlots(orderId)) === 1, "the slot is kept (purchases_made = 1), so the watcher can't buy again");

  console.log("test-charge-once: ok");
}

main()
  .catch((error: unknown) => {
    console.error(`test-charge-once: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await cleanup();
    console.log(`cleanup: rows left for ${USER}: ${await leftovers()}`);
  });
