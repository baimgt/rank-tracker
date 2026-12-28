import { z } from 'zod'
export const themes = {
  'Luxury Gold': '#E9C47E',
  'Cyber Neon': '#42DCFF',
  'Mystic Purple': '#BB8DFF',
  'Crimson Esports': '#FF536B',
  'Immortal White': '#E6EDFF',
  'Emerald Gaming': '#52E5AC',
}
export const layouts = {
  compact: [800, 160],
  full: [640, 340],
  vertical: [360, 520],
  landscape: [1920, 1080],
  qhd: [2560, 1440],
  portrait: [1080, 1920],
}
export const modules = {
  emblem: 'Emblem',
  rank: 'Rank',
  stars: 'Bintang',
  nickname: 'Nickname',
  wins: 'Win',
  losses: 'Lose',
  wr: 'Win rate',
  streak: 'Streak',
  history: 'Riwayat',
  target: 'Target',
}
const percent = z.int().min(0).max(100),
  color = z.string().regex(/^#[a-f\d]{6}$/i)
export const settings = z.object({
  theme: z
    .enum(Object.keys(themes) as (keyof typeof themes)[])
    .default('Luxury Gold'),
  accent: color.default(themes['Luxury Gold']),
  background: color.default('#0B0E16'),
  dynamic: z.boolean().default(false),
  layout: z
    .enum(Object.keys(layouts) as (keyof typeof layouts)[])
    .default('full'),
  anchor: z
    .enum(['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'])
    .default('center'),
  x: z.int().min(-2560).max(2560).default(0),
  y: z.int().min(-1920).max(1920).default(0),
  scale: z.int().min(25).max(200).default(100),
  opacity: percent.default(95),
  margin: z.int().min(0).max(64).default(24),
  font: z
    .enum(['Segoe UI', 'Arial', 'Consolas', 'Georgia'])
    .default('Segoe UI'),
  visible: z
    .record(
      z.enum(Object.keys(modules) as (keyof typeof modules)[]),
      z.boolean(),
    )
    .default({
      rank: true,
      emblem: true,
      stars: true,
      nickname: false,
      wins: true,
      losses: true,
      wr: true,
      streak: true,
      target: true,
      history: true,
    }),
  enabled: z.boolean().default(true),
  aura: z.boolean().default(true),
  reduced: z.boolean().default(false),
  preset: z.enum(['economy', 'standard', 'cinematic']).default('standard'),
  volume: percent.default(50),
  sound: z.boolean().default(false),
  intensity: percent.default(60),
  duration: z.int().min(25).max(150).default(100),
})
const date = z.iso.datetime()
export const profile = z.object({
  name: z.string().trim().min(1).max(100),
  level: z.int().positive().nullable(),
  at: date,
  season: z.string().nullable(),
})
export const match = z.object({
  id: z.string().min(1).max(120),
  at: date,
  season: z.string().nullable(),
  mode: z.string(),
  final: z.boolean(),
  result: z.enum(['WIN', 'LOSS', 'UNKNOWN', 'REMAKE']),
  after: z.int().positive().nullable(),
  protection: z.boolean().optional(),
  bonus: z.boolean().optional(),
  hero: z.string().optional(),
  kda: z.string().optional(),
  audit: z
    .array(
      z.object({
        at: date,
        result: z.enum(['WIN', 'LOSS', 'IGNORE', 'ORIGINAL']),
        reason: z.string().trim().min(3).max(180),
      }),
    )
    .default([]),
})
export const session = z.object({
  id: z.string(),
  start: date,
  end: date.nullable(),
  baseline: profile,
  watermark: z.array(z.string()),
  checkpoint: z.string().nullable(),
  matches: z.array(match),
  points: z.array(profile),
  achieved: z.boolean(),
  partial: z.boolean(),
  target: z.int().min(1).max(9999).nullable(),
})
export const state = z.object({
  schemaVersion: z.literal(1),
  mode: z.enum(['LIVE', 'DEMO']),
  revision: z.int().nonnegative(),
  owner: z.string().nullable(),
  player: profile.nullable(),
  sessions: z.array(session),
  style: settings,
  target: z.int().min(1).max(9999).nullable(),
  logs: z.array(z.object({ at: date, message: z.string() })),
  poll: z.int().min(60).max(600),
  retention: z.int().min(1).max(500),
})
export const simulation = z.object({
  event: z.enum([
    'WIN',
    'LOSS',
    'PROTECTION',
    'BONUS',
    'UP',
    'DOWN',
    'STREAK',
    'UNCHANGED',
    'SEASON',
    'CLASSIC',
    'REMAKE',
  ]),
  count: z.int().min(1).max(100).default(1),
})
