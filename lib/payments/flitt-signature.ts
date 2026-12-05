import { createHash, timingSafeEqual } from "node:crypto";

// Flitt (Fondy-compatible) request and response signatures.
// sha1 of [secret, ...values].join("|"), where values are the non-empty
// parameters sorted by key, leaving out the signature fields themselves.
// https://docs.flitt.com/api/building-signature/

const EXCLUDED = new Set(["signature", "response_signature_string"]);

/** Turns one parameter into its signed form, or null when it is left out. "0" is kept. */
function signedValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  let text: string;
  if (typeof value === "string") text = value;
  else if (typeof value === "number" || typeof value === "boolean") text = String(value);
  else text = JSON.stringify(value);
  return text === "" ? null : text;
}

/** Lowercase hex sha1 signature over `params` with the merchant secret. */
export function sign(params: Record<string, unknown>, secret: string): string {
  const values = Object.keys(params)
    .filter((key) => !EXCLUDED.has(key))
    .sort()
    .map((key) => signedValue(params[key]))
    .filter((value): value is string => value !== null);
  return createHash("sha1").update([secret, ...values].join("|"), "utf8").digest("hex");
}

/** True only if `params.signature` matches. Compared in constant time. */
export function verify(params: Record<string, unknown>, secret: string): boolean {
  const received = params.signature;
  if (typeof received !== "string" || !/^[0-9a-f]{40}$/i.test(received)) return false;
  const expected = Buffer.from(sign(params, secret), "utf8");
  const actual = Buffer.from(received.toLowerCase(), "utf8");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
