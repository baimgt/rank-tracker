import { Router, type Request } from 'express'
import { z } from 'zod'
import { win, loss, special, extra } from '../../../shared/src/effects'
import type { Controller } from '../services/controller'
import { stats, outcome } from '../services/statistics.service'
import { ensure } from '../config'
import {
  cookieHeader,
  extractToken,
  isAdminAuthorized,
  safeEqual,
  signToken,
  signUserToken,
  verifyToken,
  verifyUserToken,
} from '../middleware/auth'
import type { TenantManager } from '../services/tenant.service'
import { isUserActive, type UserRecord, type UserStore } from '../services/user.service'

export type RouteOptions = {
  storage?: 'mongodb' | 'file'
  dashboardPassword?: string | null
  overlayKey?: string | null
  secureCookie?: boolean
  authSecret?: string | null
  adminSecret?: string | null
  adminConfigured?: boolean
  users?: UserStore
  tenants?: TenantManager
}

type ResolvedAccess =
  | { ok: true; tenantId: string; kind: 'owner' | 'user'; user?: UserRecord }
  | { ok: false; message: string }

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
  const adminConfigured = !!options.adminConfigured
  const authSecret = options.authSecret ?? password ?? null
  const adminSecret = options.adminSecret ?? null
  const users = options.users
  const tenants = options.tenants
  const required = !!(password || adminConfigured)
  const failures = new Map<string, { count: number; resetAt: number }>()

  function resolveAccess(req: Request): ResolvedAccess {
    const token = extractToken(req)
    if (token && authSecret && users) {
      const userId = verifyUserToken(token, authSecret)
      if (userId) {
        const user = users.findById(userId)
        if (!user) return { ok: false, message: 'Kode akses tidak ditemukan.' }
        if (user.revoked)
          return {
            ok: false,
            message: 'Kode akses telah dinonaktifkan oleh admin.',
          }
        if (!isUserActive(user))
          return {
            ok: false,
            message: 'Kode akses sudah kedaluwarsa. Hubungi admin.',
          }
        return { ok: true, tenantId: user.id, kind: 'user', user }
      }
    }
    if (!required) return { ok: true, tenantId: 'default', kind: 'owner' }
    if (password && verifyToken(token, password))
      return { ok: true, tenantId: 'default', kind: 'owner' }
    if (isAdminAuthorized(req, adminSecret))
      return { ok: true, tenantId: 'default', kind: 'owner' }
    return {
      ok: false,
      message: adminConfigured
        ? 'Masukkan kode akses untuk membuka dashboard.'
        : 'Login dashboard diperlukan.',
    }
  }

  async function resolveController(tenantId: string, isDemo: boolean) {
    if (tenantId === 'default' || !tenants) return isDemo ? demo : live
    const ctrls = await tenants.get(tenantId)
    return isDemo ? ctrls.DEMO : ctrls.LIVE
  }

  const r = Router()
  r.get('/health', (req, res) => {
    const access = resolveAccess(req)
    if (access.ok) {
      res.json({
        ok: true,
        storage,
        locked: required,
        overlayProtected: !!oKey,
        adminEnabled: adminConfigured,
      })
      return
    }
    res.json({ ok: true })
  })
  r.get('/auth/status', (req, res) => {
    const access = resolveAccess(req)
    if (access.ok) {
      res.json({
        required,
        authenticated: true,
        kind: access.kind,
        codeLogin: adminConfigured,
        passwordLogin: !!password,
        ...(access.user
          ? {
              user: {
                name: access.user.name,
                expiresAt: access.user.expiresAt,
              },
              overlayToken: access.user.overlayToken,
            }
          : oKey
            ? { overlayKey: oKey }
            : {}),
      })
      return
    }
    res.json({
      required,
      authenticated: false,
      codeLogin: adminConfigured,
      passwordLogin: !!password,
    })
  })
  r.post('/auth/unlock', (req, res) => {
    if (!required) {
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
      .object({
        code: z.string().trim().min(1).max(200).optional(),
        password: z.string().min(1).max(200).optional(),
      })
      .safeParse(req.body)
    const secretInput = parsed.success
      ? parsed.data.code || parsed.data.password || ''
      : ''
    const recordFailure = () => {
      if (failures.size > 500) {
        for (const [k, v] of failures.entries()) {
          if (v.resetAt <= now) failures.delete(k)
        }
        if (failures.size > 500) failures.clear()
      }
      const nextCount = rec && rec.resetAt > now ? rec.count + 1 : 1
      failures.set(ip, { count: nextCount, resetAt: now + 60000 })
    }
    if (!secretInput) {
      recordFailure()
      res.status(400).json({ error: 'Masukkan kode akses atau password.' })
      return
    }
    if (users && authSecret) {
      const user = users.findByCode(secretInput)
      if (user) {
        if (user.revoked) {
          recordFailure()
          res
            .status(403)
            .json({ error: 'Kode akses telah dinonaktifkan oleh admin.' })
          return
        }
        if (!isUserActive(user, now)) {
          recordFailure()
          res.status(403).json({
            error:
              'Kode akses sudah kedaluwarsa. Hubungi admin untuk perpanjangan.',
          })
          return
        }
        failures.delete(ip)
        const token = signUserToken(
          user.id,
          authSecret,
          Date.parse(user.expiresAt),
          now,
        )
        res.setHeader('Set-Cookie', cookieHeader(token, secureCookie))
        res.json({
          ok: true,
          token,
          kind: 'user',
          user: { name: user.name, expiresAt: user.expiresAt },
          overlayToken: user.overlayToken,
        })
        return
      }
    }
    if (password && safeEqual(secretInput, password)) {
      failures.delete(ip)
      const token = signToken(password, now)
      res.setHeader('Set-Cookie', cookieHeader(token, secureCookie))
      res.json({ ok: true, token, kind: 'owner' })
      return
    }
    recordFailure()
    res.status(401).json({
      error: adminConfigured
        ? 'Kode akses tidak valid.'
        : 'Password dashboard salah.',
    })
  })
  r.post('/auth/lock', (_req, res) => {
    res.setHeader('Set-Cookie', cookieHeader(null, secureCookie))
    res.json({ ok: true })
  })
  r.use(async (req, res) => {
    const isDemo = req.query.mode === 'DEMO'
    const path = req.path.slice(1)
    if (path === 'overlay/snapshot' && req.method === 'GET') {
      const uToken = typeof req.query.u === 'string' ? req.query.u.trim() : ''
      if (uToken) {
        const user = users?.findByOverlayToken(uToken)
        ensure(
          user && isUserActive(user),
          'Overlay tidak aktif atau kode akses kedaluwarsa.',
          403,
        )
        const c = await resolveController(user.id, isDemo)
        res.json(c.view())
        return
      }
      if (oKey || required) {
        const provided = typeof req.query.key === 'string' ? req.query.key : ''
        const access = resolveAccess(req)
        const ok =
          (!!oKey && !!provided && safeEqual(provided, oKey)) ||
          (access.ok && access.tenantId === 'default')
        ensure(ok, 'Kunci overlay diperlukan.', 403)
      }
      res.json((isDemo ? demo : live).view())
      return
    }
    ensure(
      req.headers['x-rankcast'] === 'dashboard',
      'Panel lokal diperlukan.',
      403,
    )
    const access = resolveAccess(req)
    if (!access.ok) {
      res.status(401).json({
        error: access.message,
        authRequired: true,
      })
      return
    }
    const c = await resolveController(access.tenantId, isDemo)
    const attachMeta = <T extends Record<string, unknown>>(panel: T) =>
      access.user
        ? { ...panel, overlayToken: access.user.overlayToken }
        : oKey
          ? { ...panel, overlayKey: oKey }
          : panel
    if (req.method === 'GET') {
      const p = c.panel(),
        s = p.sessions.find((x) => x.id === req.query.id) ?? p.sessions.at(-1)
      switch (path) {
        case 'status':
          res.json(attachMeta(p))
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
        attachMeta(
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
    res.json(attachMeta(await c.run(path, req.body)))
  })
  return r
}
