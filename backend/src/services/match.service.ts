import type { Match, Session } from '../../../shared/src/types'
import { eligible } from './statistics.service'
const STAR_PREFIX = 'star:'
const RECONCILE_WINDOW_MS = 15 * 60 * 1000
export function ingest(s: Session, items: Match[]) {
  const byId = new Map(s.matches.map((m) => [m.id, m]))
  const fresh: Match[] = []
  for (const m of items) {
    const old = byId.get(m.id)
    if (!eligible(s, m)) {
      if (
        old &&
        m.final &&
        m.season === old.season &&
        (m.result === 'REMAKE' || ['CLASSIC', 'BRAWL'].includes(m.mode))
      )
        byId.delete(m.id)
      continue
    }
    if (!old && !m.id.startsWith(STAR_PREFIX)) {
      const mTime = Date.parse(m.at)
      const prov = [...byId.values()].find(
        (x) =>
          x.id.startsWith(STAR_PREFIX) &&
          x.result === m.result &&
          Math.abs(Date.parse(x.at) - mTime) <= RECONCILE_WINDOW_MS,
      )
      if (prov) {
        byId.delete(prov.id)
        const mergedBonus = m.bonus ?? prov.bonus
        const merged: Match = {
          ...m,
          after: m.after ?? prov.after,
          audit: prov.audit,
        }
        if (mergedBonus !== undefined) merged.bonus = mergedBonus
        byId.set(m.id, merged)
        continue
      }
    }
    if (!old) fresh.push(m)
    byId.set(m.id, { ...m, audit: old?.audit ?? [] })
  }
  s.matches = [...byId.values()].sort(
    (a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id),
  )
  if (s.matches.some((m, i) => s.matches[i - 1]?.at === m.at)) s.partial = true
  return fresh
}
