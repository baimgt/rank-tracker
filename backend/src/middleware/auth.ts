import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'

export const COOKIE_NAME = 'rankcast_dash'
export const ADMIN_COOKIE_NAME = 'rankcast_admin'
const USER_TTL_MS = 7 * 24 * 60 * 60 * 1000
const ADMIN_TTL_MS = 12 * 60 * 60 * 1000

const revokedAdminJtis = new Map<string, number>()

function pruneRevoked(now: number) {
  for (const [jti, exp] of revokedAdminJtis.entries()) {
    if (exp <= now) revokedAdminJtis.delete(jti)
  }
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest()
}

export function safeEqual(a: string, b: string) {
  return timingSafeEqual(sha256(a), sha256(b))
}

export function signToken(secret: string, now = Date.now()) {
  const exp = String(now + USER_TTL_MS)
  const sig = createHmac('sha256', secret)
    .update('v1.' + exp)
    .digest('base64url')
  return 'v1.' + exp + '.' + sig
}

export function verifyToken(
  token: string | undefined | null,
  secret: string,
  now = Date.now(),
) {
  if (!token) return false
  const parts = token.split('.')
  if (parts.length !== 3 || parts[0] !== 'v1') return false
  const exp = Number(parts[1])
  if (!Number.isFinite(exp) || exp <= now) return false
  const expected = createHmac('sha256', secret)
    .update('v1.' + parts[1])
    .digest('base64url')
  return safeEqual(parts[2], expected)
}

export function signUserToken(
  userId: string,
  secret: string,
  expiresAtMs: number,
  now = Date.now(),
) {
  const exp = String(Math.min(now + USER_TTL_MS, expiresAtMs))
  const payload = 'v1.u.' + userId + '.' + exp
  const sig = createHmac('sha256', secret).update(payload).digest('base64url')
  return payload + '.' + sig
}

export function verifyUserToken(
  token: string | undefined | null,
  secret: string,
  now = Date.now(),
): string | null {
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 5 || parts[0] !== 'v1' || parts[1] !== 'u') return null
  const [, , userId, expStr, sig] = parts
  const exp = Number(expStr)
  if (!userId || !Number.isFinite(exp) || exp <= now) return null
  const expected = createHmac('sha256', secret)
    .update('v1.u.' + userId + '.' + expStr)
    .digest('base64url')
  return safeEqual(sig, expected) ? userId : null
}

export function signAdminToken(secret: string, now = Date.now()) {
  const jti = randomBytes(12).toString('base64url')
  const exp = String(now + ADMIN_TTL_MS)
  const payload = 'v1.admin.' + jti + '.' + exp
  const sig = createHmac('sha256', secret).update(payload).digest('base64url')
  return payload + '.' + sig
}

export function verifyAdminToken(
  token: string | undefined | null,
  secret: string,
  now = Date.now(),
) {
  if (!token) return false
  const parts = token.split('.')
  if (parts.length !== 5 || parts[0] !== 'v1' || parts[1] !== 'admin')
    return false
  const [, , jti, expStr, sig] = parts
  const exp = Number(expStr)
  if (!jti || !Number.isFinite(exp) || exp <= now) return false
  if (revokedAdminJtis.has(jti)) return false
  const expected = createHmac('sha256', secret)
    .update('v1.admin.' + jti + '.' + expStr)
    .digest('base64url')
  return safeEqual(sig, expected)
}

export function revokeAdminToken(
  token: string | undefined | null,
  secret: string | null,
  now = Date.now(),
) {
  if (!token || !secret) return
  if (!verifyAdminToken(token, secret, now)) return
  const parts = token.split('.')
  const jti = parts[2]
  const exp = Number(parts[3])
  pruneRevoked(now)
  if (jti && Number.isFinite(exp) && exp > now) {
    if (revokedAdminJtis.size > 500) revokedAdminJtis.clear()
    revokedAdminJtis.set(jti, exp)
  }
}

export function parseCookie(header: string | undefined, name: string) {
  if (!header) return undefined
  for (const part of header.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    if (part.slice(0, idx).trim() === name)
      return decodeURIComponent(part.slice(idx + 1).trim())
  }
  return undefined
}

export function extractToken(req: IncomingMessage) {
  const header = req.headers['x-rankcast-auth']
  if (typeof header === 'string' && header.trim()) return header.trim()
  return parseCookie(req.headers.cookie, COOKIE_NAME)
}

export function extractAdminToken(req: IncomingMessage) {
  const header = req.headers['x-rankcast-admin']
  if (typeof header === 'string' && header.trim()) return header.trim()
  return parseCookie(req.headers.cookie, ADMIN_COOKIE_NAME)
}

export function isDashboardAuthorized(
  req: IncomingMessage,
  secret: string | null,
) {
  if (!secret) return true
  return verifyToken(extractToken(req), secret)
}

export function isAdminAuthorized(
  req: IncomingMessage,
  adminSecret: string | null,
) {
  if (!adminSecret) return false
  return verifyAdminToken(extractAdminToken(req), adminSecret)
}

export function cookieHeader(
  token: string | null,
  secure: boolean,
  name = COOKIE_NAME,
  ttlMs = USER_TTL_MS,
) {
  const base =
    name + '=' + (token ? encodeURIComponent(token) : '') + '; Path=/; HttpOnly'
  const age = token ? '; Max-Age=' + Math.floor(ttlMs / 1000) : '; Max-Age=0'
  const sameSite = secure
    ? '; SameSite=None; Secure; Partitioned'
    : '; SameSite=Lax'
  return base + age + sameSite
}

export function adminCookieHeader(token: string | null, secure: boolean) {
  return cookieHeader(token, secure, ADMIN_COOKIE_NAME, ADMIN_TTL_MS)
}
