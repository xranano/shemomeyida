// Ilo (I9a/I9b): every auth limit in one place. The Georgian messages (messages.ts) and the
// sign-up form are built from these numbers, so changing one here can't leave a message wrong.
// No server-only imports: the browser form reads this file too.

export const AUTH_LIMITS = {
  /** New passwords (Supabase's default of 6 is too weak for a payment wallet). */
  minPasswordLength: 8,
  /** bcrypt, which Supabase uses for passwords, only reads the first 72 bytes. */
  maxPasswordLength: 72,
  /** One sign-up or reset email per address in this window. */
  emailResendMs: 60_000,
  /** This many wrong codes for one email locks its code checks... */
  maxWrongCodes: 5,
  /** ...for this long. */
  codeLockMs: 15 * 60_000,
} as const;

export type AuthLimits = { [Key in keyof typeof AUTH_LIMITS]: number };
