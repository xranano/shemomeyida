// U6: restore the demo state between rehearsals with reset_demo() (supabase/migrations/20261205000100_init.sql).
// Usage: npm run reset            dry run: shows what would be wiped and changes nothing
//        npm run reset -- --yes   runs the reset against the database in .env
//        add --new-email          only to change the demo user's email to DEMO_USER_EMAIL on purpose
// reset_demo() wipes purchases, approvals, shop_orders, audit_log, used_action_links and standing_orders
// for EVERY user, re-creates mandate-demo on the demo user's active card and copies seed_products into products.
// It keeps the demo user's mcp_secret_hash, auth_user_id and saved card; this script checks that it did.
// Logs ids and counts only: never the email, the project URL in a shared place, or a card token.

import { db } from "@/lib/db";
import { formatGel } from "@/lib/money";
import { listCards } from "@/lib/wallet/cards";
import { getActiveMandate, getMandateBudget } from "@/lib/wallet/mandates";

const DEMO_USER = "user-demo";
const DEMO_MANDATE = "mandate-demo";
const LIMIT_MS = 10_000;
const WIPED_TABLES = ["purchases", "standing_orders", "approvals", "shop_orders", "audit_log", "used_action_links"] as const;

type DemoUser = { email: string; mcp_secret_hash: string | null; auth_user_id: string | null } | null;

class CheckFailed extends Error {}

function check(condition: boolean, message: string): void {
  if (!condition) throw new CheckFailed(message);
  console.log(`  ok: ${message}`);
}

async function count(table: string, filter?: { column: string; value: string; not?: boolean }): Promise<number> {
  let query = db().from(table).select("*", { count: "exact", head: true });
  if (filter) query = filter.not ? query.neq(filter.column, filter.value) : query.eq(filter.column, filter.value);
  const { count: n, error } = await query;
  if (error) throw new Error(`counting ${table} failed (${error.code})`);
  return n ?? 0;
}

/** The demo user's row. Only compared in memory: the email and the secret hash are never printed. */
async function readDemoUser(): Promise<DemoUser> {
  const { data, error } = await db()
    .from("users")
    .select("email, mcp_secret_hash, auth_user_id")
    .eq("id", DEMO_USER)
    .maybeSingle();
  if (error) throw new Error(`reading ${DEMO_USER} failed (${error.code})`);
  return data as DemoUser;
}

async function emailTakenByAnotherUser(email: string): Promise<boolean> {
  const { data, error } = await db().from("users").select("id").eq("email", email).neq("id", DEMO_USER).limit(1);
  if (error) throw new Error(`checking the demo email failed (${error.code})`);
  return (data ?? []).length > 0;
}

async function activeCardId(): Promise<string | null> {
  const cards = await listCards(DEMO_USER);
  return cards[0]?.id ?? null;
}

async function printWhatWillBeWiped(): Promise<void> {
  const purchasesDemo = await count("purchases", { column: "user_id", value: DEMO_USER });
  const purchasesOthers = await count("purchases", { column: "user_id", value: DEMO_USER, not: true });
  const ordersDemo = await count("standing_orders", { column: "user_id", value: DEMO_USER });
  const ordersOthers = await count("standing_orders", { column: "user_id", value: DEMO_USER, not: true });
  console.log(`purchases:       ${purchasesDemo} for ${DEMO_USER}, ${purchasesOthers} for other users`);
  console.log(`standing orders: ${ordersDemo} for ${DEMO_USER}, ${ordersOthers} for other users`);
  const others: string[] = [];
  for (const table of WIPED_TABLES.filter((t) => t !== "purchases" && t !== "standing_orders")) {
    others.push(`${table} ${await count(table)}`);
  }
  console.log(`also wiped (all users): ${others.join(", ")}`);
}

