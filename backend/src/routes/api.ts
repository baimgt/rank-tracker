import { Router } from 'express'
import { z } from 'zod'
import { win, loss, special, extra } from '../../../shared/src/effects'
import type { Controller } from '../services/controller'
import { stats, outcome } from '../services/statistics.service'
import { ensure } from '../config'
import {
  cookieHeader,
  isDashboardAuthorized,
  safeEqual,
  signToken,
} from '../middleware/auth'
export type RouteOptions = {
  storage?: 'mongodb' | 'file'
  dashboardPassword?: string | null
  overlayKey?: string | null
  secureCookie?: boolean
}
export function routes(
  live: Controller,
  demo: Controller,
  opts: RouteOptions | 'mongodb' | 'file' = 'file',
) {
  const options: RouteOptions =
    typeof opts === 'string' ? { storage: opts } : opts
  const storage = options.storage ?? 'file'
  const password = options.dashboardPassword ?? null
  const oKey = options.overlayKey ?? null
  const secureCookie = !!options.secureCookie
  const failures = new Map<string, { count: number; resetAt: number }>()
  const r = Router()
  r.get('/health', (_, res) => {
    res.json({
      ok: true,
      storage,
      locked: !!password,
      overlayProtected: !!oKey,
    })
  })
  r.get('/auth/status', (req, res) => {
    const authenticated = isDashboardAuthorized(req, password)
    res.json({
      required: !!password,
      authenticated,
      ...(authenticated && oKey ? { overlayKey: oKey } : {}),
    })
  })
  r.post('/auth/unlock', (req, res) => {
    if (!password) {
      res.json({ ok: true })
      return
    }
    const ip = req.ip || 'local'
    const now = Date.now()
    const rec = failures.get(ip)
    if (rec && rec.resetAt > now && rec.count >= 10) {
      res
        .status(429)
        .json({ error: 'Terlalu banyak percobaan. Tunggu 1 menit.' })
      return
    }
    const parsed = z
      .object({ password: z.string().min(1).max(200) })
      .safeParse(req.body)
    if (!parsed.success || !safeEqual(parsed.data.password, password)) {
      const nextCount = rec && rec.resetAt > now ? rec.count + 1 : 1
      failures.set(ip, { count: nextCount, resetAt: now + 60000 })
      res.status(401).json({ error: 'Password dashboard salah.' })
      return
    }
    failures.delete(ip)
    const token = signToken(password, now)
    res.setHeader('Set-Cookie', cookieHeader(token, secureCookie))
    res.json({ ok: true, token })
  })
  r.post('/auth/lock', (_req, res) => {
    res.setHeader('Set-Cookie', cookieHeader(null, secureCookie))
    res.json({ ok: true })
  })
  r.use(async (req, res) => {
    const c = req.query.mode === 'DEMO' ? demo : live
    const path = req.path.slice(1)
    if (path === 'overlay/snapshot' && req.method === 'GET') {
      if (oKey) {
        const provided = typeof req.query.key === 'string' ? req.query.key : ''
        const ok =
          (!!provided && safeEqual(provided, oKey)) ||
          isDashboardAuthorized(req, password)
        ensure(ok, 'Kunci overlay diperlukan.', 403)
      }
      res.json(c.view())
      return
    }
    ensure(
      req.headers['x-rankcast'] === 'dashboard',
      'Panel lokal diperlukan.',
      403,
    )
    if (!isDashboardAuthorized(req, password)) {
      res.status(401).json({
        error: 'Login dashboard diperlukan.',
        authRequired: true,
      })
      return
    }
    const attachKey = <T extends Record<string, unknown>>(panel: T) =>
      oKey ? { ...panel, overlayKey: oKey } : panel
    if (req.method === 'GET') {
      const p = c.panel(),
        s = p.sessions.find((x) => x.id === req.query.id) ?? p.sessions.at(-1)
      switch (path) {
        case 'status':
          res.json(attachKey(p))
          return
        case 'player':
          res.json(p.player)
          return
        case 'session/current':
          res.json({ session: s, stats: p.stats })
          return
        case 'overlay/settings':
          res.json(p.style)
          return
        case 'matches': {
          const offset = Math.max(0, Number(req.query.offset) || 0)
          res.json(
            s?.matches
              .filter(
                (m) => !req.query.result || outcome(m) === req.query.result,
              )
              .slice(offset, offset + 50) ?? [],
          )
          return
        }
        case 'export': {
          if (req.query.format === 'log') {
            res.json({ logs: p.logs, status: p.status, mode: p.mode })
            return
          }
          ensure(s, 'Belum ada sesi.')
          if (req.query.format === 'csv') {
            res
              .type('csv')
              .send(
                [
                  'at,original,result,level,edited',
                  ...s.matches.map((m) =>
                    [
                      m.at,
                      m.result,
                      outcome(m),
                      m.after,
                      m.audit.length > 0,
                    ].join(','),
                  ),
                ].join('\r\n'),
              )
          } else res.json({ mode: p.mode, session: s, stats: stats(s) })
          return
        }
      }
    }
    if (req.method === 'POST' && path === 'preview/animation') {
      const { kind, n } = z
        .object({
          kind: z.enum(['win', 'loss', ...Object.keys(extra)]),
          n: z.int().min(0).max(999).default(1),
        })
        .parse(req.body)
      res.json(
        kind === 'win'
          ? win(n)
          : kind === 'loss'
            ? loss(n)
            : special(kind as keyof typeof extra),
      )
      return
    }
    if (req.method === 'PATCH' && /^matches\/[^/]+\/correction$/.test(path)) {
      res.json(
        attachKey(
          await c.run('correction', {
            ...req.body,
            id: decodeURIComponent(path.split('/')[1]),
          }),
        ),
      )
      return
    }
    ensure(
      req.method === 'POST' ||
        (req.method === 'PUT' && path === 'overlay/settings'),
      'Rute tidak tersedia.',
      404,
    )
    res.json(attachKey(await c.run(path, req.body)))
  })
  return r
}
