import { expect, test } from 'vitest'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import supertest from 'supertest'
import {
  MongoStore,
  createStorage,
  resolveDbName,
  type StateCollection,
  type StateDocument,
} from '../src/services/storage.service'
import {
  MongoUserStore,
  type UserCollection,
  type UserDocument,
} from '../src/services/user.service'
import { Controller } from '../src/services/controller'
import { routes } from '../src/routes/api'
import { AuthorizedProvider } from '../src/providers/authorized.provider'
import type { Provider } from '../src/providers/provider.interface'
import { match } from '../../shared/src/schemas'
import type { Match, Mode } from '../../shared/src/types'

function memoryCollection() {
  const docs = new Map<Mode, StateDocument>()
  const collection = {
    async findOne(filter: { _id: Mode }) {
      const found = docs.get(filter._id)
      return found ? structuredClone(found) : null
    },
    async replaceOne(filter: { _id: Mode }, replacement: StateDocument) {
      docs.set(filter._id, structuredClone(replacement))
      return { acknowledged: true }
    },
    async deleteMany() {
      return { acknowledged: true, deletedCount: 0 }
    },
  } as unknown as StateCollection
  return { collection, docs }
}

const makeMatch = (id: string, at: string, result: Match['result'] = 'WIN') =>
  match.parse({
    id,
    at,
    mode: 'RANKED',
    season: 'S35',
    result,
    final: true,
    after: null,
  })

test('resolveDbName selects explicit DB, URI path, or rankcast default', () => {
  expect(
    resolveDbName(
      'mongodb+srv://user:pass@cluster.mongodb.net/from_uri?retryWrites=true',
      'explicit_db',
    ),
  ).toBe('explicit_db')
  expect(
    resolveDbName(
      'mongodb+srv://user:pass@cluster.mongodb.net/from_uri?retryWrites=true',
    ),
  ).toBe('from_uri')
  expect(resolveDbName('mongodb://127.0.0.1:27017/mlbb_rank')).toBe('mlbb_rank')
  expect(
    resolveDbName('mongodb+srv://user:pass@cluster.mongodb.net/?w=majority'),
  ).toBe('rankcast')
})

test('MongoStore persists DEMO history, win streak (WS), restart recovery, resume, and delete', async () => {
  const { collection, docs } = memoryCollection()
  const api = new AuthorizedProvider()

  // 1. Start session and accumulate 5 win streak
  const store1 = new MongoStore(collection, 'DEMO')
  await store1.load()
  const c1 = new Controller(store1, api, () => {})
  await c1.run('session/start', {})
  await c1.run('demo/event', { event: 'STREAK', count: 5 })

  const saved = docs.get('DEMO')!
  expect(saved._id).toBe('DEMO')
  expect(saved.updatedAt).toBeInstanceOf(Date)
  expect(saved.summary).toMatchObject({
    rank: 'Mythical Glory',
    active: true,
    wins: 5,
    losses: 0,
    streak: 5,
    bestStreak: 5,
    sessionsCount: 1,
  })

  // 2. Simulate full server restart while session is active
  const store2 = new MongoStore(collection, 'DEMO')
  await store2.load()
  const c2 = new Controller(store2, api, () => {})
  expect(c2.panel().active).toBe(true)
  expect(c2.panel().stats?.streak).toBe(5)
  expect(c2.panel().sessions[0].matches).toHaveLength(5)

  // Continue winning directly -> WS becomes 6
  await c2.run('demo/event', { event: 'WIN' })
  expect(c2.panel().stats?.streak).toBe(6)
  expect(docs.get('DEMO')!.summary.streak).toBe(6)

  // 3. Stop session, simulate another restart, then resume ("Lanjutkan")
  await c2.run('session/stop', {})
  expect(docs.get('DEMO')!.summary.active).toBe(false)

  const store3 = new MongoStore(collection, 'DEMO')
  await store3.load()
  const c3 = new Controller(store3, api, () => {})
  expect(c3.panel().active).toBe(false)
  expect(c3.panel().stats?.streak).toBe(6)

  await c3.run('session/resume', {})
  await c3.run('demo/event', { event: 'WIN' })
  expect(c3.panel().active).toBe(true)
  expect(c3.panel().stats?.streak).toBe(7)
  expect(c3.panel().stats?.wins).toBe(7)
  expect(docs.get('DEMO')!.summary.streak).toBe(7)
  expect(docs.get('DEMO')!.summary.bestStreak).toBe(7)

  // 4. Delete resets persisted MongoDB document cleanly
  await c3.run('delete', { confirm: true })
  expect(docs.get('DEMO')!.summary.sessionsCount).toBe(0)
  expect(docs.get('DEMO')!.summary.streak).toBe(0)
})

