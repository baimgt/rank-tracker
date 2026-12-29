import { Router } from 'express'
import { z } from 'zod'
import {
  adminCookieHeader,
  extractAdminToken,
  isAdminAuthorized,
  revokeAdminToken,
  safeEqual,
  signAdminToken,
} from '../middleware/auth'
import { verifyTotp } from '../middleware/totp'
import type { TenantManager } from '../services/tenant.service'
import { userStatus, type UserStore } from '../services/user.service'

export type AdminRouteOptions = {
  email: string | null
  password: string | null
  mfaSecret: string | null
  adminSecret: string | null
  secureCookie: boolean
  users: UserStore
  tenants?: TenantManager
  disconnectTenant?: (tenantId: string) => void
}

export function adminRoutes(opts: AdminRouteOptions) {
  const configured = !!(
    opts.email &&
    opts.password &&
    opts.mfaSecret &&
    opts.adminSecret
  )
  const failures = new Map<string, { count: number; resetAt: number }>()
  let globalFailures = { count: 0, resetAt: 0 }
  let lastMfaStep = -1
  const r = Router()

  r.get('/status', (req, res) => {
    res.json({
      configured,
      authenticated: configured && isAdminAuthorized(req, opts.adminSecret),
    })
  })

  r.post('/login', (req, res) => {
    if (!configured) {
      res.status(503).json({
        error:
          'Admin belum dikonfigurasi. Isi ADMIN_EMAIL, ADMIN_PASSWORD, dan ADMIN_MFA_SECRET di .env server.',
      })
      return
    }
    const ip = req.ip || 'local'
    const now = Date.now()
    if (globalFailures.resetAt > now && globalFailures.count >= 15) {
      res.status(429).json({
        error:
          'Login admin sementara dikunci karena terlalu banyak percobaan gagal. Tunggu 10 menit.',
      })
      return
    }
    const rec = failures.get(ip)
    if (rec && rec.resetAt > now && rec.count >= 5) {
      res
        .status(429)
        .json({ error: 'Terlalu banyak percobaan login admin. Tunggu 5 menit.' })
      return
    }
    const parsed = z
      .object({
        email: z.string().trim().min(3).max(160),
        password: z.string().min(1).max(200),
        mfaCode: z.string().trim().min(6).max(12),
      })
      .safeParse(req.body)
    const recordFailure = () => {
      if (failures.size > 500) {
        for (const [k, v] of failures.entries()) {
          if (v.resetAt <= now) failures.delete(k)
        }
        if (failures.size > 500) failures.clear()
      }
      const nextCount = rec && rec.resetAt > now ? rec.count + 1 : 1
      failures.set(ip, { count: nextCount, resetAt: now + 5 * 60 * 1000 })
      globalFailures = {
        count: globalFailures.resetAt > now ? globalFailures.count + 1 : 1,
        resetAt:
          globalFailures.resetAt > now
            ? globalFailures.resetAt
            : now + 10 * 60 * 1000,
      }
    }
    if (!parsed.success) {
      recordFailure()
      res
        .status(400)
        .json({ error: 'Email, password, dan kode MFA 6 digit wajib diisi.' })
      return
    }
    const emailOk = safeEqual(parsed.data.email.toLowerCase(), opts.email!)
    const passOk = safeEqual(parsed.data.password, opts.password!)
    const step = verifyTotp(parsed.data.mfaCode, opts.mfaSecret!, now)
    if (!emailOk || !passOk || step === null || step <= lastMfaStep) {
      recordFailure()
      res
        .status(401)
        .json({ error: 'Email, password, atau kode MFA tidak valid.' })
      return
    }
    lastMfaStep = step
    failures.delete(ip)
    globalFailures = { count: 0, resetAt: 0 }
    const token = signAdminToken(opts.adminSecret!, now)
    res.setHeader('Set-Cookie', adminCookieHeader(token, opts.secureCookie))
    res.json({ ok: true, token })
  })

  r.post('/logout', (req, res) => {
    revokeAdminToken(extractAdminToken(req), opts.adminSecret)
    res.setHeader('Set-Cookie', adminCookieHeader(null, opts.secureCookie))
    res.json({ ok: true })
  })

  r.use((req, res, next) => {
    if (req.headers['x-rankcast'] !== 'admin') {
      res.status(403).json({ error: 'Akses panel admin diperlukan.' })
      return
    }
    if (!configured || !isAdminAuthorized(req, opts.adminSecret)) {
      res
        .status(401)
        .json({ error: 'Akses admin diperlukan.', adminAuthRequired: true })
      return
    }
    next()
  })

  r.get('/users', async (_req, res) => {
    const now = Date.now()
    const list = opts.users.list()
    const rows = await Promise.all(
      list.map(async (u) => {
        const st = userStatus(u, now)
        const daysLeft = Math.max(
          0,
          Math.ceil((Date.parse(u.expiresAt) - now) / 86400000),
        )
        const summary = opts.tenants ? await opts.tenants.summary(u.id) : null
        return { ...u, status: st, daysLeft, summary }
      }),
    )
    res.json({ users: rows })
  })

  r.post('/users', async (req, res) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(80),
        months: z.coerce.number().int().min(1).max(60),
        note: z.string().trim().max(200).optional(),
      })
      .safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({
        error: 'Nama wajib diisi dan durasi harus antara 1 sampai 60 bulan.',
      })
      return
    }
    const created = await opts.users.create(parsed.data)
    res.status(201).json({
      user: {
        ...created,
        status: userStatus(created),
        daysLeft: Math.max(
          0,
          Math.ceil((Date.parse(created.expiresAt) - Date.now()) / 86400000),
        ),
        summary: null,
      },
    })
  })

  r.post('/users/:id/extend', async (req, res) => {
    const parsed = z
      .object({ months: z.coerce.number().int().min(1).max(60) })
      .safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: 'Durasi perpanjangan harus 1–60 bulan.' })
      return
    }
    const updated = await opts.users.extend(req.params.id, parsed.data.months)
    if (!updated) {
      res.status(404).json({ error: 'User tidak ditemukan.' })
      return
    }
    res.json({ user: { ...updated, status: userStatus(updated) } })
  })

  r.patch('/users/:id', async (req, res) => {
    const parsed = z
      .object({
        revoked: z.boolean().optional(),
        name: z.string().trim().min(1).max(80).optional(),
        note: z.string().trim().max(200).optional(),
      })
      .safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json({ error: 'Format pembaruan user tidak valid.' })
      return
    }
    const updated = await opts.users.update(req.params.id, parsed.data)
    if (!updated) {
      res.status(404).json({ error: 'User tidak ditemukan.' })
      return
    }
    if (updated.revoked) {
      opts.tenants?.drop(updated.id)
      opts.disconnectTenant?.(updated.id)
    }
    res.json({ user: { ...updated, status: userStatus(updated) } })
  })

  r.delete('/users/:id', async (req, res) => {
    const ok = await opts.users.remove(req.params.id)
    if (!ok) {
      res.status(404).json({ error: 'User tidak ditemukan.' })
      return
    }
    opts.disconnectTenant?.(req.params.id)
    await opts.tenants?.remove(req.params.id)
    res.json({ ok: true })
  })

  return r
}
