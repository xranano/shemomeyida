// U6: restore the demo state between rehearsals with reset_demo() (supabase/migrations/20261205000100_init.sql).
// Usage: npm run reset            dry run: shows what would be wiped and changes nothing
//        npm run reset -- --yes   runs the reset against the database in .env
//        add --new-email          only to change the demo user's email to DEMO_USER_EMAIL on purpose
// reset_demo() wipes purchases, approvals, shop_orders, audit_log, used_action_links and standing_orders
// for EVERY user, re-creates mandate-demo on the demo user's active card and copies seed_products into products.
// It keeps the demo user's mcp_secret_hash, auth_user_id and saved card; this script checks that it did.
// The demo account is user-demo, and DEMO_USER_EMAIL is the presenter's sign-in address. When the presenter
// verifies that address, link_verified_auth_user() (migration 20261205000300) links their sign-in to user-demo.
// That only works while user-demo has the address and no sign-in yet, so this script refuses to break either.
// Logs ids and counts only: never the email, the project URL in a shared place, or a card token.

import { z } from "zod";
import { db } from "@/lib/db";
import { formatGel } from "@/lib/money";
import { listCards } from "@/lib/wallet/cards";
import { getActiveMandate, getMandateBudget } from "@/lib/wallet/mandates";

const DEMO_USER = "user-demo";
const DEMO_MANDATE = "mandate-demo";
const DEMO_LIMIT = 100_000;
const LIMIT_MS = 10_000;
const WIPED_TABLES = ["purchases", "standing_orders", "approvals", "shop_orders", "audit_log", "used_action_links"] as const;
const CATALOG_COLUMNS = "id, price, delivery_fee, in_stock, visible";

const demoUserSchema = z.object({
  email: z.string(),
  mcp_secret_hash: z.string().nullable(),
  auth_user_id: z.string().nullable(),
});
type DemoUser = z.infer<typeof demoUserSchema>;

const catalogRowSchema = z.object({
  id: z.string(),
  price: z.number().int(),
  delivery_fee: z.number().int(),
  in_stock: z.boolean(),
  visible: z.boolean(),
});
type CatalogRow = z.infer<typeof catalogRowSchema>;

const mandateCardSchema = z.object({ card_id: z.string() });

/** Every check result, so one failure doesn't hide the others. */
const results: { ok: boolean; message: string }[] = [];

function check(ok: boolean, message: string): void {
  results.push({ ok, message });
  console.log(`  ${ok ? "ok" : "FAILED"}: ${message}`);
}

async function count(table: string, filter?: { column: string; value: string; not?: boolean }): Promise<number> {
  let query = db().from(table).select("*", { count: "exact", head: true });
  if (filter) query = filter.not ? query.neq(filter.column, filter.value) : query.eq(filter.column, filter.value);
  const { count: n, error } = await query;
  if (error) throw new Error(`counting ${table} failed (${error.code})`);
  return n ?? 0;
}

/** The demo user's row. Only compared in memory: the email and the secret hash are never printed. */
async function readDemoUser(): Promise<DemoUser | null> {
  const { data, error } = await db()
    .from("users")
    .select("email, mcp_secret_hash, auth_user_id")
    .eq("id", DEMO_USER)
    .maybeSingle();
  if (error) throw new Error(`reading ${DEMO_USER} failed (${error.code})`);
  return data === null ? null : demoUserSchema.parse(data);
}

/**
 * Whether another users row has this email, ignoring case as the link trigger does. A presenter who verifies
 * before user-demo has the address gets a row of their own, and then reset_demo() fails on the unique email.
 * Compared in memory, so no email goes into a query filter or a log.
 */
async function emailTakenByAnotherUser(email: string): Promise<boolean> {
  const { data, error } = await db().from("users").select("id, email").neq("id", DEMO_USER);
  if (error) throw new Error(`checking the demo email failed (${error.code})`);
  const wanted = email.toLowerCase();
  return z
    .array(z.object({ id: z.string(), email: z.string() }))
    .parse(data ?? [])
    .some((u) => u.email.toLowerCase() === wanted);
}

