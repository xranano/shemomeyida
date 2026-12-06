import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

// Nino (N6): signed, expiring action links for emails. The token carries the
// action, its target (a purchase or standing order id) and an expiry, plus a random jti so each
// link can be used once: the action route inserts the jti into
// used_action_links, and a unique violation means "already used".
// Signed with ACTION_LINK_SECRET (HMAC-SHA256); a forged or edited token fails.

export type LinkAction = "approve_purchase" | "reject_purchase" | "confirm_order" | "cancel_order";

export interface LinkPayload {
  action: LinkAction;
  target_id: string;
  expires_at: number; // unix seconds
  jti: string; // single-use id
}

const DEFAULT_TTL_SECONDS = 24 * 60 * 60;

function secret(): string {
  const s = process.env.ACTION_LINK_SECRET;
  if (!s || s.length < 16) throw new Error("ACTION_LINK_SECRET must be set (16+ characters)");
  return s;
}

export function linksConfigured(): boolean {
  return (process.env.ACTION_LINK_SECRET ?? "").length >= 16;
}

function mac(body: string): string {
  return createHmac("sha256", secret()).update(body).digest("base64url");
}

export function signToken(action: LinkAction, targetId: string, ttlSeconds = DEFAULT_TTL_SECONDS): string {
  const payload: LinkPayload = {
    action,
    target_id: targetId,
    expires_at: Math.floor(Date.now() / 1000) + ttlSeconds,
    jti: randomUUID(),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${mac(body)}`;
}

export type VerifyResult =
  | { ok: true; payload: LinkPayload }
  | { ok: false; error: "malformed" | "bad_signature" | "expired" };

/** Checks signature and expiry. Single use is enforced by the caller (used_action_links). */
export function verifyToken(token: string, now = Date.now()): VerifyResult {
  const [body, sig, extra] = token.split(".");
  if (!body || !sig || extra !== undefined) return { ok: false, error: "malformed" };
  const expected = Buffer.from(mac(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, error: "bad_signature" };
  }
  let payload: LinkPayload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "malformed" };
  }
  if (typeof payload.expires_at !== "number" || payload.expires_at * 1000 <= now) {
    return { ok: false, error: "expired" };
  }
  return { ok: true, payload };
}

/** The full URL an email button opens. */
export function actionUrl(action: LinkAction, targetId: string, ttlSeconds = DEFAULT_TTL_SECONDS): string {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  return `${base}/api/email/action?token=${encodeURIComponent(signToken(action, targetId, ttlSeconds))}`;
}
