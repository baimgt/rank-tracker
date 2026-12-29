import { expect, test } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import supertest from 'supertest'
import {
  cookieHeader,
  signToken,
  verifyToken,
} from '../src/middleware/auth'
import { Controller } from '../src/services/controller'
import { Store } from '../src/services/storage.service'
import { routes } from '../src/routes/api'
import { AuthorizedProvider } from '../src/providers/authorized.provider'

test('dashboard tokens verify, expire, reject tampering, and format cookies', () => {
  const secret = 'my-super-secret'
  const t0 = 1_700_000_000_000
  const token = signToken(secret, t0)
  expect(verifyToken(token, secret, t0 + 1000)).toBe(true)
  expect(verifyToken(token, 'wrong-secret', t0 + 1000)).toBe(false)
  expect(verifyToken(token + 'x', secret, t0 + 1000)).toBe(false)
  expect(verifyToken(token, secret, t0 + 8 * 24 * 60 * 60 * 1000)).toBe(false)

  expect(cookieHeader(token, true)).toContain(
    'SameSite=None; Secure; Partitioned',
  )
  expect(cookieHeader(token, false)).toContain('SameSite=Lax')
  expect(cookieHeader(null, true)).toContain('Max-Age=0')
})

test('DASHBOARD_PASSWORD and OVERLAY_KEY protect dashboard and overlay routes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rankcast-auth-'))
  const [liveStore, demoStore] = await Promise.all([
    new Store(root, 'LIVE'),
    new Store(root, 'DEMO'),
  ])
  await Promise.all([liveStore.load(), demoStore.load()])
  const api = new AuthorizedProvider()
  const app = express()
  app.use(
    express.json(),
    routes(
      new Controller(liveStore, api, () => {}),
      new Controller(demoStore, api, () => {}),
      {
        storage: 'mongodb',
        dashboardPassword: 'stream-password-123',
        overlayKey: 'obs-secret-key',
        secureCookie: true,
      },
    ),
  )
  const r = supertest(app)

  // Unauthenticated /health hides internals
  const pubHealth = await r.get('/health').expect(200)
  expect(pubHealth.body).toEqual({ ok: true })

  // Unauthenticated checks
  const st0 = await r.get('/auth/status').expect(200)
  expect(st0.body).toMatchObject({ required: true, authenticated: false })
  expect(st0.body.overlayKey).toBeUndefined()

  const denied = await r
    .get('/status?mode=DEMO')
    .set('x-rankcast', 'dashboard')
    .expect(401)
  expect(denied.body.authRequired).toBe(true)

  // Overlay requires key when OVERLAY_KEY is configured
  await r.get('/overlay/snapshot?mode=DEMO').expect(403)
  await r.get('/overlay/snapshot?mode=DEMO&key=wrong').expect(403)
  await r.get('/overlay/snapshot?mode=DEMO&key=obs-secret-key').expect(200)

  // Wrong password fails
  await r
    .post('/auth/unlock')
    .send({ password: 'wrong' })
    .expect(401)

  // Correct password unlocks and returns token + cookie
  const unlocked = await r
    .post('/auth/unlock')
    .send({ password: 'stream-password-123' })
    .expect(200)
  expect(unlocked.body.ok).toBe(true)
  expect(typeof unlocked.body.token).toBe('string')
  expect(unlocked.headers['set-cookie']?.[0]).toContain('rankcast_dash=')
  expect(unlocked.headers['set-cookie']?.[0]).toContain('SameSite=None; Secure')

  const token = unlocked.body.token as string
  const st1 = await r
    .get('/auth/status')
    .set('x-rankcast-auth', token)
    .expect(200)
  expect(st1.body).toMatchObject({
    required: true,
    authenticated: true,
    overlayKey: 'obs-secret-key',
  })

  // Authenticated /health includes storage metadata
  const authHealth = await r
    .get('/health')
    .set('x-rankcast-auth', token)
    .expect(200)
  expect(authHealth.body).toMatchObject({
    ok: true,
    storage: 'mongodb',
    locked: true,
    overlayProtected: true,
  })

  // Authenticated dashboard can read status (receiving overlayKey) and mutate
  const panel = await r
    .get('/status?mode=DEMO')
    .set({ 'x-rankcast': 'dashboard', 'x-rankcast-auth': token })
    .expect(200)
  expect(panel.body.overlayKey).toBe('obs-secret-key')

  await r
    .post('/session/start?mode=DEMO')
    .set({ 'x-rankcast': 'dashboard', 'x-rankcast-auth': token })
    .send({})
    .expect(200)

  // Cookie authentication also works
  const cookie = unlocked.headers['set-cookie']![0].split(';')[0]
  await r
    .get('/status?mode=DEMO')
    .set({ 'x-rankcast': 'dashboard', Cookie: cookie })
    .expect(200)

  // Lock clears cookie
  const locked = await r.post('/auth/lock').send({}).expect(200)
  expect(locked.headers['set-cookie']?.[0]).toContain('Max-Age=0')
})
