// Ilo (I3): append-only, tamper-evident audit log.
// Each row stores the hash of the row before it, so editing or removing a row breaks the chain,
// and verifyAuditChain() finds where. The database also refuses UPDATE and DELETE on audit_log.
import { hashAuditRow, type AuditEvent, type AuditPayload } from "./audit-hash";
import { supabaseAuditStore, type AuditStore, type StoredAuditRow } from "./audit-store";

export type { AuditEvent, AuditPayload } from "./audit-hash";

// Appends from this server process run one at a time, so two of them can't read the same
// last hash and fork the chain. This does not cover two server instances writing at once;
// we accept that for the demo. The real fix is an SQL function append_audit(event, payload)
// that locks the table and inserts in one step (to be requested from Ujera, the DB owner).
let appendQueue: Promise<unknown> = Promise.resolve();

/**
 * Adds one row to the audit log.
 *
 * Never throws: a failed audit write must not fail the purchase. A failure is logged
 * as "[audit] append_failed" and reported by returning false.
 *
 * @param payload - Only ids, codes and amounts. Never card tokens, secrets, emails or free text.
 * @returns true when the row was written, false when storage failed
 */
export function appendAudit(
  event: AuditEvent,
  payload: AuditPayload,
  store: AuditStore = supabaseAuditStore(),
): Promise<boolean> {
  const appended = appendQueue.then(() => appendNow(event, payload, store));
  appendQueue = appended;
  return appended;
}

async function appendNow(event: AuditEvent, payload: AuditPayload, store: AuditStore): Promise<boolean> {
  try {
    const lastRow = await store.lastRow();
    const prev_hash = lastRow?.hash ?? null;
    const created_at = new Date().toISOString();
    const hash = hashAuditRow({ event, payload, prev_hash, created_at });
    await store.insert({ event, payload, prev_hash, hash, created_at });
    return true;
  } catch {
    // Only the event name: the error or payload could carry data we don't want in logs.
    console.error("[audit] append_failed", { event });
    return false;
  }
}

export type AuditChainProblem = "hash_mismatch" | "broken_link" | "first_row_has_prev_hash";

export type AuditChainResult =
  | { ok: true; rows: number }
  | { ok: false; rows: number; brokenAtSeq: number; problem: AuditChainProblem };

/**
 * Walks the whole log oldest first and checks every link and every hash.
 * Rows are linked by prev_hash, not by seq: seq keeps counting after the demo reset.
 * Throws if the store can't be read.
 */
export async function verifyAuditChain(store: AuditStore = supabaseAuditStore()): Promise<AuditChainResult> {
  const rows = await store.allRows();

  for (const [index, row] of rows.entries()) {
    const problem = findRowProblem(row, index === 0 ? null : rows[index - 1]);
    if (problem) {
      return { ok: false, rows: rows.length, brokenAtSeq: row.seq, problem };
    }
  }
  return { ok: true, rows: rows.length };
}

function findRowProblem(row: StoredAuditRow, previousRow: StoredAuditRow | null): AuditChainProblem | null {
  if (previousRow === null && row.prev_hash !== null) return "first_row_has_prev_hash";
  if (previousRow !== null && row.prev_hash !== previousRow.hash) return "broken_link";
  if (hashAuditRow(row) !== row.hash) return "hash_mismatch";
  return null;
}
