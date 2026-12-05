// U4 check: a purchase written to the database shows up in the first activity poll after it.
// Usage: `npm run dev` in another terminal, then `npx tsx --env-file=.env scripts/smoke-activity.ts`
//        [--url <app base URL>]   default: APP_URL from .env, else http://localhost:3000
//        [--skip-route]           only the latency check, when no app is running
// 1. Calls the running app over HTTP for the checks that need no sign-in: no caller -> 401, bad `since` -> 400.
//    (Since I9b the caller can come from the session cookie, which needs a real Next request, so the route
//    handler can't be called in this process any more.)
// 2. Measures write-to-feed latency with listActivity() directly, so no sign-in or auth bypass is needed.
// Inserts one `charged` purchase for user-demo in the shared database and deletes it again at the end.

import { db } from "@/lib/db";
import { listActivity } from "@/lib/wallet/activity";

const USER = "user-demo";
const LIMIT_MS = 1000;
const ROUTE_TIMEOUT_MS = 10_000;

/** Throws, so the cleanup in main's finally still runs. */
function fail(message: string): never {
  throw new Error(message);
}

function appBaseUrl(args: string[]): string {
  const i = args.indexOf("--url");
  if (i !== -1) {
    const value = args[i + 1];
    if (!value || value.startsWith("--")) fail("--url needs a value, for example --url http://localhost:3000");
    return value;
  }
  return process.env.APP_URL || "http://localhost:3000";
}

/** No cookie and no header: an anonymous caller, as a stranger's browser would be. */
async function callRoute(base: string, path: string): Promise<number> {
  let res: Response;
  try {
    res = await fetch(new URL(path, base), { signal: AbortSignal.timeout(ROUTE_TIMEOUT_MS) });
  } catch {
    fail("the app doesn't answer. Start `npm run dev` first, pass --url, or pass --skip-route");
  }
  if (/card_token/i.test(await res.text())) fail("a response mentions card_token");
  return res.status;
}

async function checkRoute(base: string): Promise<void> {
  const anonymous = await callRoute(base, "/api/wallet/activity");
  if (anonymous !== 401) fail(`no caller should get 401, got ${anonymous}`);
  console.log("route (HTTP): no caller -> 401");

  const bad = await callRoute(base, "/api/wallet/activity?since=yesterday");
  if (bad !== 400) fail(`a bad since should get 400, got ${bad}`);
  console.log("route (HTTP): bad since -> 400");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--skip-route")) console.log("route checks SKIPPED (--skip-route): 401 and 400 not checked");
  else await checkRoute(appBaseUrl(args));

  let started = performance.now();
  const first = await listActivity(USER);
  console.log(`first listActivity: ${first.events.length} events, ${(performance.now() - started).toFixed(0)} ms`);

  const { data, error } = await db()
    .from("purchases")
    .insert({
      user_id: USER,
      source: "chat",
      shop_id: "shop-a",
      product_id: "smoke-activity",
      product_name: "U4 smoke test",
      claimed_total: 100,
      charged_total: 100,
      decision: "approved",
      status: "charged",
    })
    .select("id")
    .single();
  if (error || !data) fail(`insert failed (${error?.code ?? "no row"})`);
  const written = performance.now();
  const id = (data as { id: string }).id;

  try {
    started = performance.now();
    const next = await listActivity(USER, { since: first.now });
    const latency = performance.now() - written;
    const event = next.events.find((e) => e.id === id);
    if (!event) fail("the new purchase is not in the first poll after the insert");
    if (event.kind !== "purchase") fail(`expected kind purchase, got ${event.kind}`);
    if (event.total !== 100) fail(`expected total 100, got ${event.total}`);
    if (/card_token/i.test(JSON.stringify(next))) fail("the feed mentions card_token");
    console.log(
      `listActivity after insert: found ${event.kind} in ${(performance.now() - started).toFixed(0)} ms; ` +
        `${latency.toFixed(0)} ms from write to result`,
    );
    if (latency > LIMIT_MS) fail(`took longer than ${LIMIT_MS} ms`);
    console.log("smoke-activity: ok");
  } finally {
    const { error: cleanup } = await db().from("purchases").delete().eq("id", id);
    if (cleanup) console.error(`cleanup failed for purchase ${id} (${cleanup.code})`);
    const { count } = await db()
      .from("purchases")
      .select("id", { count: "exact", head: true })
      .eq("product_id", "smoke-activity");
    console.log(`cleanup: ${count ?? "?"} smoke-activity rows left`);
  }
}

main().catch((error: unknown) => {
  console.error(`smoke-activity: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
