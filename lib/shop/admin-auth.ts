import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

// Nino (N3): password protection for the price editor (/shop/admin and
// /api/shop/admin). The password is SHOP_ADMIN_PASSWORD in .env. After a correct
// login the browser keeps an httpOnly cookie holding an HMAC derived from the
// password, so changing the password logs everyone out. No password set = locked.

export const ADMIN_COOKIE = "shop_admin";
export const ADMIN_SESSION_SECONDS = 12 * 60 * 60;

function password(): string | null {
  return process.env.SHOP_ADMIN_PASSWORD || null;
}

function safeEqual(a: string, b: string): boolean {
  // Hash first so lengths match and the comparison is constant-time.
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export function adminConfigured(): boolean {
  return password() !== null;
}

export function passwordMatches(given: string): boolean {
  const pw = password();
  return pw !== null && safeEqual(given, pw);
}

/** The cookie value for a logged-in admin, or null if no password is set. */
export function sessionValue(): string | null {
  const pw = password();
  return pw ? createHmac("sha256", pw).update("shop-admin-session-v1").digest("hex") : null;
}

/** True when the request carries a valid admin cookie. Use in pages and routes. */
export async function isAdmin(): Promise<boolean> {
  const expected = sessionValue();
  const given = (await cookies()).get(ADMIN_COOKIE)?.value;
  return expected !== null && given !== undefined && safeEqual(given, expected);
}
