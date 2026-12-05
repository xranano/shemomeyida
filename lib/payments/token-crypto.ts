import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Card tokens at rest: AES-256-GCM with CARD_TOKEN_KEY (32 bytes, base64).
// Stored form: "v1:" + base64(iv | authTag | ciphertext).
// Mock tokens ("mock-...") are not secrets and are stored as they are.

const PREFIX = "v1:";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function loadKey(): Buffer {
  const raw = process.env.CARD_TOKEN_KEY;
  if (!raw) throw new Error("CARD_TOKEN_KEY must be set (32 random bytes, base64)");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("CARD_TOKEN_KEY must decode to exactly 32 bytes");
  return key;
}

function isMockToken(value: string): boolean {
  return value.startsWith("mock-");
}

// The key is loaded only when a real token needs it, so the mock flow works
// without CARD_TOKEN_KEY.
export function encryptToken(plain: string, key?: Buffer): string {
  if (isMockToken(plain)) return plain;
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key ?? loadKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64");
}

/** Throws if the value was not made by encryptToken with this key, or was changed. */
export function decryptToken(stored: string, key?: Buffer): string {
  if (isMockToken(stored)) return stored;
  if (!stored.startsWith(PREFIX)) throw new Error("card token is not in the v1 format");
  const data = Buffer.from(stored.slice(PREFIX.length), "base64");
  if (data.length <= IV_BYTES + TAG_BYTES) throw new Error("card token is too short");
  const decipher = createDecipheriv("aes-256-gcm", key ?? loadKey(), data.subarray(0, IV_BYTES));
  decipher.setAuthTag(data.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  const plain = Buffer.concat([
    decipher.update(data.subarray(IV_BYTES + TAG_BYTES)),
    decipher.final(),
  ]);
  return plain.toString("utf8");
}
