import { createServer } from 'node:http'
import express, { type ErrorRequestHandler } from 'express'
import { execFile } from 'node:child_process'
import { resolve } from 'node:path'
import { ZodError } from 'zod'
import {
  host,
  port,
  root,
  mongoUri,
  mongoDb,
  publicOrigins,
  dashboardPassword,
  overlayKey,
  Problem,
} from './config'
import { AuthorizedProvider } from './providers/authorized.provider'
import { createStorage, type StorageHandle } from './services/storage.service'
import { Controller } from './services/controller'
import { sockets } from './socket'
import { routes } from './routes/api'
import { local } from './middleware/local'
let storage: StorageHandle
try {
  storage = await createStorage({ root, mongoUri, mongoDb })
} catch (err) {
  console.error(
    mongoUri
      ? 'Gagal terhubung ke MongoDB. Periksa MONGODB_URI, kredensial, dan izin jaringan/IP.'
      : 'Gagal memuat penyimpanan lokal.',
    err instanceof Error ? err.message : err,
  )
  process.exit(1)
}
const app = express(),
  server = createServer(app)
const emit = sockets(server, (mode) => controllers[mode].view())
const api = new AuthorizedProvider()
const controllers: Record<'LIVE' | 'DEMO', Controller> = {
  LIVE: new Controller(storage.stores.LIVE, api, emit),
  DEMO: new Controller(storage.stores.DEMO, api, emit),
}
app.disable('x-powered-by')
if (publicOrigins.length) app.set('trust proxy', 1)
app.use(local, express.json({ limit: '16kb' }))
app.use(
  '/api',
  routes(controllers.LIVE, controllers.DEMO, {
    storage: storage.kind,
    dashboardPassword,
    overlayKey,
    secureCookie: publicOrigins.some((u) => u.protocol === 'https:'),
  }),
)
app.use(express.static('frontend/dist'))
app.get('/{*path}', (_, res) =>
  res.sendFile(resolve('frontend/dist/index.html')),
)
const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  const status =
    err instanceof Problem
      ? err.status
      : err instanceof ZodError || err instanceof SyntaxError
        ? 400
        : 500
  res.status(status).json({
    error:
      err instanceof Problem
        ? err.message
        : status === 400
          ? 'Format data tidak sesuai. Periksa kembali input.'
          : 'Operasi gagal. Periksa penyimpanan dan koneksi.',
  })
}
app.use(errors)
setInterval(() => controllers.LIVE.tick(), 1000).unref()
server.on('error', async () => {
  await storage.close()
  console.error('Port tidak tersedia. Periksa aplikasi yang sedang berjalan.')
  process.exit(1)
})
server.listen(port, host, () => {
  const base =
    publicOrigins[0]?.origin ||
    'http://' + (host === '0.0.0.0' ? '127.0.0.1' : host) + ':' + port
  const url = base + '/dashboard'
  console.log(
    'RankCast • ' +
      url +
      ' • ' +
      storage.label +
      (dashboardPassword ? ' • Dashboard terkunci' : ''),
  )
  if (
    process.env.RANKCAST_OPEN === '1' &&
    process.platform === 'win32' &&
    host === '127.0.0.1'
  )
    execFile('explorer.exe', [url], { windowsHide: true })
})
for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.once(signal, async () => {
    await storage.close()
    process.exit(0)
  })
