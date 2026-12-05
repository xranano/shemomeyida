// Ilo (I3): append-only audit log. Each row stores the hash of the previous row.
export async function appendAudit(event: string, payload: unknown): Promise<void> {
  // TODO(I3): write { seq, event, payload, prev_hash, hash } to audit_log
  void event;
  void payload;
}
