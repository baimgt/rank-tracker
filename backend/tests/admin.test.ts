import { expect, test } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import supertest from 'supertest'
import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  totpCode,
  totpUri,
  verifyTotp,
} from '../src/middleware/totp'
import { createStorage } from '../src/services/storage.service'
import { TenantManager } from '../src/services/tenant.service'
import { adminRoutes } from '../src/routes/admin'
import { routes } from '../src/routes/api'
import { addMonths, MongoUserStore, type UserCollection, type UserDocument } from '../src/services/user.service'

test('TOTP Base32, code generation, ±1 window, and URI format', () => {
  const secret = generateTotpSecret()
  expect(base32Encode(base32Decode(secret))).toBe(secret)
  expect(totpUri(secret, 'owner@example.com')).toContain('otpauth://totp/')

  const t = 1_750_000_000_000
  const code = totpCode(secret, t)
  expect(code).toMatch(/^\d{6}$/)
  expect(verifyTotp(code, secret, t)).not.toBeNull()
  expect(verifyTotp(code, secret, t + 30_000)).not.toBeNull()
  expect(verifyTotp(code, secret, t + 90_000)).toBeNull()
  expect(verifyTotp('000000', secret, t)).toBeNull()
})

test('addMonths handles month-end clamping cleanly', () => {
  expect(addMonths(new Date('2026-01-31T10:00:00.000Z'), 1).toISOString()).toBe(
    '2026-02-28T10:00:00.000Z',
  )
  expect(addMonths(new Date('2026-06-15T00:00:00.000Z'), 3).toISOString()).toBe(
    '2026-09-15T00:00:00.000Z',
  )
})

test('MongoUserStore persists, extends, revokes, and deletes users', async () => {
  const map = new Map<string, UserDocument>()
  const col = {
    find: () => ({ toArray: async () => [...map.values()].map((d) => structuredClone(d)) }),
    replaceOne: async (f: { _id: string }, doc: UserDocument) => {
      map.set(f._id, structuredClone(doc))
      return { acknowledged: true }
    },
    deleteOne: async (f: { _id: string }) => {
      map.delete(f._id)
      return { acknowledged: true }
    },
  } as unknown as UserCollection

  const store1 = new MongoUserStore(col)
  await store1.load()
  const u = await store1.create({ name: 'Budi', months: 2, note: 'Paket 2 bln' })
  expect(u.code).toMatch(/^RC-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/)

  const store2 = new MongoUserStore(col)
  await store2.load()
  expect(store2.findByCode(u.code.toLowerCase())?.id).toBe(u.id)
  const extended = await store2.extend(u.id, 3)
  expect(Date.parse(extended!.expiresAt)).toBeGreaterThan(Date.parse(u.expiresAt))
  await store2.update(u.id, { revoked: true })
  expect(store2.findById(u.id)?.revoked).toBe(true)
  expect(await store2.remove(u.id)).toBe(true)
  expect(map.size).toBe(0)
})

