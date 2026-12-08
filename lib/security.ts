import crypto from "node:crypto";
import type { Vault } from "./schemas";

/** Hashing, signed tokens and the admin vault. Server-only. */

function secret() {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("Set SESSION_SECRET (at least 32 random characters)");
  return "dev-only-session-secret-change-me-0123456789";
}

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url");

/** HMAC-signed, expiring token: payload.signature */
export function signToken(payload: object, ttlSec: number) {
  const body = b64u(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSec }));
  return `${body}.${b64u(crypto.createHmac("sha256", secret()).update(body).digest())}`;
}
export function verifyToken<T>(token: string | undefined): (T & { exp: number }) | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const want = crypto.createHmac("sha256", secret()).update(body).digest();
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp > Date.now() / 1000 ? p : null;
  } catch {
    return null;
  }
}

/** scrypt hash: salt$hash */
export function hashSecret(value: string) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString("base64")}$${crypto.scryptSync(value, salt, 32).toString("base64")}`;
}
export function checkSecret(value: string, stored: string) {
  const [salt, hash] = stored.split("$");
  if (!salt || !hash) return false;
  const got = crypto.scryptSync(value, Buffer.from(salt, "base64"), 32);
  const want = Buffer.from(hash, "base64");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I
export function newAccessCode() {
  const pick = () => Array.from(crypto.randomBytes(4), (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `PAW-${pick()}-${pick()}`;
}
export const normaliseCode = (c: string) => c.trim().toUpperCase().replace(/\s+/g, "");
export const sixDigits = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");

// ---- Admin vault
// An RSA key pair. The public key seals every org access code when it is issued (no password needed).
// The private key is encrypted with a key derived from the master admin password, so a sealed code can only be
// revealed by someone who types that password. A database leak alone reveals nothing.

function passwordKey(password: string, salt: Buffer) {
  return crypto.scryptSync(password, salt, 32, { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}
function encryptWithPassword(plain: string, password: string) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", passwordKey(password, salt), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [salt, iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
function decryptWithPassword(blob: string, password: string) {
  const [salt, iv, tag, enc] = blob.split(".").map((x) => Buffer.from(x, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", passwordKey(password, salt), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
}

export function createVault(password: string): Vault {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  return { id: "vault", passwordHash: hashSecret(password), publicKey, encPrivateKey: encryptWithPassword(privateKey, password), createdAt: new Date().toISOString() };
}

export function changeVaultPassword(v: Vault, oldPw: string, newPw: string): Vault {
  const pk = decryptWithPassword(v.encPrivateKey, oldPw);
  return { ...v, passwordHash: hashSecret(newPw), encPrivateKey: encryptWithPassword(pk, newPw), failedAttempts: 0, lockedUntil: undefined };
}

export function sealCode(v: Vault | undefined, code: string) {
  if (!v) return undefined;
  return crypto.publicEncrypt({ key: v.publicKey, oaepHash: "sha256" }, Buffer.from(code)).toString("base64");
}

export function openCode(v: Vault, password: string, sealed: string) {
  const pk = decryptWithPassword(v.encPrivateKey, password);
  return crypto.privateDecrypt({ key: pk, oaepHash: "sha256" }, Buffer.from(sealed, "base64")).toString("utf8");
}

/** Shared lockout rule: 5 wrong tries locks for 15 minutes. Mutates the record. */
export function registerFailure(rec: { failedAttempts?: number; lockedUntil?: string }) {
  rec.failedAttempts = (rec.failedAttempts ?? 0) + 1;
  if (rec.failedAttempts >= 5) {
    rec.lockedUntil = new Date(Date.now() + 15 * 60_000).toISOString();
    rec.failedAttempts = 0;
  }
}
export const isLocked = (rec: { lockedUntil?: string }) => !!rec.lockedUntil && Date.parse(rec.lockedUntil) > Date.now();

/** Name key used for the blacklist: case, spacing, punctuation and "(demo)" don't matter. */
export const nameKey = (name: string) => name.toLowerCase().replace(/\(demo\)/g, "").replace(/[^a-z0-9]+/g, "");
