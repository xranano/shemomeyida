// U4 check: a purchase written to the database shows up in the first activity poll after it.
// Usage: `npx tsx --env-file=.env scripts/smoke-activity.ts` calls the route handler in this process.
// `... smoke-activity.ts http://localhost:3000` calls a running dev server instead (it needs ALLOW_DEMO_USER=1).
// Inserts one `charged` purchase for user-demo in the shared database and deletes it again at the end.

import { db } from "@/lib/db";

const base = process.argv[2];
const USER = "user-demo";
const LIMIT_MS = 1000;

type Poll = { status: number; ms: number; body: { events?: { id: string; kind: string }[]; now?: string } };

async function poll(path: string): Promise<Poll> {
  const started = performance.now();
  let res: Response;
  if (base) {
    res = await fetch(base + path, { cache: "no-store" });
  } else {
    const { GET } = await import("@/app/api/wallet/activity/route");
    res = await GET(new Request("http://local" + path));
  }
  const text = await res.text();
  const ms = performance.now() - started;
  if (/card_token/i.test(text)) fail("a response mentions card_token");
  if (res.status === 200 && res.headers.get("cache-control") !== "no-store") fail("missing Cache-Control: no-store");
  return { status: res.status, ms, body: text ? JSON.parse(text) : {} };
}

/** Throws, so the cleanup in main's finally still runs. */
function fail(message: string): never {
  throw new Error(message);
}

async function main() {
  if (!base) {
    delete process.env.ALLOW_DEMO_USER;
    const anonymous = await poll("/api/wallet/activity");
    if (anonymous.status !== 401) fail(`no caller should get 401, got ${anonymous.status}`);
    console.log("no caller -> 401");
    process.env.ALLOW_DEMO_USER = "1";
  }

  const bad = await poll("/api/wallet/activity?since=yesterday");
  if (bad.status !== 400) fail(`a bad since should get 400, got ${bad.status}`);

  const first = await poll("/api/wallet/activity");
  if (first.status !== 200 || !first.body.now) fail(`first poll -> ${first.status}`);
  console.log(`first poll: ${first.body.events?.length ?? 0} events, ${first.ms.toFixed(0)} ms`);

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
    const next = await poll(`/api/wallet/activity?since=${encodeURIComponent(first.body.now!)}`);
    const latency = performance.now() - written;
    const event = next.body.events?.find((e) => e.id === id);
    if (next.status !== 200) fail(`poll after insert -> ${next.status}`);
    if (!event) fail("the new purchase is not in the first poll after the insert");
    if (event.kind !== "purchase") fail(`expected kind purchase, got ${event.kind}`);
    console.log(`poll after insert: found ${event.kind} in ${next.ms.toFixed(0)} ms; ${latency.toFixed(0)} ms from write to response`);
    if (latency > LIMIT_MS) fail(`took longer than ${LIMIT_MS} ms`);
    console.log("smoke-activity: ok");
  } finally {
    const { error: cleanup } = await db().from("purchases").delete().eq("id", id);
    if (cleanup) console.error(`cleanup failed for purchase ${id} (${cleanup.code})`);
  }
}

main().catch((error: unknown) => {
  console.error(`smoke-activity: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
