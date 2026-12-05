// Walks the wallet routes end to end against a running dev server.
// Usage: ALLOW_DEMO_USER=1 in .env, `npm run dev`, then `npx tsx scripts/smoke-wallet.ts [baseUrl]`.
// Writes to the database for user-demo (it revokes the active mandate); run reset_demo() afterwards.

const base = process.argv[2] ?? "http://localhost:3000";
const DAY = 24 * 60 * 60 * 1000;

async function call(method: string, path: string, expected: number, body?: unknown): Promise<unknown> {
  const res = await fetch(base + path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  console.log(`${method} ${path} -> ${res.status}\n${text}\n`);
  if (res.status !== expected) {
    console.error(`expected ${expected}, got ${res.status}`);
    process.exit(1);
  }
  if (/card_token/i.test(text)) {
    console.error("a response mentions card_token");
    process.exit(1);
  }
  return text ? JSON.parse(text) : null;
}

function idOf(value: unknown): string {
  if (value && typeof value === "object" && "id" in value && typeof value.id === "string") return value.id;
  console.error("response has no id");
  process.exit(1);
}

async function main() {
  await call("GET", "/api/wallet/cards", 200);
  await call("POST", "/api/wallet/mandates", 201, {
    monthly_limit: 100000,
    allowed_shops: ["shop-a", "shop-b"],
    expires_at: new Date(Date.now() + 30 * DAY).toISOString(),
  });
  await call("GET", "/api/wallet/mandates", 200);
  const order = idOf(
    await call("POST", "/api/wallet/orders", 201, {
      description: "smoke test: a new phone up to 2000 GEL",
      model: "SMOKE-TEST",
      max_total: 200000,
      deadline: new Date(Date.now() + 7 * DAY).toISOString(),
    }),
  );
  for (const action of ["confirm", "pause", "resume", "cancel"]) {
    await call("PATCH", "/api/wallet/orders", 200, { id: order, action });
  }
  await call("PATCH", "/api/wallet/orders", 409, { id: order, action: "cancel" });
  console.log("smoke: ok");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
