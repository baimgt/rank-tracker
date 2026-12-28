import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
export const COOKIE_NAME = 'rankcast_dash'
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000
function sha256(value: string) {
  return createHash('sha256').update(value).digest()
}
export function safeEqual(a: string, b: string) {
  return timingSafeEqual(sha256(a), sha256(b))
}
export function signToken(secret: string, now = Date.now()) {
  const exp = String(now + TOKEN_TTL_MS)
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
export function isDashboardAuthorized(
  req: IncomingMessage,
  secret: string | null,
) {
  if (!secret) return true
  return verifyToken(extractToken(req), secret)
}
export function cookieHeader(token: string | null, secure: boolean) {
  const base =
    COOKIE_NAME +
    '=' +
    (token ? encodeURIComponent(token) : '') +
    '; Path=/; HttpOnly'
  const age = token
    ? '; Max-Age=' + Math.floor(TOKEN_TTL_MS / 1000)
    : '; Max-Age=0'
  const sameSite = secure
    ? '; SameSite=None; Secure; Partitioned'
    : '; SameSite=Lax'
  return base + age + sameSite
}