async function printSummary(): Promise<void> {
  const { data: products, error } = await db().from("products").select("visible");
  if (error) throw new Error(`reading products failed (${error.code})`);
  const visible = (products ?? []).filter((p) => (p as { visible: boolean }).visible).length;
  const seedCount = await count("seed_products");
  console.log(`products: ${products?.length ?? 0} (${visible} visible, ${(products?.length ?? 0) - visible} hidden)`);
  check((products?.length ?? 0) === seedCount, `products match seed_products (${seedCount} rows)`);

  const mandate = await getActiveMandate(DEMO_USER);
  const budget = await getMandateBudget(DEMO_USER);
  check(mandate?.id === DEMO_MANDATE && budget !== null, `${DEMO_MANDATE} is the active mandate`);
  if (!mandate || !budget) return;
  console.log(
    `mandate: ${mandate.id}, limit ${formatGel(budget.monthly_limit)}, spent ${formatGel(budget.spent_this_month)}, ` +
      `remaining ${formatGel(budget.remaining)}, shops ${mandate.allowed_shops.join(" ")}, expires ${mandate.expires_at}`,
  );
  check(budget.remaining === budget.monthly_limit, "the whole monthly limit is available");

  for (const table of WIPED_TABLES) {
    check((await count(table)) === 0, `${table} is empty`);
  }

  const cards = await listCards(DEMO_USER);
  check(cards.length === 1, `${DEMO_USER} has one active card`);
  const { data: mandateRow, error: mandateError } = await db()
    .from("mandates")
    .select("card_id")
    .eq("id", DEMO_MANDATE)
    .single();
  if (mandateError) throw new Error(`reading ${DEMO_MANDATE} failed (${mandateError.code})`);
  console.log(`card: ${cards[0].provider} ${cards[0].masked_card ?? "(no masked number)"}`);
  check((mandateRow as { card_id: string }).card_id === cards[0].id, `${DEMO_MANDATE} is signed on the active card`);
}

async function main(): Promise<number> {
  const email = process.env.DEMO_USER_EMAIL;
  if (!email) {
    console.error("DEMO_USER_EMAIL is not set in .env. Nothing was changed.");
    return 1;
  }
  const supabaseUrl = process.env.SUPABASE_URL;
  if (!supabaseUrl) {
    console.error("SUPABASE_URL is not set in .env. Nothing was changed.");
    return 1;
  }
  const args = process.argv.slice(2);
  const yes = args.includes("--yes");
  const newEmail = args.includes("--new-email");

  console.log(`database: ${new URL(supabaseUrl).host}   (local output only: don't paste this host anywhere)`);
  console.log("Stop `npm run watcher` first, so it doesn't fire in the middle of a rehearsal.");
  await printWhatWillBeWiped();

  const before = await readDemoUser();
  const cardBefore = await activeCardId();
  const emailChanges = before !== null && before.email !== email;
  if (emailChanges) {
    console.log(`note: DEMO_USER_EMAIL differs from ${DEMO_USER}'s current email, so the reset would change it.`);
    if (yes && !newEmail) {
      console.error("Refusing: check DEMO_USER_EMAIL in .env, or add --new-email to change it. Nothing was changed.");
      return 1;
    }
  }
  if (await emailTakenByAnotherUser(email)) {
    console.error(`DEMO_USER_EMAIL already belongs to another user, so reset_demo() would fail. Nothing was changed.`);
    return 1;
  }

  if (!yes) {
    console.log("\nDry run: nothing was changed. This wipes test data of EVERY user in this database.");
    console.log("Tell the team (issue #9), then run: npm run reset -- --yes");
    return 0;
  }

  console.log("\nResetting...");
  const started = performance.now();
  const { error } = await db().rpc("reset_demo", { p_demo_email: email });
  const elapsed = performance.now() - started;
  if (error) {
    console.error(`reset_demo() failed (${error.code}) after ${elapsed.toFixed(0)} ms`);
    return 1;
  }
  console.log(`reset_demo(): ${elapsed.toFixed(0)} ms\n`);

  await printSummary();

  const after = await readDemoUser();
  check(after !== null && after.email === email, `${DEMO_USER} exists with DEMO_USER_EMAIL`);
  check(
    before === null || after?.mcp_secret_hash === before.mcp_secret_hash,
    `MCP secret hash kept (${after?.mcp_secret_hash ? "set" : "not issued"})`,
  );
  check(
    before === null || after?.auth_user_id === before.auth_user_id,
    `sign-in link kept (${after?.auth_user_id ? "linked" : "not linked"})`,
  );
  check(cardBefore === null || (await activeCardId()) === cardBefore, "saved card kept");

  check(elapsed <= LIMIT_MS, `reset took ${elapsed.toFixed(0)} ms (limit ${LIMIT_MS} ms)`);
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(error instanceof CheckFailed ? `FAILED: ${message}` : `error: ${message}`);
    process.exit(1);
  });