function printDemoAccount(before: DemoUser | null): void {
  if (before === null) {
    console.log(`demo account: ${DEMO_USER} doesn't exist yet; the reset creates it with DEMO_USER_EMAIL`);
    return;
  }
  const secret = before.mcp_secret_hash ? "set" : "not issued";
  const link = before.auth_user_id
    ? "linked"
    : "not linked yet (the presenter signs up with DEMO_USER_EMAIL and confirms it)";
  console.log(`demo account: ${DEMO_USER}, sign-in ${link}, MCP secret ${secret}`);
}

async function activeCardId(): Promise<string | null> {
  const cards = await listCards(DEMO_USER);
  return cards[0]?.id ?? null;
}

async function catalog(table: "products" | "seed_products"): Promise<CatalogRow[]> {
  const { data, error } = await db().from(table).select(CATALOG_COLUMNS);
  if (error) throw new Error(`reading ${table} failed (${error.code})`);
  return z.array(catalogRowSchema).parse(data ?? []);
}

async function printWhatWillBeWiped(): Promise<void> {
  const others = WIPED_TABLES.filter((t) => t !== "purchases" && t !== "standing_orders");
  const [purchasesDemo, purchasesOthers, ordersDemo, ordersOthers, otherCounts, mandate] = await Promise.all([
    count("purchases", { column: "user_id", value: DEMO_USER }),
    count("purchases", { column: "user_id", value: DEMO_USER, not: true }),
    count("standing_orders", { column: "user_id", value: DEMO_USER }),
    count("standing_orders", { column: "user_id", value: DEMO_USER, not: true }),
    Promise.all(others.map((table) => count(table))),
    getActiveMandate(DEMO_USER),
  ]);
  console.log(`purchases:       ${purchasesDemo} for ${DEMO_USER}, ${purchasesOthers} for other users`);
  console.log(`standing orders: ${ordersDemo} for ${DEMO_USER}, ${ordersOthers} for other users`);
  console.log(`also wiped (all users): ${others.map((t, i) => `${t} ${otherCounts[i]}`).join(", ")}`);
  const target = `${DEMO_MANDATE} at ${formatGel(DEMO_LIMIT)} a month on the active card`;
  if (!mandate) console.log(`mandate: none active; the reset creates ${target}`);
  else if (mandate.id === DEMO_MANDATE) {
    console.log(`mandate: ${mandate.id} (now ${formatGel(mandate.monthly_limit)}) is re-signed as ${target}`);
  } else {
    console.log(`mandate: the active mandate ${mandate.id} (${formatGel(mandate.monthly_limit)}) is revoked; replaced by ${target}`);
  }
}

async function checkCatalog(): Promise<void> {
  const [products, seed] = await Promise.all([catalog("products"), catalog("seed_products")]);
  const hidden = (rows: CatalogRow[]) => rows.filter((r) => !r.visible).length;
  console.log(
    `products: ${products.length} (${hidden(products)} hidden); seed_products: ${seed.length} (${hidden(seed)} hidden)`,
  );
  const live = new Map(products.map((p) => [p.id, p]));
  const differing = seed.filter((s) => {
    const p = live.get(s.id);
    return (
      !p ||
      p.price !== s.price ||
      p.delivery_fee !== s.delivery_fee ||
      p.in_stock !== s.in_stock ||
      p.visible !== s.visible
    );
  }).length;
  check(products.length === seed.length, `products has as many rows as seed_products (${seed.length})`);
  check(differing === 0, `products match seed_products on price, delivery, stock and visibility (${differing} differ)`);
}

async function checkMandateAndCard(): Promise<void> {
  const [mandate, budget, cards, mandateRow] = await Promise.all([
    getActiveMandate(DEMO_USER),
    getMandateBudget(DEMO_USER),
    listCards(DEMO_USER),
    db().from("mandates").select("card_id").eq("id", DEMO_MANDATE).maybeSingle(),
  ]);
  check(mandate?.id === DEMO_MANDATE && budget !== null, `${DEMO_MANDATE} is the active mandate`);
  if (mandate && budget) {
    console.log(
      `mandate: ${mandate.id}, limit ${formatGel(budget.monthly_limit)}, spent ${formatGel(budget.spent_this_month)}, ` +
        `remaining ${formatGel(budget.remaining)}, shops ${mandate.allowed_shops.join(" ")}, expires ${mandate.expires_at}`,
    );
    check(budget.remaining === budget.monthly_limit, "the whole monthly limit is available");
  }

  check(cards.length === 1, `${DEMO_USER} has one active card`);
  if (cards[0]) console.log(`card: ${cards[0].provider} ${cards[0].masked_card ?? "(no masked number)"}`);
  if (mandateRow.error) throw new Error(`reading ${DEMO_MANDATE} failed (${mandateRow.error.code})`);
  const cardId = mandateRow.data === null ? null : mandateCardSchema.parse(mandateRow.data).card_id;
  check(cards[0] !== undefined && cardId === cards[0].id, `${DEMO_MANDATE} is signed on the active card`);
}