test('MongoStore preserves LIVE history and WS across restart and re-verification', async () => {
  const { collection, docs } = memoryCollection()
  const baseTime = Date.now() + 1000
  let feed: Match[] = []
  const api: Provider = {
    send: async () => {},
    login: async (ids) => ({ ids, jwt: 'secret-token' }),
    disconnect: async () => {},
    profile: async () => ({
      name: 'StreamerML',
      level: 200,
      season: 'S35',
      at: new Date().toISOString(),
    }),
    page: async () => ({ items: feed, partial: false }),
  }

  const store1 = new MongoStore(collection, 'LIVE')
  await store1.load()
  const live1 = new Controller(store1, api, () => {})
  const ids = { role: '123456', zone: '7890' }
  await live1.run('provider/connect', ids)
  await live1.run('provider/connect', { ...ids, vc: '1234' })
  await live1.run('session/start', {})

  feed = [
    makeMatch('m3', new Date(baseTime + 3000).toISOString()),
    makeMatch('m2', new Date(baseTime + 2000).toISOString()),
    makeMatch('m1', new Date(baseTime + 1000).toISOString()),
  ]
  live1.nextSync = 0
  await live1.run('sync', {})
  expect(live1.view().stats?.streak).toBe(3)
  expect(docs.get('LIVE')!.summary.streak).toBe(3)
  expect(JSON.stringify(docs.get('LIVE'))).not.toContain('secret-token')

  // Simulate server restart
  const store2 = new MongoStore(collection, 'LIVE')
  await store2.load()
  const live2 = new Controller(store2, api, () => {})
  expect(live2.status).toBe('AUTH_REQUIRED')
  expect(live2.view().stats?.streak).toBe(3)
  expect(live2.panel().active).toBe(true)

  // Re-verify same account with 1 more win -> continues WS to 4
  feed = [
    makeMatch('m4', new Date(baseTime + 4000).toISOString()),
    ...feed,
  ]
  await live2.run('provider/connect', ids)
  await live2.run('provider/connect', { ...ids, vc: '5678' })
  expect(live2.status).toBe('CONNECTED')
  expect(live2.view().stats?.streak).toBe(4)
  expect(live2.view().stats?.wins).toBe(4)
  expect(docs.get('LIVE')!.summary.streak).toBe(4)
})

test('MongoStore loads legacy BSON docs where optional match fields became null and never writes undefined keys', async () => {
  const { collection, docs } = memoryCollection()
  const store1 = new MongoStore(collection, 'LIVE')
  await store1.load()

  // Simulate legacy MongoDB BSON doc created without ignoreUndefined: true
  const legacy = structuredClone(docs.get('LIVE')!)
  const t = new Date().toISOString()
  legacy.player = { name: 'Baim', level: 215, at: t, season: null }
  legacy.sessions = [
    {
      id: 'sess-1',
      start: t,
      end: null,
      baseline: { name: 'Baim', level: 214, at: t, season: null },
      watermark: [],
      checkpoint: null,
      matches: [
        {
          id: 'star:' + t + ':214:215',
          at: t,
          season: null,
          mode: 'RANKED',
          final: true,
          result: 'WIN',
          after: 215,
          bonus: null as unknown as boolean,
          protection: null as unknown as boolean,
          hero: null as unknown as string,
          kda: null as unknown as string,
          audit: [],
        },
      ],
      points: [{ name: 'Baim', level: 215, at: t, season: null }],
      achieved: false,
      partial: false,
      target: 236,
    },
  ]
  docs.set('LIVE', legacy)

  const store2 = new MongoStore(collection, 'LIVE')
  await store2.load()
  expect(store2.value.sessions[0].matches).toHaveLength(1)
  expect('bonus' in store2.value.sessions[0].matches[0]).toBe(false)

  // Re-commit strips any undefined/null optional fields
  await store2.commit(store2.value)
  const healed = docs.get('LIVE')!.sessions[0].matches[0]
  expect('bonus' in healed).toBe(false)
  expect('protection' in healed).toBe(false)

  // Same check for MongoUserStore with note: null
  const userDocs = new Map<string, UserDocument>()
  const userCol = {
    find: () => ({
      toArray: async () => [...userDocs.values()].map((d) => structuredClone(d)),
    }),
    replaceOne: async (filter: { _id: string }, replacement: UserDocument) => {
      userDocs.set(filter._id, structuredClone(replacement))
      return { acknowledged: true }
    },
    deleteOne: async (filter: { _id: string }) => {
      userDocs.delete(filter._id)
      return { acknowledged: true }
    },
  } as unknown as UserCollection
  const users = new MongoUserStore(userCol)
  const created = await users.create({ name: 'User1', months: 1 })
  expect('note' in userDocs.get(created.id)!).toBe(false)
  ;(userDocs.get(created.id) as unknown as Record<string, unknown>).note = null
  const usersReloaded = new MongoUserStore(userCol)
  await usersReloaded.load()
  expect(usersReloaded.findById(created.id)?.name).toBe('User1')
  expect(usersReloaded.findById(created.id)?.note).toBeUndefined()
})

test('MongoStore rejects corrupted document without overwriting it', async () => {
  const { collection, docs } = memoryCollection()
  docs.set('LIVE', { _id: 'LIVE', broken: true } as unknown as StateDocument)
  const store = new MongoStore(collection, 'LIVE')
  await expect(store.load()).rejects.toThrow('tidak valid')
  expect(docs.get('LIVE')).toEqual({ _id: 'LIVE', broken: true })
})

test('createStorage falls back to JSON file store when mongoUri is null and /health reports storage', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'rankcast-storage-'))
  const handle = await createStorage({ root: dir, mongoUri: null })
  try {
    expect(handle.kind).toBe('file')
    const api = new AuthorizedProvider()
    const live = new Controller(handle.stores.LIVE, api, () => {})
    const demo = new Controller(handle.stores.DEMO, api, () => {})
    const app = express()
    app.use(express.json(), routes(live, demo, 'mongodb'))
    const res = await supertest(app).get('/health').expect(200)
    expect(res.body).toMatchObject({ ok: true, storage: 'mongodb' })
  } finally {
    await handle.close()
  }
})
