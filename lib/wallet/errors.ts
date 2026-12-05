// Expected wallet failures. Routes turn them into `{ error: code, ...details }` with `status`.

export type WalletErrorCode = "forbidden" | "not_found" | "no_card" | "no_mandate" | "bad_transition";

const STATUS: Record<WalletErrorCode, 403 | 404 | 409> = {
  forbidden: 403,
  not_found: 404,
  no_card: 409,
  no_mandate: 409,
  bad_transition: 409,
};

export class WalletError extends Error {
  readonly status: 403 | 404 | 409;

  constructor(
    readonly code: WalletErrorCode,
    readonly details: Record<string, string> = {},
  ) {
    super(code);
    this.status = STATUS[code];
  }
}

/** Postgres timestamptz as PostgREST returns it, normalised to an ISO string. */
export function toIso(value: string): string {
  return new Date(value).toISOString();
}

/** A date in the future, ISO date or date-time. */
export function isFutureIso(value: string): boolean {
  const time = Date.parse(value);
  return !Number.isNaN(time) && time > Date.now();
}