async function checkWiped(): Promise<void> {
  const counts = await Promise.all(WIPED_TABLES.map((table) => count(table)));
  WIPED_TABLES.forEach((table, i) => check(counts[i] === 0, `${table} is empty (${counts[i]})`));
}

async function checkKept(email: string, before: DemoUser | null, cardBefore: string | null): Promise<void> {
  const [after, cardAfter] = await Promise.all([readDemoUser(), activeCardId()]);
  check(after !== null && after.email === email, `${DEMO_USER} exists with DEMO_USER_EMAIL`);
  check(
    before === null || after?.mcp_secret_hash === before.mcp_secret_hash,
    `MCP secret hash kept (${after?.mcp_secret_hash ? "set" : "not issued"})`,
  );
  check(
    before === null || after?.auth_user_id === before.auth_user_id,
    `sign-in link kept (${after?.auth_user_id ? "linked" : "not linked"})`,
  );
  check(cardBefore === null || cardAfter === cardBefore, "saved card kept");
}

async function main(): Promise<number> {
  const started = performance.now();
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
  const [, before, cardBefore, emailTaken] = await Promise.all([
    printWhatWillBeWiped(),
    readDemoUser(),
    activeCardId(),
    emailTakenByAnotherUser(email),
  ]);

  printDemoAccount(before);
  // Case is ignored, like the link trigger and emailTakenByAnotherUser(): only another address counts as a change.
  if (before !== null && before.email.toLowerCase() !== email.toLowerCase()) {
    console.log(`note: DEMO_USER_EMAIL differs from ${DEMO_USER}'s current email, so the reset would change it.`);
    if (before.auth_user_id !== null) {
      console.error(
        `Refusing: ${DEMO_USER} is already linked to a sign-in, which a new email wouldn't move. ` +
          "Check DEMO_USER_EMAIL in .env. Nothing was changed.",
      );
      return 1;
    }
    if (yes && !newEmail) {
      console.error("Refusing: check DEMO_USER_EMAIL in .env, or add --new-email to change it. Nothing was changed.");
      return 1;
    }
  }
  if (emailTaken) {
    console.error(
      "DEMO_USER_EMAIL already belongs to another user (most likely the presenter verified it before " +
        `${DEMO_USER} had it), so reset_demo() would fail. Nothing was changed.\n` +
        'To recover, follow "If the presenter confirmed first" in the README.',
    );
    return 1;
  }

  if (!yes) {
    console.log("\nDry run: nothing was changed. This wipes test data of EVERY user in this database.");
    console.log("Tell the team (issue #9), then run: npm run reset -- --yes");
    return 0;
  }

  console.log("\nResetting...");
  const rpcStarted = performance.now();
  const { error } = await db().rpc("reset_demo", { p_demo_email: email });
  const rpcMs = performance.now() - rpcStarted;
  if (error) {
    // The message names the failing statement or constraint. Details can quote row values (an email), so never print them.
    console.error(`reset_demo() failed (${error.code}: ${error.message}) after ${rpcMs.toFixed(0)} ms. Nothing was changed.`);
    return 1;
  }
  console.log(`reset_demo(): ${rpcMs.toFixed(0)} ms\n`);

  await checkCatalog();
  await checkMandateAndCard();
  await checkWiped();
  await checkKept(email, before, cardBefore);

  const totalMs = performance.now() - started;
  check(totalMs <= LIMIT_MS, `the whole run took ${totalMs.toFixed(0)} ms (limit ${LIMIT_MS} ms)`);

  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? "\nAll checks passed." : `\n${failed} of ${results.length} checks FAILED.`);
  return failed === 0 ? 0 : 1;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error(`error: ${message}`);
    process.exitCode = 1;
  });
