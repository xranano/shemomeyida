// Ilo (I4, I8): the gateway's limits in one place. Messages that name a limit are built from it
// (messages.ts), so changing a number here can't leave a message wrong.

/** Purchase requests per user per rolling window (I8). Counted per server instance. */
export const PURCHASE_RATE_LIMIT = { limit: 5, windowMs: 60_000 } as const;

/** How long the user has to answer an approval request (I4, Q28). */
export const APPROVAL_TTL_MS = 24 * 60 * 60 * 1000;
