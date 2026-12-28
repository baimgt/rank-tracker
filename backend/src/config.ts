import 'dotenv/config'
import { z } from 'zod'
import config from '../config/streak-effects.json'
const durations = { durationMs: z.number().min(300).max(10000) }
const sorted = (values: number[]) =>
  values.every((v, i) => i === 0 || v > values[i - 1])
z.object({
  tiers: z
    .array(
      z.object({
        ...durations,
        threshold: z.int().positive(),
        color: z.string().regex(/^#[\da-f]{6}$/i),
        sound: z.string().regex(/^[a-z_]+\.mp3$/),
      }),
    )
    .length(13)
    .refine((t) => sorted(t.map((x) => x.threshold))),
  auras: z
    .array(z.object({ min: z.int() }))
    .length(9)
    .refine((t) => sorted(t.map((x) => x.min))),
  broken: z
    .array(z.object({ ...durations, minPrevious: z.int() }))
    .length(9)
    .refine((t) => sorted(t.map((x) => x.minPrevious))),
}).parse(config)
export const port = z.coerce
  .number()
  .int()
  .min(1024)
  .max(65535)
  .parse(process.env.PORT || 3001)
export const spaceHost = process.env.SPACE_HOST?.trim() || null
export const renderUrl = process.env.RENDER_EXTERNAL_URL?.trim() || null
export const host =
  process.env.HOST?.trim() ||
  (spaceHost || renderUrl || process.env.RENDER ? '0.0.0.0' : '127.0.0.1')
function parseOrigin(raw: string) {
  const normalized = /^https?:\/\//i.test(raw) ? raw : 'https://' + raw
  const url = new URL(normalized)
  if (!['http:', 'https:'].includes(url.protocol))
    throw Error('PUBLIC_ORIGIN harus memakai http:// atau https://.')
  return url
}
export const publicOrigins = Array.from(
  new Map(
    [
      ...(process.env.PUBLIC_ORIGIN || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      ...(spaceHost ? [spaceHost] : []),
      ...(renderUrl ? [renderUrl] : []),
    ]
      .map(parseOrigin)
      .map((u) => [u.origin, u] as const),
  ).values(),
)
export const isHfSpace =
  !!spaceHost || publicOrigins.some((u) => u.hostname.endsWith('.hf.space'))
export const root = process.env.RANKCAST_DATA || 'backend/data'
export const season = process.env.MLBB_SEASON_ID || null
export const mongoUri = process.env.MONGODB_URI?.trim() || null
if (mongoUri && !/^mongodb(\+srv)?:\/\//.test(mongoUri))
  throw Error(
    'MONGODB_URI tidak valid. Gunakan awalan mongodb:// atau mongodb+srv://.',
  )
export const mongoDb = process.env.MONGODB_DB?.trim() || undefined
export const dashboardPassword = process.env.DASHBOARD_PASSWORD?.trim() || null
export const overlayKey = process.env.OVERLAY_KEY?.trim() || null
export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly retry = 0,
  ) {
    super(message)
  }
}
export function ensure(ok: unknown, msg: string, status = 400): asserts ok {
  if (!ok) throw new Problem(msg, status)
}
