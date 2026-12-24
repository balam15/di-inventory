// Server-only crypto helpers. Uses Node's built-in crypto (no extra deps).
//  - Passwords: scrypt with a random per-user salt.
//  - Sessions:  compact HMAC-signed token (stateless; verified against the DB).
//  - Secrets:   AES-256-GCM for config secrets (LDAP/SMTP/S3 credentials) at rest.
import {
  scryptSync, randomBytes, timingSafeEqual,
  createHmac, createCipheriv, createDecipheriv,
} from "crypto";

const SECRET = process.env.APP_SECRET || "";
if (!SECRET || SECRET.length < 16) {
  // Fail loud rather than silently using a weak key.
  console.warn("[crypto] APP_SECRET missing or too short — set a long random APP_SECRET in .env");
}

// ---- passwords -------------------------------------------------------------
export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(pw: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  try {
    const hash = Buffer.from(hashHex, "hex");
    const test = scryptSync(pw, Buffer.from(saltHex, "hex"), hash.length);
    return hash.length === test.length && timingSafeEqual(hash, test);
  } catch {
    return false;
  }
}

// ---- session tokens (stateless, HMAC-signed) -------------------------------
const b64url = (b: Buffer) => b.toString("base64url");
function sign(data: string): string {
  return createHmac("sha256", SECRET).update(data).digest("base64url");
}

export interface SessionPayload { uid: string; iat: number; exp: number }

export function signSession(uid: string, ttlSeconds = 60 * 60 * 12): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = { uid, iat: now, exp: now + ttlSeconds };
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  return `${body}.${sign(body)}`;
}

export function verifySession(token: string | undefined | null): SessionPayload | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = sign(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (!payload.uid || typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// ---- secret encryption (AES-256-GCM) ---------------------------------------
const ENC_PREFIX = "enc:v1:";
function key(): Buffer {
  // Derive a stable 32-byte key from APP_SECRET.
  return scryptSync(SECRET, "di-inventory-config", 32);
}

export function encryptSecret(plain: string): string {
  if (!plain) return "";
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}

export function isEncrypted(v: unknown): boolean {
  return typeof v === "string" && v.startsWith(ENC_PREFIX);
}

export function decryptSecret(stored: string | null | undefined): string {
  if (!stored) return "";
  if (!stored.startsWith(ENC_PREFIX)) return stored; // tolerate legacy plaintext
  try {
    const [ivHex, tagHex, dataHex] = stored.slice(ENC_PREFIX.length).split(":");
    const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}
