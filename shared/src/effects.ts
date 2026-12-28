import config from '../../backend/config/streak-effects.json'
import type { Effect } from './types'
export const { tiers, broken, auras } = config
export const aura = (n: number) => auras.findLast((t) => n >= t.min)!.effect
export function win(n: number): Effect {
  const m = tiers.find((t) => n === t.threshold)
  return {
    ...(m || {
      animation: 'victory',
      color: '#52E5A7',
      title: 'VICTORY',
      durationMs: 2200,
    }),
    detail: 'VICTORY  /  ' + n + ' WIN STREAK',
  }
}
export function loss(n: number, l = 1): Effect {
  return {
    ...(broken.findLast((t) => n >= t.minPrevious) || broken[0]),
    color: '#FF657B',
    detail: n
      ? 'DEFEAT  /  ' + n + ' WIN STREAK'
      : l >= 3
        ? l + ' LOSE STREAK'
        : 'RANKED',
  }
}
export const extra = {
  up: ['RANK UP', 'gold_lightning', '#E9C47E', 5000],
  down: ['RANK DOWN', 'fire_fade', '#FF657B', 2500],
  target: ['TARGET ACHIEVED', 'royal_dragon', '#FFE2A0', 4000],
  bonus: ['STAR BONUS', 'celestial_burst', '#FFDD91', 2000],
  protection: ['STAR PROTECTED', 'shield', '#62DFFF', 2000],
  plus: ['STAR UP', 'star_halo', '#55E5A5', 800],
  minus: ['STAR DOWN', 'crystal_break', '#FF657B', 800],
  same: ['BINTANG TETAP', 'still', '#FFFFFF', 1000],
  summary: ['HASIL BARU', 'double_wave', '#B0DFFF', 2000],
} as const
export function special(key: keyof typeof extra, detail = ''): Effect {
  const [title, animation, color, durationMs] = extra[key]
  return { title, animation, color, durationMs, detail }
}
export function timeline(steps: Effect[], speed = 100) {
  const factor = Math.min(
    speed / 100,
    10000 / steps.reduce((t, e) => t + e.durationMs, 0),
  )
  return steps.map((e) => ({
    ...e,
    durationMs: Math.floor(e.durationMs * factor),
  }))
}
