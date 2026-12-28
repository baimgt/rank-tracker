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
            mode: 'RANKED',
            final: true,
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
  expect((await api.page(account)).items[0].result).toBe('WIN')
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
