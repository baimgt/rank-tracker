import type { RequestHandler } from 'express'
import { host, isHfSpace, port, Problem, publicOrigins } from '../config'
const localHosts = ['127.0.0.1', 'localhost'].flatMap((h) => [
  h + ':' + port,
  h + ':5173',
])
const originByHost = new Map<string, string>([
  ...localHosts.map((h) => [h, 'http://' + h] as const),
  ...publicOrigins.map((u) => [u.host, u.origin] as const),
])
const allowedOrigins = new Set(originByHost.values())
const connectExtra = publicOrigins
  .flatMap((u) => [
    u.origin,
    (u.protocol === 'https:' ? 'wss://' : 'ws://') + u.host,
  ])
  .join(' ')
const frameAncestors = isHfSpace
  ? "'self' https://huggingface.co"
  : "'none'"
const csp =
  "default-src 'self'; connect-src 'self' ws://127.0.0.1:* ws://localhost:*" +
  (connectExtra ? ' ' + connectExtra : '') +
  "; style-src 'self' 'unsafe-inline'; media-src 'self' data: blob:; img-src 'self' data:; frame-ancestors " +
  frameAncestors
export const allowed = (origin?: string) =>
  !!origin && allowedOrigins.has(origin)
export const local: RequestHandler = (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Content-Security-Policy', csp)
  const reqHost = req.headers.host || ''
  if (
    req.method === 'GET' &&
    (req.path === '/api/health' ||
      (host === '0.0.0.0' && req.path === '/' && !originByHost.has(reqHost)))
  )
    return next()
  const expectedOrigin = originByHost.get(reqHost)
  if (!expectedOrigin)
    return next(
      new Problem(
        publicOrigins.length
          ? 'Host tidak diizinkan. Periksa PUBLIC_ORIGIN.'
          : 'Host lokal diperlukan.',
        403,
      ),
    )
  if (
    req.method !== 'GET' &&
    (!allowed(req.headers.origin) ||
      req.headers.origin !== expectedOrigin ||
      !req.is('application/json') ||
      req.headers['x-rankcast'] !== 'dashboard')
  )
    return next(new Problem('Akses ditolak.', 403))
  next()
}
