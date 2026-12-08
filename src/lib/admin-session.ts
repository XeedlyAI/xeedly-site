/**
 * Signed admin session token. Edge-safe (Web Crypto only) so the middleware
 * and the Node API routes verify the cookie the same way.
 *
 * Token: `<expiry ms>.<hex HMAC-SHA256 of the expiry>`. The cookie used to be
 * the literal "1", which anyone could set by hand; a token can only be minted
 * by the server after the PIN check.
 *
 * Signing key: ADMIN_SESSION_SECRET when set. Otherwise it is derived from
 * SUPABASE_SERVICE_ROLE_KEY + ADMIN_PIN, so no new env var is required and
 * changing the PIN signs every existing session out. With no key material the
 * check fails closed.
 */

export const ADMIN_COOKIE = "xeedly_admin";
export const ADMIN_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24; // 24 hours

function signingSecret(): string | null {
  const explicit = process.env.ADMIN_SESSION_SECRET;
  if (explicit) return explicit;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const pin = process.env.ADMIN_PIN;
  if (!serviceKey || !pin) return null;
  return `${serviceKey}:${pin}`;
}

async function sign(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Mint a session token. Throws when no signing key is configured. */
export async function createAdminSessionToken(
  now: number = Date.now(),
): Promise<string> {
  const secret = signingSecret();
  if (!secret) {
    throw new Error(
      "Admin session cannot be signed: set ADMIN_SESSION_SECRET, or ADMIN_PIN and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }
  const expiry = String(now + ADMIN_COOKIE_MAX_AGE_SECONDS * 1000);
  return `${expiry}.${await sign(expiry, secret)}`;
}

/** True only for an unexpired token this server signed. */
export async function verifyAdminSessionToken(
  token: string | undefined | null,
  now: number = Date.now(),
): Promise<boolean> {
  if (!token) return false;
  const secret = signingSecret();
  if (!secret) return false;

  const dot = token.indexOf(".");
  if (dot <= 0) return false;
  const expiry = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  if (!/^\d{1,16}$/.test(expiry)) return false;
  if (Number(expiry) <= now) return false;

  return constantTimeEqual(mac, await sign(expiry, secret));
}
