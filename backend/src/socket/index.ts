import { Server } from 'socket.io'
import type { Server as Http } from 'node:http'
import type { Snapshot, Mode, Cue } from '../../../shared/src/types'
import { dashboardPassword, overlayKey } from '../config'
import { allowed } from '../middleware/local'
import {
  COOKIE_NAME,
  parseCookie,
  safeEqual,
  verifyToken,
} from '../middleware/auth'
export function sockets(server: Http, current: (mode: Mode) => Snapshot) {
  const io = new Server(server, {
    allowRequest: (req, done) => done(null, allowed(req.headers.origin)),
    maxHttpBufferSize: 2048,
  })
  for (const mode of ['LIVE', 'DEMO'] as const) {
    const ns = io.of('/' + mode)
    if (overlayKey) {
      const requiredKey = overlayKey
      ns.use((socket, next) => {
        const auth = socket.handshake.auth as
          | { key?: unknown; token?: unknown }
          | undefined
        const key = typeof auth?.key === 'string' ? auth.key : ''
        const token =
          typeof auth?.token === 'string'
            ? auth.token
            : parseCookie(socket.handshake.headers.cookie, COOKIE_NAME)
        const hasOverlayKey = !!key && safeEqual(key, requiredKey)
        const hasDashAuth =
          !!dashboardPassword && verifyToken(token, dashboardPassword)
        if (hasOverlayKey || hasDashAuth) return next()
        next(new Error('Kunci overlay tidak valid.'))
      })
    }
    ns.on('connection', (socket) => {
      socket.emit('state:snapshot', current(mode))
    })
  }
  return (s: Snapshot, cue?: Cue) => {
    const room = io.of('/' + s.mode)
    room.emit('state:snapshot', s)
    if (cue) room.emit('animation:play', cue)
  }
}
