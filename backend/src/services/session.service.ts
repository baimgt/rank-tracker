import { randomUUID } from 'node:crypto'
import type { State, Session, Profile } from '../../../shared/src/types'
import { rank } from '../../../shared/src/rank'
export const now = () => new Date().toISOString()
export function active(d: State) {
  const s = d.sessions.at(-1)
  return s && !s.end ? s : undefined
}
export function begin(d: State, ids: string[] = [], at = now()) {
  if (!d.player) throw Error('profile')
  const prev = active(d)
  if (prev) prev.end = at
  const s: Session = {
    id: randomUUID(),
    start: at,
    end: null,
    baseline: d.player,
    watermark: ids,
    checkpoint: ids[0] ?? null,
    matches: [],
    points: [d.player],
    achieved: false,
    target: d.target,
    partial: false,
  }
  d.sessions.push(s)
  d.sessions = d.sessions.slice(-d.retention)
  reached(s, d.player)
  return s
}
export function reached(s: Session, p: Profile) {
  if (
    s.target !== null &&
    rank(p.level) &&
    p.level! >= s.target &&
    !s.achieved
  ) {
    s.achieved = true
    return true
  }
  return false
}
export function observe(d: State, p: Profile) {
  const s = active(d)
  d.player = p
  if (!s) return false
  if (s.baseline.season !== p.season) {
    s.end = p.at
    return false
  }
  if (s.points.at(-1)?.level !== p.level) s.points.push(p)
  return reached(s, p)
}
