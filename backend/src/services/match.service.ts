import type { Match, Session } from '../../../shared/src/types'
import { eligible } from './statistics.service'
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
    if (!old) fresh.push(m)
    byId.set(m.id, { ...m, audit: old?.audit ?? [] })
  }
  s.matches = [...byId.values()].sort(
    (a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id),
  )
  if (s.matches.some((m, i) => s.matches[i - 1]?.at === m.at)) s.partial = true
  return fresh
}
