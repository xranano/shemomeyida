import { createHash } from "node:crypto";

export type AuditEvent =
  | "decision"
  | "charge_succeeded"
  | "charge_failed"
  | "shop_order_placed"
  | "shop_order_failed"
  | "approval_requested"
  | "approval_approved"
  | "approval_rejected"
  | "rate_limited";

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/**
 * Audit payload: a plain JSON object holding only ids, codes and amounts.
 * Never put card tokens, secrets, emails or free text in it: the log can't be edited later.
 */
export type AuditPayload = { [key: string]: JsonValue };

/**
 * JSON with object keys sorted at every level, so the same data always gives the same text.
 * Postgres jsonb does not keep key order, so without this a re-read row would hash differently.
 * Arrays keep their order.
 */
export function canonicalJson(value: JsonValue): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const sortedEntries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
    return `{${sortedEntries.join(",")}}`;
  }
  return JSON.stringify(value);
}

interface HashableAuditRow {
  event: string;
  payload: AuditPayload;
  prev_hash: string | null;
  created_at: string;
}

/** sha256 hex of: previous hash (or "") + "\n" + canonical JSON of { event, payload, created_at }. */
export function hashAuditRow(row: HashableAuditRow): string {
  // The database hands timestamps back as "2026-12-05 10:00:00.123+00", not ISO,
  // so both writer and verifier hash the same ISO form.
  const createdAtIso = new Date(row.created_at).toISOString();
  const body = canonicalJson({ event: row.event, payload: row.payload, created_at: createdAtIso });
  return createHash("sha256")
    .update(`${row.prev_hash ?? ""}\n${body}`)
    .digest("hex");
}
