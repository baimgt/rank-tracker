import { Server } from 'socket.io'
import type { Server as Http } from 'node:http'
import type { Snapshot, Mode, Cue } from '../../../shared/src/types'
import {
  adminConfigured,
  adminSecret,
  authSecret,
  dashboardPassword,
  effectiveOverlayKey,
} from '../config'
import { allowed } from '../middleware/local'
import {
  ADMIN_COOKIE_NAME,
  COOKIE_NAME,
  parseCookie,
  safeEqual,
  verifyAdminToken,
  verifyToken,
  verifyUserToken,
} from '../middleware/auth'
import { isUserActive, type UserStore } from '../services/user.service'

export type SocketControl = {
  emit(tenantId: string, s: Snapshot, cue?: Cue): void
  disconnectTenant(tenantId: string): void
}

export function sockets(
  server: Http,
  resolveSnapshot: (tenantId: string, mode: Mode) => Promise<Snapshot>,
  users?: UserStore,
): SocketControl {
  const io = new Server(server, {
    allowRequest: (req, done) => done(null, allowed(req.headers.origin)),
    maxHttpBufferSize: 2048,
  })
  const authRequired = !!(
    dashboardPassword ||
    adminConfigured ||
    effectiveOverlayKey
  )
  for (const mode of ['LIVE', 'DEMO'] as const) {
    const ns = io.of('/' + mode)
    ns.use((socket, next) => {
      const auth = socket.handshake.auth as
        | { key?: unknown; token?: unknown; adminToken?: unknown; u?: unknown }
        | undefined

      // 1. Per-user overlay URL token (?u=...)
      const uToken = typeof auth?.u === 'string' ? auth.u.trim() : ''
      if (uToken) {
        const user = users?.findByOverlayToken(uToken)
        if (!user || !isUserActive(user))
          return next(new Error('Kode akses tidak aktif atau kedaluwarsa.'))
        socket.data.tenantId = user.id
        return next()
      }

      // 2. Dashboard user access-code token
      const dashToken =
        typeof auth?.token === 'string' && auth.token.trim()
          ? auth.token.trim()
          : parseCookie(socket.handshake.headers.cookie, COOKIE_NAME)
      if (authSecret && dashToken) {
        const userId = verifyUserToken(dashToken, authSecret)
        if (userId) {
          const user = users?.findById(userId)
          if (!user || !isUserActive(user))
            return next(new Error('Kode akses tidak aktif atau kedaluwarsa.'))
          socket.data.tenantId = user.id
          return next()
        }
      }

      // 3. Default owner workspace (deny-by-default whenever auth/overlay protection is enabled)
      if (authRequired) {
        const key = typeof auth?.key === 'string' ? auth.key.trim() : ''
        const adminToken =
          typeof auth?.adminToken === 'string' && auth.adminToken.trim()
            ? auth.adminToken.trim()
            : parseCookie(socket.handshake.headers.cookie, ADMIN_COOKIE_NAME)
        const hasOverlayKey =
          !!effectiveOverlayKey && !!key && safeEqual(key, effectiveOverlayKey)
        const hasOwnerAuth =
          !!dashboardPassword && verifyToken(dashToken, dashboardPassword)
        const hasAdminAuth =
          !!adminSecret && verifyAdminToken(adminToken, adminSecret)
        if (!hasOverlayKey && !hasOwnerAuth && !hasAdminAuth)
          return next(new Error('Akses ditolak.'))
      }

      socket.data.tenantId = 'default'
      next()
    })
    ns.on('connection', (socket) => {
      const tenantId = String(socket.data.tenantId || 'default')
      void socket.join(tenantId)
      void resolveSnapshot(tenantId, mode)
        .then((snap) => socket.emit('state:snapshot', snap))
        .catch(() => socket.disconnect(true))
    })
  }
  return {
    emit(tenantId: string, s: Snapshot, cue?: Cue) {
      const room = io.of('/' + s.mode).to(tenantId)
      room.emit('state:snapshot', s)
      if (cue) room.emit('animation:play', cue)
    },
    disconnectTenant(tenantId: string) {
      io.of('/LIVE').in(tenantId).disconnectSockets(true)
      io.of('/DEMO').in(tenantId).disconnectSockets(true)
    },
  }
}
