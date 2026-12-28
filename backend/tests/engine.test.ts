import { expect, test } from 'vitest'
import { tmpdir } from 'node:os'
import { existsSync } from 'node:fs'
import { mkdtemp, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { initial, Store } from '../src/services/storage.service'
import { begin, observe, active } from '../src/services/session.service'
import { ingest } from '../src/services/match.service'
import { stats } from '../src/services/statistics.service'
import { MockProvider } from '../src/providers/mock.provider'
import { normalize } from '../src/providers/authorized.provider'
import { history, retryAt } from '../src/services/sync.service'
import { Problem } from '../src/config'
import { match } from '../../shared/src/schemas'
import {
  aura,
  tiers,
  win,
  loss,
  timeline,
  broken,
} from '../../shared/src/effects'
import { rank, ranks, delta } from '../../shared/src/rank'
import { Controller } from '../src/services/controller'
import type { Provider } from '../src/providers/provider.interface'
import type { Match, Simulation } from '../../shared/src/types'
const d = () => initial('DEMO')
const start = '2026-01-01T00:00:00.000Z'
const fixture = (i: number, other: Partial<Match> = {}) =>
  match.parse({
    id: String(i),
    at: new Date(Date.parse(start) + i * 1000).toISOString(),
    mode: 'RANKED',
    season: 'Demo 1',
    result: 'WIN',
    final: true,
    after: null,
    ...other,
  })
const tmp = () => mkdtemp(join(tmpdir(), 'rankcast-'))
test('baseline, order, duplicates, corrections, WR and filters', () => {
  const s = begin(d(), ['16'], start)
  expect(stats(s).wr).toBeNull()
  const rows = Array.from({ length: 16 }, (_, i) =>
    fixture(i + 1, { result: i < 3 ? 'LOSS' : 'WIN' }),
  ).reverse()
  for (let i = 0; i < 5; i++)
    ingest(s, [
      ...rows,
      fixture(0),
      fixture(17, { season: 'S2' }),
      fixture(18, { mode: 'CLASSIC' }),
      fixture(19, { result: 'UNKNOWN' }),
      fixture(20, { result: 'REMAKE' }),
      fixture(21, { mode: 'BRAWL' }),
      fixture(22, { final: false }),
    ])
  expect(stats(s)).toMatchObject({
    wins: 12,
    losses: 3,
    total: 15,
    wr: 80,
    best: 12,
    streak: 12,
  })
  s.end = fixture(22).at
  ingest(s, [fixture(22, { result: 'LOSS' }), fixture(23)])
  expect(stats(s)).toMatchObject({ lose: 1, streak: 0, total: 16 })
  ingest(s, [fixture(22)])
  expect(stats(s)).toMatchObject({ streak: 13, total: 16 })
})
test('13 thresholds, persistent aura, 9 broken bands and duration cap', () => {
  expect(new Set(tiers.map((x) => win(x.threshold).animation)).size).toBe(13)
  for (const n of [9, 11, 14, 31]) expect(win(n).title).toBe('VICTORY')
  for (const b of broken) expect(loss(b.minPrevious).title).toBe(b.title)
  expect(aura(31)).toBe('celestial')
  expect(aura(9)).toBe('gold_lightning')
  expect(
    timeline([win(25), win(30)]).reduce((n, x) => n + x.durationMs, 0),
  ).toBeLessThanOrEqual(10000)
})
test('protection/bonus/neutral/season/target and 30 wins', () => {
  const data = d(),
    s = begin(data),
    sim = new MockProvider()
  const run = (event: Simulation['event'], count = 1) =>
    sim.simulate(data, { event, count }).map((x) => x.title)
  expect(run('CLASSIC')).toEqual([])
  expect(run('REMAKE')).toEqual([])
  expect(run('STREAK', 30)).toContain('THE UNDEFEATED')
  expect(s.achieved).toBe(true)
  expect(run('WIN')).not.toContain('TARGET ACHIEVED')
  expect(run('PROTECTION')).toEqual(['END OF AN ERA', 'STAR PROTECTED'])
  expect(run('UNCHANGED')).toEqual(['DEFEAT', 'BINTANG TETAP'])
  expect(run('BONUS')).toContain('STAR BONUS')
  expect(run('DOWN')).toContain('RANK DOWN')
  expect(run('UP')).toContain('RANK UP')
  run('SEASON')
  expect(active(data)).toBeUndefined()
  expect(rank(214)?.stars).toBe(78)
  expect(rank(214)?.icon).toBe('acc8347c7284e6d9caa09d3b3f8e0948.png')
  expect(rank(1)?.icon).toBe('e8659ed5040a378701beca13ebdc4fba.png')
  expect(rank(11)?.icon).toBe('a59c039465d5f17165243026c42b9d2c.png')
  expect(rank(26)?.icon).toBe('ca966487da98a5e2732f4c56a05f33d2.png')
  expect(rank(46)?.icon).toBe('d5e6df23d867833a204b82e44836bd8a.png')
  expect(rank(76)?.icon).toBe('c9aaf42eb6c6f759d13b1d4da35335b7.png')
  expect(rank(106)?.icon).toBe('c1aa051fd25d3b88b7b2b9ac145b2b52.png')
  expect(rank(136)?.icon).toBe('641379610654942449fa3d5cf633d38c.png')
  expect(rank(161)?.icon).toBe('078ee96145da945b0cbbb8e2a48ca7c9.png')
  expect(rank(236)?.icon).toBe('191257b84f57be74430d1964c4b01c8b.png')
  expect(ranks.every((r) => existsSync(join('public', r.icon)))).toBe(true)
  expect(delta(135, 136)).toBeNull()
  expect(delta(185, 186)).toBe(1)
  expect(rank(0)).toBeNull()
})
test('JSON recovery and idempotent restart', async () => {
  const dir = await tmp(),
    a = new Store(dir, 'DEMO')
  await a.load()
  const v = structuredClone(a.value),
    s = begin(v, [], start)
  ingest(s, [fixture(1)])
  await a.commit(v)
  await a.commit(v)
  await writeFile(a.file, '{')
  const b = new Store(dir, 'DEMO')
  await b.load()
  const restored = active(b.value)!
  ingest(restored, [fixture(1)])
  expect(stats(restored).wins).toBe(1)
  expect(b.value.logs[0].message).toContain('cadangan')
})
test('pagination, partial data, rate limits', async () => {
  const user = { ids: { role_id: 1, zone_id: 2 }, jwt: 'test' }
  const api = {
    page: async (_: unknown, c?: string) => ({
      items: [fixture(c ? 1 : 2)],
      next: c ? undefined : 'a',
      partial: false,
    }),
  } as Provider
  expect((await history(api, user, start)).items).toHaveLength(2)
  api.page = async () => ({ items: [], partial: false, next: 'a' })
  expect((await history(api, user, start)).partial).toBe(true)
  const normalizedReal = normalize({
    result: [{ bid_s: '9999999999999999999', ts: 1700000000, sid: 39, res: 0 }],
  })
  expect(normalizedReal.partial).toBe(false)
  expect(normalizedReal.items[0]).toMatchObject({
    mode: 'RANKED',
    result: 'LOSS',
    final: true,
  })
  expect(
    normalize({
      result: [
        { bid_s: '9999999999999999999', ts: 1700000000, sid: 39, res: 0, final: false },
      ],
    }).partial,
  ).toBe(true)
  expect(
    normalize({
      result: [{ bid_s: '9999999999999999999', ts: 1700000000, sid: 39 }],
    }).partial,
  ).toBe(true)
  const twentyWithoutPageInfo = normalize({
    result: Array.from({ length: 20 }, (_, i) => ({
      bid_s: String(1000 + i),
      ts: 1700000000 + i,
      sid: 40,
      res: 1,
    })),
  })
  expect(twentyWithoutPageInfo.partial).toBe(false)
  expect(twentyWithoutPageInfo.items).toHaveLength(20)
  const numericCursor = normalize({
    result: [{ bid_s: '1001', ts: 1700000000, sid: 40, res: 1 }],
    pageInfo: { has_more: true, last_cursor: 1700000000 },
  })
  expect(numericCursor.next).toBe('1700000000')
  expect(numericCursor.partial).toBe(false)
  expect(normalize({ result: [{}] }).items).toEqual([])
  expect(retryAt(new Problem('x', 429, 200000), 0).wait).toBe(200000)
  expect(retryAt(new Problem('x', 401), 0).status).toBe('AUTH_REQUIRED')
  expect(retryAt(Error(), 1).status).toBe('STALE')
})
test('controller isolates authentication, stale state, demo, corrections and private profile', async () => {
  const dir = await tmp(),
    store = new Store(dir, 'LIVE')
  await store.load()
  const api: Provider = {
    send: async () => {},
    login: async (ids) => ({ ids, jwt: 'secret' }),
    disconnect: async () => {},
    profile: async () => d().player!,
    page: async () => ({ items: [], partial: false }),
  }
  const live = new Controller(store, api, () => {})
  const ids = { role: '123', zone: '45' }
  await live.run('provider/connect', ids)
  await live.run('provider/connect', { ...ids, vc: '0123' })
  await live.run('session/start', {})
  expect(live.view().player?.name).toBe('')
  expect(await readFile(store.file, 'utf8')).not.toContain('secret')
  await expect(live.run('demo/event', { event: 'WIN' })).rejects.toThrow()
  const at = new Date(Date.now() + 100).toISOString()
  api.page = async () => ({ items: [fixture(1, { at })], partial: false })
  for (let i = 0; i < 5; i++) {
    live.nextSync = 0
    await live.run('sync', {})
  }
  expect(live.view().stats?.wins).toBe(1)
  await live.run('correction', {
    sessionId: live.view().sessionId,
    id: '1',
    edit: { reason: 'hasil diuji', result: 'LOSS' },
  })
  expect(live.view().stats?.losses).toBe(1)
  api.profile = async () => {
    throw new Problem('offline', 502)
  }
  live.nextSync = 0
  await expect(live.run('sync', {})).rejects.toThrow()
  expect(live.view().status).toBe('STALE')
  expect(live.view().player?.level).toBe(214)
  const before = live.panel().player!
  observe(store.value, { ...before, season: 'other' })
  expect(active(store.value)).toBeUndefined()
})
test('LIVE star-delta fallback counts WIN + triggers animation and reconciles when API match arrives later', async () => {
  const dir = await tmp(),
    store = new Store(dir, 'LIVE')
  await store.load()
  let level = 214
  let items: Match[] = []
  const cues: { titles: string[] }[] = []
  const api: Provider = {
    send: async () => {},
    login: async (ids) => ({ ids, jwt: 'jwt' }),
    disconnect: async () => {},
    profile: async () => ({
      name: 'Streamer',
      level,
      season: '40',
      at: new Date().toISOString(),
    }),
    page: async () => ({ items, partial: items.length === 0 }),
  }
  const live = new Controller(store, api, (_snap, cue) => {
    if (cue) cues.push({ titles: cue.steps.map((s) => s.title) })
  })
  const ids = { role: '123', zone: '45' }
  await live.run('provider/connect', ids)
  await live.run('provider/connect', { ...ids, vc: '0123' })
  await live.run('session/start', {})

  // 1. Stars increase (+1) while matches/recent still returns empty (lag / WAF)
  level = 215
  live.nextSync = 0
  await live.run('sync', {})
  expect(live.view().stats).toMatchObject({ wins: 1, losses: 0, streak: 1, wr: 100 })
  expect(cues).toHaveLength(1)
  expect(cues[0].titles).toEqual(['FIRST VICTORY', 'STAR UP'])

  // 2. Next sync: real Moonton match arrives -> reconciles without double-counting or duplicate animation
  items = [
    match.parse({
      id: '777888999',
      at: new Date(Date.now() + 2000).toISOString(),
      season: '40',
      mode: 'RANKED',
      final: true,
      result: 'WIN',
      after: null,
      hero: 'Ling',
      kda: '9/1/6',
    }),
  ]
  live.nextSync = 0
  await live.run('sync', {})
  expect(live.view().stats).toMatchObject({ wins: 1, losses: 0, streak: 1, wr: 100 })
  expect(live.panel().sessions[0].matches).toHaveLength(1)
  expect(live.panel().sessions[0].matches[0]).toMatchObject({
    id: '777888999',
    hero: 'Ling',
    kda: '9/1/6',
    after: 215,
  })
  expect(cues).toHaveLength(1)

  // 3. Second win arrives directly in matches/recent -> DOUBLE WIN animation + streak 2
  level = 216
  items = [
    match.parse({
      id: '777889000',
      at: new Date(Date.now() + 4000).toISOString(),
      season: '40',
      mode: 'RANKED',
      final: true,
      result: 'WIN',
      after: null,
      hero: 'Fanny',
      kda: '12/0/4',
    }),
    ...items,
  ]
  live.nextSync = 0
  await live.run('sync', {})
  expect(live.view().stats).toMatchObject({ wins: 2, losses: 0, streak: 2, wr: 100 })
  expect(cues).toHaveLength(2)
  expect(cues[1].titles).toEqual(['DOUBLE WIN', 'STAR UP'])
})
test('LIVE retired battlereport (10407) runs cleanly as CONNECTED with star-based WIN/LOSE and animations', async () => {
  const dir = await tmp(),
    store = new Store(dir, 'LIVE')
  await store.load()
  let level = 190
  const cues: string[][] = []
  const api: Provider = {
    retired: true,
    send: async () => {},
    login: async (ids) => ({ ids, jwt: 'jwt' }),
    disconnect: async () => {},
    profile: async () => ({
      name: 'Streamer',
      level,
      season: null,
      at: new Date().toISOString(),
    }),
    page: async () => ({ items: [], partial: false }),
  }
  const live = new Controller(store, api, (_snap, cue) => {
    if (cue) cues.push(cue.steps.map((s) => s.title))
  })
  const ids = { role: '123', zone: '45' }
  await live.run('provider/connect', ids)
  await live.run('provider/connect', { ...ids, vc: '0123' })
  await live.run('session/start', {})
  expect(live.view().status).toBe('CONNECTED')
  expect(live.view().partial).toBe(false)
  expect(live.view().stats).toMatchObject({ wins: 0, losses: 0, streak: 0 })

  level = 191
  live.nextSync = 0
  await live.run('sync', {})
  expect(live.view().status).toBe('CONNECTED')
  expect(live.view().partial).toBe(false)
  expect(live.view().stats).toMatchObject({ wins: 1, losses: 0, streak: 1, wr: 100 })
  expect(cues).toEqual([['FIRST VICTORY', 'STAR UP']])
})