test('Admin MFA login, user code creation, multi-tenant isolation, expiry, revoke, and extend', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rankcast-admin-'))
  const storage = await createStorage({ root, mongoUri: null })
  const tenants = new TenantManager(storage)
  const mfaSecret = generateTotpSecret()
  const adminEmail = 'boss@example.com'
  const adminPassword = 'StrongAdminPassword!99'
  const adminSecret = 'admin-signing-secret'
  const authSecret = 'user-signing-secret'
  const disconnected: string[] = []

  const app = express()
  app.use(express.json())
  app.use(
    '/api/admin',
    adminRoutes({
      email: adminEmail,
      password: adminPassword,
      mfaSecret,
      adminSecret,
      secureCookie: false,
      users: storage.users,
      tenants,
      disconnectTenant: (id) => disconnected.push(id),
    }),
  )
  app.use(
    '/api',
    routes(tenants.default.LIVE, tenants.default.DEMO, {
      storage: 'file',
      adminConfigured: true,
      adminSecret,
      authSecret,
      users: storage.users,
      tenants,
    }),
  )
  const r = supertest(app)

  try {
    // 1. Admin routes require X-RankCast: admin header and reject unauthenticated/bad MFA
    await r.get('/api/admin/users').expect(403)
    await r.get('/api/admin/users').set('x-rankcast', 'admin').expect(401)
    await r
      .post('/api/admin/login')
      .send({ email: adminEmail, password: 'wrong', mfaCode: totpCode(mfaSecret) })
      .expect(401)
    await r
      .post('/api/admin/login')
      .send({ email: adminEmail, password: adminPassword, mfaCode: '999999' })
      .expect(401)

    // 2. Valid Email + Password + TOTP MFA logs in, replay of same TOTP step is rejected
    const validMfa = totpCode(mfaSecret)
    const loginRes = await r
      .post('/api/admin/login')
      .send({ email: 'BOSS@example.com', password: adminPassword, mfaCode: validMfa })
      .expect(200)
    const adminToken = loginRes.body.token as string
    const hAdmin = { 'x-rankcast': 'admin', 'x-rankcast-admin': adminToken }
    expect(adminToken).toBeTruthy()
    await r
      .post('/api/admin/login')
      .send({ email: adminEmail, password: adminPassword, mfaCode: validMfa })
      .expect(401)

    // 3. Admin creates User A (2 months) and User B (1 month)
    const createA = await r
      .post('/api/admin/users')
      .set(hAdmin)
      .send({ name: 'Streamer A', months: 2 })
      .expect(201)
    const userA = createA.body.user

    const createB = await r
      .post('/api/admin/users')
      .set(hAdmin)
      .send({ name: 'Streamer B', months: 1 })
      .expect(201)
    const userB = createB.body.user

    // 4. User A unlocks with code and accumulates 3 wins (WS = 3) in DEMO
    const unlockA = await r
      .post('/api/auth/unlock')
      .send({ code: userA.code })
      .expect(200)
    const tokenA = unlockA.body.token as string
    expect(unlockA.body.overlayToken).toBe(userA.overlayToken)

    // Regular user CANNOT access admin endpoints even with their valid user token
    await r
      .get('/api/admin/users')
      .set({ 'x-rankcast': 'admin', 'x-rankcast-admin': tokenA })
      .expect(401)
    await r
      .get('/api/admin/users')
      .set({ 'x-rankcast': 'admin', 'x-rankcast-auth': tokenA })
      .expect(401)

    const hA = { 'x-rankcast': 'dashboard', 'x-rankcast-auth': tokenA }
    await r.post('/api/session/start?mode=DEMO').set(hA).send({}).expect(200)
    await r
      .post('/api/demo/event?mode=DEMO')
      .set(hA)
      .send({ event: 'STREAK', count: 3 })
      .expect(200)

    // User A's overlay snapshot has 3 wins; User B isolated; default overlay blocked anonymously!
    const snapA = await r
      .get('/api/overlay/snapshot?mode=DEMO&u=' + userA.overlayToken)
      .expect(200)
    expect(snapA.body.stats.streak).toBe(3)

    const snapB = await r
      .get('/api/overlay/snapshot?mode=DEMO&u=' + userB.overlayToken)
      .expect(200)
    expect(snapB.body.stats).toBeNull()

    await r.get('/api/overlay/snapshot?mode=DEMO').expect(403)
    const snapOwner = await r
      .get('/api/overlay/snapshot?mode=DEMO')
      .set('x-rankcast-admin', adminToken)
      .expect(200)
    expect(snapOwner.body.stats).toBeNull()

    // 5. Admin revokes User A -> immediately blocked on dashboard & overlay, socket disconnected
    await r
      .patch('/api/admin/users/' + userA.id)
      .set(hAdmin)
      .send({ revoked: true })
      .expect(200)
    expect(disconnected).toContain(userA.id)
    await r.get('/api/status?mode=DEMO').set(hA).expect(401)
    await r
      .get('/api/overlay/snapshot?mode=DEMO&u=' + userA.overlayToken)
      .expect(403)
    await r.post('/api/auth/unlock').send({ code: userA.code }).expect(403)

    // 6. Admin extends User A (+1 month) -> re-enabled AND User A's saved WS = 3 is STILL intact!
    await r
      .post('/api/admin/users/' + userA.id + '/extend')
      .set(hAdmin)
      .send({ months: 1 })
      .expect(200)
    const restored = await r.get('/api/status?mode=DEMO').set(hA).expect(200)
    expect(restored.body.stats.streak).toBe(3)

    // 7. Admin deletes User B -> removed cleanly
    await r
      .delete('/api/admin/users/' + userB.id)
      .set(hAdmin)
      .expect(200)
    const list = await r
      .get('/api/admin/users')
      .set(hAdmin)
      .expect(200)
    expect(list.body.users).toHaveLength(1)
    expect(list.body.users[0].id).toBe(userA.id)

    // 8. Admin logout immediately revokes the token server-side
    await r.post('/api/admin/logout').set(hAdmin).send({}).expect(200)
    await r.get('/api/admin/users').set(hAdmin).expect(401)
  } finally {
    await storage.close()
  }
})
