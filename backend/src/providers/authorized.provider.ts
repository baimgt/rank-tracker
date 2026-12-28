import axios from 'axios'
import { z } from 'zod'
import { match, profile } from '../../../shared/src/schemas'
import { Problem, season, ensure } from '../config'
import { now } from '../services/session.service'
import type { Account, Credentials, Provider, Page } from './provider.interface'
import { rank } from '../../../shared/src/rank'
const base = process.env.MLBB_API_BASE?.replace(/\/$/, '')
if (base) {
  const url = new URL(base)
  if (
    url.protocol !== 'https:' &&
    !(
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(url.hostname)
    )
  )
    throw Error('Gunakan HTTPS untuk FastAPI jarak jauh.')
}
const client = axios.create({
  timeout: 10000,
  maxRedirects: 0,
  maxContentLength: 2000000,
  validateStatus: () => true,
})
function checkResponse(status: number, data: unknown, retry?: string) {
  if (status === 429) {
    const seconds = Number(retry)
    const ms = Number.isFinite(seconds)
      ? seconds * 1000
      : Date.parse(retry || '') - Date.now()
    throw new Problem(
      'Batas permintaan MLBB tercapai.',
      429,
      Math.max(60000, ms || 0),
    )
  }
  if (status === 401 || status === 403)
    throw new Problem('Akses berakhir. Verifikasi ulang akun.', 401)
  if (status < 200 || status >= 300)
    throw new Problem('Layanan MLBB tidak tersedia.', 502)
  const result = z
    .object({ code: z.number(), data: z.unknown() })
    .safeParse(data)
  if (!result.success) throw new Problem('Format respons MLBB berubah.', 502)
  return result.data
}
const routes = {
  send: 'auth/send-vc',
  login: 'auth/login',
  info: 'info',
  logout: 'auth/logout',
}
const direct = {
  send: 'sendVc',
  login: 'login',
  info: 'getBaseInfo',
  logout: 'logout',
}
const common = {
  Origin: 'https://www.mobilelegends.com',
  Referer: 'https://www.mobilelegends.com/',
}
async function auth(
  action: keyof typeof routes,
  ids: Account,
  jwt?: string,
  vc?: string,
) {
  const headers: Record<string, string> = base ? {} : { ...common }
  const url = base
    ? base + '/' + routes[action]
    : 'https://sg-api.mobilelegends.com/base/' + direct[action]
  if (jwt) {
    headers.authorization = base ? 'Bearer ' + jwt : jwt
    if (!base) headers['x-token'] = jwt
  }
  if (!base && action === 'info')
    Object.assign(headers, { 'x-actid': '2728785', 'x-appid': '2713644' })
  const body = base
    ? { ...ids, vc }
    : new URLSearchParams({
        roleId: String(ids.role_id),
        zoneId: String(ids.zone_id),
        ...(vc ? { vc, referer: 'academy', type: 'web' } : {}),
      })
  const res = await client.post(url, body, { headers })
  const result = checkResponse(res.status, res.data, res.headers['retry-after'])
  ensure(
    result.code === 0,
    {
      send: 'Kode gagal dikirim. Periksa ID atau coba lagi nanti.',
      login: 'Kode salah atau kedaluwarsa.',
      info: 'Profil tidak tersedia. Verifikasi ulang.',
      logout: 'Logout jarak jauh gagal.',
    }[action],
    action === 'info' ? 401 : 400,
  )
  return result.data
}
const row = z.object({
  bid_s: z.string().regex(/^\d+$/).optional(),
  bid: z.int().positive().optional().catch(undefined),
  ts: z.int().positive().max(9999999999),
  sid: z.union([z.int(), z.string()]),
  mode: z.string().optional().catch(undefined),
  res: z.number().optional(),
  final: z.boolean().optional(),
  remake: z.boolean().optional(),
  k: z.int().optional(),
  d: z.int().optional(),
  a: z.int().optional(),
  hid_e: z.object({ n: z.string() }).nullish(),
})
export function normalize(data: unknown): Page {
  const raw = z
    .object({
      result: z.array(z.unknown()),
      pageInfo: z.record(z.string(), z.unknown()).nullish(),
    })
    .parse(data)
  const cursor = raw.pageInfo?.last_cursor ?? raw.pageInfo?.next_cursor
  const next =
    cursor && typeof cursor === 'string' && cursor !== '0' ? cursor : undefined
  let partial =
    (!!raw.pageInfo?.has_more && !next) ||
    (raw.result.length >= 20 && !next && raw.pageInfo?.has_more !== false)
  const items = raw.result.flatMap((x) => {
    const parsed = row.safeParse(x)
    if (!parsed.success) {
      partial = true
      return []
    }
    const r = parsed.data,
      id = r.bid_s ?? r.bid?.toString()
    if (!id) {
      partial = true
      return []
    }
    // Accept only explicit mode and finality. The upstream documentation does not define numeric game modes.
    const mode = r.mode?.toUpperCase() || 'UNKNOWN'
    const result = r.remake
      ? 'REMAKE'
      : r.res === 1
        ? 'WIN'
        : r.res === 0
          ? 'LOSS'
          : 'UNKNOWN'
    if (
      !['CLASSIC', 'BRAWL', 'RANKED', 'OTHER'].includes(mode) ||
      (mode === 'RANKED' && (r.final !== true || result === 'UNKNOWN'))
    )
      partial = true
    return [
      match.parse({
        id,
        at: new Date(r.ts * 1000).toISOString(),
        season: String(r.sid),
        mode,
        result,
        final: r.final === true,
        after: null,
        hero: r.hid_e?.n,
        kda: [r.k, r.d, r.a].every(Number.isInteger)
          ? [r.k, r.d, r.a].join('/')
          : undefined,
      }),
    ]
  })
  return { items, partial, next }
}
const gateway = 'https://app.web.moontontech.com/actgateway/battlereport/'
function statsHeaders(jwt: string) {
  return base
    ? { authorization: 'Bearer ' + jwt }
    : { ...common, authorization: jwt, 'x-token': jwt }
}
export class AuthorizedProvider implements Provider {
  private seasons = new WeakMap<
    Credentials,
    { sid: string | null; until: number }
  >()
  async resolveSeason(auth: Credentials) {
    const cached = this.seasons.get(auth)
    if (cached && cached.until > Date.now()) return cached.sid
    try {
      const res = await client.get(
        base ? base + '/season' : gateway + 'season/list',
        { headers: statsHeaders(auth.jwt) },
      )
      const response = checkResponse(
        res.status,
        res.data,
        res.headers['retry-after'],
      )
      const parsed = z
        .object({
          sids: z.array(z.coerce.number().int().positive()).min(1).max(500),
        })
        .safeParse(response.data)
      if (!parsed.success || response.code !== 0)
        throw new Problem('Season tidak tersedia.', 502)
      const sid = String(Math.max(...parsed.data.sids))
      this.seasons.set(auth, { sid, until: Date.now() + 300000 })
      return sid
    } catch (e) {
      if (e instanceof Problem && e.status === 401) throw e
      const delay = e instanceof Problem ? e.retry : 0
      this.seasons.set(auth, {
        sid: null,
        until: Date.now() + Math.max(delay, 60000),
      })
      return null
    }
  }
  async send(ids: Account) {
    await auth('send', ids)
  }
  async login(ids: Account, vc: string) {
    const data = z
      .object({ jwt: z.string().min(1) })
      .parse(await auth('login', ids, undefined, vc))
    return { ids, jwt: data.jwt }
  }
  async disconnect({ ids, jwt }: Credentials) {
    await auth('logout', ids, jwt)
  }
  async profile(credentials: Credentials) {
    const { ids, jwt } = credentials
    const data = z
      .object({
        roleId: z.coerce.string(),
        zoneId: z.coerce.string(),
        name: z.string(),
        rank_level: z.coerce.number().int().nullish(),
        sid: z.union([z.string(), z.int()]).nullish(),
      })
      .parse(await auth('info', ids, jwt))
    ensure(
      data.roleId === String(ids.role_id) &&
        data.zoneId === String(ids.zone_id),
      'Profil tidak cocok dengan ID akun.',
      401,
    )
    ensure(rank(data.rank_level), 'Rank belum tersedia. Coba lagi nanti.', 502)
    const sid =
      data.sid != null
        ? String(data.sid)
        : (season ?? (await this.resolveSeason(credentials)))
    if (sid)
      this.seasons.set(credentials, {
        sid,
        until: this.seasons.get(credentials)?.until ?? Date.now() + 300000,
      })
    return profile.parse({
      name: data.name,
      level: data.rank_level,
      season: sid,
      at: now(),
    })
  }
  async page(credentials: Credentials, cursor?: string) {
    const sid = this.seasons.get(credentials)?.sid
    if (!sid) return { items: [], partial: true }
    const url = base
      ? base + '/matches'
      : 'https://app.web.moontontech.com/actgateway/battlereport/matches/recent'
    const headers = statsHeaders(credentials.jwt)
    const res = await client.get(url, {
      params: { sid, limit: 20, last_cursor: cursor },
      headers,
    })
    const result = checkResponse(
      res.status,
      res.data,
      res.headers['retry-after'],
    )
    ensure(result.code === 0, 'Riwayat belum tersedia.', 502)
    return normalize(result.data)
  }
}
