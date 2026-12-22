import crypto from "crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "dice_admin_session";

function getSecret(): string {
  return process.env.SESSION_SECRET || "dev-secret-change-me";
}

export function verifyPassword(password: string, storedHash?: string): boolean {
  const hash = storedHash || process.env.ADMIN_PASSWORD_HASH || "";
  if (!hash) {
    // Fallback for initial setup if ADMIN_PASSWORD_HASH is omitted
    return password === "tanaka48";
  }

  const parts = hash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function createSessionToken(username: string): string {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days
  const payload = Buffer.from(JSON.stringify({ u: username, exp })).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): { u: string } | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;

  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data?.u || typeof data.exp !== "number" || Date.now() > data.exp) {
      return null;
    }
    return { u: data.u };
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<{ u: string } | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function getSessionCookieName(): string {
  return COOKIE_NAME;
}
