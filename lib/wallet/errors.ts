// Expected wallet failures. Routes turn them into `{ error: code, message_ka, ...details }` with `status`.

export type WalletErrorCode = "forbidden" | "not_found" | "no_card" | "no_mandate" | "bad_transition";

/** Every error code a wallet route can answer with. */
export type WalletResponseCode = WalletErrorCode | "unauthorized" | "bad_request" | "internal";

/** What the user sees for each code. Same informal register as the rest of the wallet. */
export const MESSAGES_KA: Record<WalletResponseCode, string> = {
  unauthorized: "ჯერ შედი სისტემაში.",
  forbidden: "ამას მხოლოდ შენ აკეთებ საფულიდან. აგენტს ეს უფლება არ აქვს.",
  not_found: "ჩანაწერი ვერ მოიძებნა.",
  no_card: "ჯერ შეინახე ბარათი.",
  no_mandate: "აქტიური მანდატი არ გაქვს. ჯერ ხელი მოაწერე მანდატს.",
  bad_transition: "შეკვეთის ახლანდელ მდგომარეობაში ეს მოქმედება შეუძლებელია.",
  bad_request: "მონაცემები არასწორია. შეამოწმე და სცადე თავიდან.",
  internal: "რაღაც შეცდომა მოხდა. სცადე ცოტა ხანში.",
};

const STATUS: Record<WalletErrorCode, 403 | 404 | 409> = {
  forbidden: 403,
  not_found: 404,
  no_card: 409,
  no_mandate: 409,
  bad_transition: 409,
};

export class WalletError extends Error {
  readonly status: 403 | 404 | 409;
  readonly message_ka: string;

  constructor(
    readonly code: WalletErrorCode,
    readonly details: Record<string, string> = {},
  ) {
    super(code);
    this.status = STATUS[code];
    this.message_ka = MESSAGES_KA[code];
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
