// U4 check: a purchase written to the database shows up in the first activity poll after it.
// Usage: `npx tsx --env-file=.env scripts/smoke-activity.ts`
// 1. Calls the route handler in this process for the checks that need no sign-in: no caller -> 401, bad `since` -> 400.
// 2. Measures write-to-feed latency with listActivity() directly, so no sign-in or auth bypass is needed.
// Inserts one `charged` purchase for user-demo in the shared database and deletes it again at the end.

import { db } from "@/lib/db";
import { GET } from "@/app/api/wallet/activity/route";
import { listActivity } from "@/lib/wallet/activity";

const USER = "user-demo";
const LIMIT_MS = 1000;

/** Throws, so the cleanup in main's finally still runs. */
function fail(message: string): never {
  throw new Error(message);
}

async function callRoute(path: string): Promise<{ status: number; text: string }> {
  const res = await GET(new Request("http://local" + path));
  const text = await res.text();
  if (/card_token/i.test(text)) fail("a response mentions card_token");
  return { status: res.status, text };
}

async function main() {
  const anonymous = await callRoute("/api/wallet/activity");
  if (anonymous.status !== 401) fail(`no caller should get 401, got ${anonymous.status}`);
  console.log("route: no caller -> 401");

  const bad = await callRoute("/api/wallet/activity?since=yesterday");
  if (bad.status !== 400) fail(`a bad since should get 400, got ${bad.status}`);
  console.log("route: bad since -> 400");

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
