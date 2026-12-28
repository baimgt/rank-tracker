import { expect, it, vi, afterEach } from 'vitest'
const spy = vi.hoisted(() => vi.fn())
vi.mock('axios', () => ({
  default: {
    create: () => ({
      post: (url: string) => spy({ url }),
      get: (url: string) => spy({ url }),
    }),
  },
}))
vi.mock('../src/config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/config')>()),
  season: null,
}))
vi.hoisted(() => vi.stubEnv('MLBB_API_BASE', ''))
import { AuthorizedProvider } from '../src/providers/authorized.provider'
const user = { role_id: 12345, zone_id: 120 }
afterEach(() => vi.restoreAllMocks())
it('direct OTP, login, profile, season, cursor and private logout', async () => {
  const calls: string[] = []

  spy.mockImplementation(async (input: unknown) => {
    const q = input as { url: string; params: Record<string, string> }
    const path = String(q.url).split('/').at(-1)!
    calls.push(path)
    const fixture: Record<string, unknown> = {
      sendVc: '',
      login: { jwt: 'sample' },
      getBaseInfo: {
        roleId: 12345,
        zoneId: 120,
        name: 'Test',
        rank_level: 172,
      },
      list: { sids: [35, 36] },
      recent: {
        result: [
          {
            bid_s: '888888888888888888',
            sid: 36,
            ts: 1600000000,
            res: 1,
            k: 8,
            d: 2,
            a: 7,
            hid_e: { n: 'Ling' },
          },
        ],
      },
      logout: '',
    }
    return { status: 200, data: { code: 0, data: fixture[path] }, headers: {} }
  })
  const api = new AuthorizedProvider()
  await api.send(user)
  const account = await api.login(user, '0123')
  const p = await api.profile(account)
  expect(p.season).toBe('36')
  const page = await api.page(account)
  expect(page.partial).toBe(false)
  expect(page.items[0]).toMatchObject({
    mode: 'RANKED',
    result: 'WIN',
    final: true,
    hero: 'Ling',
    kda: '8/2/7',
  })
  await api.disconnect(account)
  expect(calls).toEqual([
    'sendVc',
    'login',
    'getBaseInfo',
    'list',
    'recent',
    'logout',
  ])
})

it('falls back to battlereport/stats when season/list fails', async () => {
  spy.mockImplementation(async (input: unknown) => {
    const q = input as { url: string }
    const path = String(q.url).split('/').at(-1)!
    if (path === 'list') return { status: 500, data: {}, headers: {} }
    if (path === 'stats')
      return { status: 200, data: { code: 0, data: { sids: [39, 40] } }, headers: {} }
    if (path === 'getBaseInfo')
      return {
        status: 200,
        data: { code: 0, data: { roleId: 12345, zoneId: 120, name: 'Test', rank_level: 172 } },
        headers: {},
      }
    return { status: 200, data: { code: 0, data: { jwt: 'sample' } }, headers: {} }
  })
  const api = new AuthorizedProvider()
  const account = await api.login(user, '0123')
  const p = await api.profile(account)
  expect(p.season).toBe('40')
})

it('marks battlereport retired on Moonton code 10407 without PARTIAL spam', async () => {
  const hit: string[] = []
  spy.mockImplementation(async (input: unknown) => {
    const q = input as { url: string }
    const path = String(q.url).split('/').at(-1)!
    hit.push(path)
    if (path === 'list')
      return { status: 200, data: { code: 10407, data: null }, headers: {} }
    if (path === 'getBaseInfo')
      return {
        status: 200,
        data: { code: 0, data: { roleId: 12345, zoneId: 120, name: 'Test', rank_level: 172 } },
        headers: {},
      }
    return { status: 200, data: { code: 0, data: { jwt: 'sample' } }, headers: {} }
  })
  const api = new AuthorizedProvider()
  const account = await api.login(user, '0123')
  const p = await api.profile(account)
  expect(p.season).toBeNull()
  expect(api.retired).toBe(true)
  const page = await api.page(account)
  expect(page).toEqual({ items: [], partial: false })
  // Did not waste extra calls on stats or recent after 10407
  expect(hit).toEqual(['login', 'getBaseInfo', 'list'])
})
