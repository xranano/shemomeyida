import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { REASON_MESSAGES } from "@/lib/gateway/messages";
import { trapsSql } from "../../redteam/traps-sql";

// The database keeps its own copies of two things the code defines. These tests fail when they drift.

function migration(name: string): string {
  return readFileSync(join(process.cwd(), "supabase", "migrations", name), "utf8").replaceAll("\r\n", "\n");
}

test("the purchases.reason check allows exactly the ReasonCode values", () => {
  const sql = migration("20261206000100_purchases_reason_codes.sql");
  const check = /add constraint purchases_reason_check check \(reason in \(([^)]*)\)\)/.exec(sql);
  assert.ok(check, "the migration adds purchases_reason_check");
  const allowed = [...check[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(allowed, Object.keys(REASON_MESSAGES).sort());
});

test("the trap listings migration matches redteam/traps.ts", () => {
  const sql = migration("20261206000200_trap_listings.sql");
  assert.ok(sql.includes(trapsSql()), "re-run `npx tsx redteam/traps-sql.ts` and copy its output into a new migration");
});

test("every trap listing starts hidden", () => {
  const rows = migration("20261206000200_trap_listings.sql").split("\n").filter((line) => line.startsWith("  ('trap-"));
  assert.equal(rows.length, 8, "four traps, each in seed_products and products");
  for (const row of rows) assert.ok(row.endsWith(", false),") || row.endsWith(", false)"), row);
});
