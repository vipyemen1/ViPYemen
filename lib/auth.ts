/**
 * Session authentication for API routes — HS256 JWT + optional Redis session.
 *
 * - No third-party auth package, no browser bundle impact: Web Crypto only.
 * - `JWT_SECRET` must be at least 32 characters; otherwise every verification
 *   fails closed instead of accepting an unsigned token.
 * - Sessions live in Redis with a TTL, so logout and revocation are immediate;
 *   a Redis outage degrades to stateless JWT verification (still signed).
 */
import { env, logError } from "./env.ts";
import { command, getJson, setJson } from "./redis.ts";

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;
const SESSION_PREFIX = "session:";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface SessionPayload extends Record<string, unknown> {
  sub: string;
  iat: number;
  exp: number;
}

export interface ApiRequestLike {
  headers: Record<string, string | string[] | undefined> | undefined;
}

function secret(): string {
  const value = env("JWT_SECRET", "AUTH_JWT_SECRET");
  if (value.length < 32) {
    logError("auth", "JWT_SECRET missing or shorter than 32 characters — refusing to verify");
    return "";
  }
  return value;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  // ArrayBuffer-backed on purpose: Web Crypto's BufferSource does not accept
  // SharedArrayBuffer-backed views.
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function hmacKey(signingSecret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(signingSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/** Sign a session JWT; `ttlSeconds` defaults to one week. */
export async function signSession(
  claims: Record<string, unknown> & { sub: string },
  ttlSeconds = SESSION_TTL_SECONDS
): Promise<string | null> {
  const signingSecret = secret();
  if (!signingSecret) return null;

  const issuedAt = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    ...claims,
    sub: claims.sub,
    iat: issuedAt,
    exp: issuedAt + Math.max(60, Math.floor(ttlSeconds)),
  };
  const header = base64UrlEncode(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = base64UrlEncode(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(signingSecret),
    encoder.encode(`${header}.${body}`)
  );
  return `${header}.${body}.${base64UrlEncode(new Uint8Array(signature))}`;
}

/** Verify a session JWT (signature, expiry, shape). */
export async function verifySession(token: string): Promise<SessionPayload | null> {
  const signingSecret = secret();
  if (!signingSecret || !token) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;

  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(signingSecret),
      base64UrlDecode(signature),
      encoder.encode(`${header}.${body}`)
    );
    if (!valid) return null;

    const parsed = JSON.parse(decoder.decode(base64UrlDecode(body))) as SessionPayload;
    if (typeof parsed?.sub !== "string" || typeof parsed?.exp !== "number") return null;
    if (parsed.exp * 1000 <= Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Bearer token from a request (empty when absent). */
export function bearerToken(req: ApiRequestLike): string {
  const raw = req.headers?.authorization ?? req.headers?.Authorization;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const match = /^Bearer\s+(.+)$/i.exec((value ?? "").trim());
  return match ? match[1].trim() : "";
}

/** Resolve the session for a request, or null when unauthenticated. */
export async function requireSession(req: ApiRequestLike): Promise<SessionPayload | null> {
  const token = bearerToken(req);
  if (!token) return null;
  const payload = await verifySession(token);
  if (!payload) return null;

  // Revoked sessions are removed on logout; when Redis is down we trust the
  // signature rather than locking every user out.
  const revoked = await getJson<{ revoked: true }>(`${SESSION_PREFIX}revoked:${payload.sub}`);
  return revoked ? null : payload;
}

/** Store the session server-side (TTL enforced). */
export async function saveSession(payload: SessionPayload, ttlSeconds = SESSION_TTL_SECONDS): Promise<void> {
  await setJson(`${SESSION_PREFIX}${payload.sub}`, payload, ttlSeconds);
}

/** Revoke a session immediately (logout / password change). */
export async function revokeSession(subject: string): Promise<void> {
  await command("DEL", `${SESSION_PREFIX}${subject}`);
  await setJson(`${SESSION_PREFIX}revoked:${subject}`, { revoked: true }, SESSION_TTL_SECONDS);
}
