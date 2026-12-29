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
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/json, text/plain, */*',
  DNT: '1',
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
  bid_s: z
    .union([z.string().regex(/^\d+$/), z.number().int().positive()])
    .transform(String)
    .optional()
    .catch(undefined),
  bid: z.int().positive().optional().catch(undefined),
  ts: z.coerce.number().int().positive().max(9999999999999),
  sid: z.union([z.int(), z.string()]).nullish(),
  mode: z.string().optional().catch(undefined),
  res: z.coerce.number().optional().catch(undefined),
  final: z.boolean().optional(),
  remake: z.boolean().optional(),
  k: z.int().nullish().catch(undefined),
  d: z.int().nullish().catch(undefined),
  a: z.int().nullish().catch(undefined),
  hid_e: z.object({ n: z.string().nullish() }).nullish().catch(undefined),
})
export function normalize(data: unknown, fallbackSeason?: string | null): Page {
  const raw = z
    .object({
      result: z.array(z.unknown()).nullish(),
      pageInfo: z.record(z.string(), z.unknown()).nullish(),
    })
    .parse(data)
  const list = raw.result ?? []
  const rawCursor =
    raw.pageInfo?.last_cursor ??
    raw.pageInfo?.next_cursor ??
    raw.pageInfo?.lastCursor ??
    raw.pageInfo?.nextCursor
  const cursor =
    typeof rawCursor === 'string'
      ? rawCursor.trim()
      : typeof rawCursor === 'number' && Number.isFinite(rawCursor)
        ? String(rawCursor)
        : ''
  const next = cursor && cursor !== '0' ? cursor : undefined
  let partial = raw.pageInfo?.has_more === true && !next
  const items = list.flatMap((x) => {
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
    // Moonton's battlereport/matches/recent returns completed Ranked matches without `mode` or `final` fields.
    // Respect explicit `mode` / `final` when provided; otherwise treat completed rows with `res` 0|1 as final Ranked.
    const mode = r.mode ? r.mode.toUpperCase() : 'RANKED'
    const result = r.remake
      ? 'REMAKE'
      : r.res === 1
        ? 'WIN'
        : r.res === 0
          ? 'LOSS'
          : 'UNKNOWN'
    const isFinal =
      r.final !== undefined ? r.final === true : result !== 'UNKNOWN'
    if (
      !['CLASSIC', 'BRAWL', 'RANKED', 'OTHER'].includes(mode) ||
      (mode === 'RANKED' && (!isFinal || result === 'UNKNOWN'))
    )
      partial = true
    const ms = r.ts > 9999999999 ? r.ts : r.ts * 1000
    const sid =
      r.sid != null
        ? String(r.sid)
        : fallbackSeason != null
          ? String(fallbackSeason)
          : null
    const hero = r.hid_e?.n || undefined
    const kda = [r.k, r.d, r.a].every(
      (v) => typeof v === 'number' && Number.isInteger(v),
    )
      ? [r.k, r.d, r.a].join('/')
      : undefined
    return [
      match.parse({
        id,
        at: new Date(ms).toISOString(),
        season: sid,
        mode,
        result,
        final: isFinal,
        after: null,
        ...(hero ? { hero } : {}),
        ...(kda ? { kda } : {}),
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
function parseSids(data: unknown) {
  const numArray = z.array(z.coerce.number().int().positive()).min(1).max(500)
  const direct = z
    .object({ sids: numArray })
    .safeParse(data)
  if (direct.success) return String(Math.max(...direct.data.sids))
  const listObj = z
    .object({
      list: z
        .array(z.object({ sid: z.coerce.number().int().positive() }))
        .min(1)
        .max(500),
    })
    .safeParse(data)
  if (listObj.success)
    return String(Math.max(...listObj.data.list.map((x) => x.sid)))
  const rawArr = numArray.safeParse(data)
  return rawArr.success ? String(Math.max(...rawArr.data)) : null
}
export class AuthorizedProvider implements Provider {
  lastNote?: string
  retired = false
  private seasons = new WeakMap<
    Credentials,
    { sid: string | null; until: number }
  >()
  async resolveSeason(auth: Credentials) {
    if (this.retired) return null
    const cached = this.seasons.get(auth)
    if (cached && cached.until > Date.now()) return cached.sid
    const urls = base
      ? [base + '/season', base + '/stats']
      : [gateway + 'season/list', gateway + 'stats']
    let delay = 0
    const notes: string[] = []
    for (const url of urls) {
      const tag = url.split('/').slice(-2).join('/')
      try {
        const res = await client.get(url, { headers: statsHeaders(auth.jwt) })
        if (res.status < 200 || res.status >= 300) notes.push(tag + ': HTTP ' + res.status)
        const response = checkResponse(
          res.status,
          res.data,
          res.headers['retry-after'],
        )
        if (response.code === 10407) {
          this.retired = true
          this.lastNote = 'Moonton battlereport nonaktif (10407)'
          this.seasons.set(auth, { sid: null, until: Date.now() + 86400000 })
          return null
        }
        const sid = response.code === 0 ? parseSids(response.data) : null
        if (sid) {
          this.lastNote = undefined
          this.seasons.set(auth, { sid, until: Date.now() + 300000 })
          return sid
        }
        notes.push(tag + ': code ' + response.code)
      } catch (e) {
        if (e instanceof Problem && e.status === 401) throw e
        if (e instanceof Problem && e.retry) delay = Math.max(delay, e.retry)
        if (!notes.some((n) => n.startsWith(tag + ':')))
          notes.push(tag + ': ' + (e instanceof Problem ? 'HTTP ' + e.status : 'error'))
      }
    }
    this.lastNote = notes.join(', ') || 'season kosong'
    this.seasons.set(auth, {
      sid: null,
      until: Date.now() + Math.max(delay, 60000),
    })
    return null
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
    if (this.retired) return { items: [], partial: false }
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
    if (result.code === 10407) {
      this.retired = true
      this.lastNote = 'Moonton battlereport nonaktif (10407)'
      return { items: [], partial: false }
    }
    ensure(result.code === 0, 'Riwayat belum tersedia.', 502)
    return normalize(result.data, sid)
  }
}
