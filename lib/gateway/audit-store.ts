import { db } from "@/lib/db";
import type { AuditEvent, AuditPayload } from "./audit-hash";

// What we write. seq is left to the database.
export interface NewAuditRow {
  event: AuditEvent;
  payload: AuditPayload;
  prev_hash: string | null;
  hash: string;
  created_at: string;
}

// What we read back.
export interface StoredAuditRow extends Omit<NewAuditRow, "event"> {
  seq: number;
  // A string, not AuditEvent: rows in the table may come from older code.
  event: string;
}

// Where audit rows live. The gateway depends on this, not on Supabase,
// so tests can use the in-memory store below.
export interface AuditStore {
  lastRow(): Promise<{ hash: string } | null>;
  insert(row: NewAuditRow): Promise<void>;
  /** Every row, oldest first (by seq). */
  allRows(): Promise<StoredAuditRow[]>;
}

const AUDIT_COLUMNS = "seq, event, payload, prev_hash, hash, created_at";
// Supabase returns at most 1000 rows per request, so we read the table page by page.
const ROWS_PER_PAGE = 1000;

export function supabaseAuditStore(): AuditStore {
  return {
    async lastRow() {
      const { data, error } = await db()
        .from("audit_log")
        .select("hash")
        .order("seq", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(`audit_log read failed: ${error.message}`);
      return data;
    },

    async insert(row) {
      const { error } = await db().from("audit_log").insert(row);
      if (error) throw new Error(`audit_log insert failed: ${error.message}`);
    },

    async allRows() {
      const rows: StoredAuditRow[] = [];
      for (let from = 0; ; from += ROWS_PER_PAGE) {
        const { data, error } = await db()
          .from("audit_log")
          .select(AUDIT_COLUMNS)
          .order("seq", { ascending: true })
          .range(from, from + ROWS_PER_PAGE - 1);
        if (error) throw new Error(`audit_log read failed: ${error.message}`);
        // Mutating a local array we own; nothing else sees it until we return.
        rows.push(...(data as StoredAuditRow[]));
        if (data.length < ROWS_PER_PAGE) return rows;
      }
    },
  };
}

/**
 * In-memory store for tests. Pass rows to start from an existing (possibly tampered) log.
 * Every call awaits once, like a real database would, so concurrent appends can interleave.
 */
export function createMemoryAuditStore(initialRows: StoredAuditRow[] = []): AuditStore {
  let rows = [...initialRows];
  let nextSeq = rows.reduce((highest, row) => Math.max(highest, row.seq), 0) + 1;

  return {
    async lastRow() {
      await Promise.resolve();
      const last = rows.at(-1);
      return last ? { hash: last.hash } : null;
    },

    async insert(row) {
      await Promise.resolve();
      rows = [...rows, { ...row, seq: nextSeq }];
      nextSeq += 1;
    },

    async allRows() {
      await Promise.resolve();
      return rows.map((row) => ({ ...row }));
    },
  };
}
