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
  isHfSpace,
  renderUrl,
  dashboardPassword,
  effectiveOverlayKey,
  adminEmail,
  adminPassword,
  adminMfaSecret,
  adminConfigured,
  authSecret,
  adminSecret,
  Problem,
} from './config'
import { createStorage, type StorageHandle } from './services/storage.service'
import { TenantManager } from './services/tenant.service'
import { sockets } from './socket'
import { routes } from './routes/api'
import { adminRoutes } from './routes/admin'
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
const tenants = new TenantManager(storage)
const io = sockets(
  server,
  async (tenantId, mode) => (await tenants.get(tenantId))[mode].view(),
  storage.users,
)
tenants.setEmitter((tenantId, s, cue) => io.emit(tenantId, s, cue))

const secureCookie = publicOrigins.some((u) => u.protocol === 'https:')

app.disable('x-powered-by')
if (publicOrigins.length)
  app.set('trust proxy', isHfSpace || renderUrl ? 1 : 'loopback')
app.use(local, express.json({ limit: '16kb' }))
app.use(
  '/api/admin',
  adminRoutes({
    email: adminEmail,
    password: adminPassword,
    mfaSecret: adminMfaSecret,
    adminSecret,
    secureCookie,
    users: storage.users,
    tenants,
    disconnectTenant: (id) => io.disconnectTenant(id),
  }),
)
app.use(
  '/api',
  routes(tenants.default.LIVE, tenants.default.DEMO, {
    storage: storage.kind,
    dashboardPassword,
    overlayKey: effectiveOverlayKey,
    secureCookie,
    authSecret,
    adminSecret,
    adminConfigured,
    users: storage.users,
    tenants,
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
setInterval(
  () => tenants.tickAll((id) => io.disconnectTenant(id)),
  1000,
).unref()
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
      (adminConfigured
        ? ' • Admin MFA aktif'
        : dashboardPassword
          ? ' • Dashboard terkunci'
          : ''),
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
