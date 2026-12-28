import type { State, Simulation, Match } from '../../../shared/src/types'
import { rank, ranks } from '../../../shared/src/rank'
import { randomUUID } from 'node:crypto'
import { ingest } from '../services/match.service'
import { active, observe } from '../services/session.service'
import { stats } from '../services/statistics.service'
import { sequence } from '../services/animation-event.service'
export class MockProvider {
  simulate(d: State, input: Simulation) {
    const p = d.player,
      s = active(d)
    if (d.mode !== 'DEMO' || !p || !s) throw Error('demo')
    const start = Math.max(
      Date.now(),
      Date.parse(p.at) + 1,
      Date.parse(s.start) + 1,
    )
    if (input.event === 'SEASON') {
      observe(d, {
        name: p.name,
        at: new Date(start).toISOString(),
        level: 76,
        season: 'Demo ' + start,
      })
      return []
    }
    const old = stats(s),
      batch: Match[] = []
    let hit = false
    const kind = input.event
    const winning = !['LOSS', 'PROTECTION', 'DOWN', 'UNCHANGED'].includes(kind)
    const count = kind === 'STREAK' ? input.count : 1
    let level = p.level!
    for (let i = 0; i < count; i++) {
      const at = new Date(start + i).toISOString()
      const row = rank(level)!
      const change =
        kind === 'UP'
          ? (ranks.find((r) => r.start > row.start)?.start ?? level + 1)
          : kind === 'DOWN'
            ? row.start - 1
            : ['PROTECTION', 'UNCHANGED', 'CLASSIC', 'REMAKE'].includes(kind)
              ? level
              : level + (kind === 'BONUS' ? 2 : winning ? 1 : -1)
      level = Math.min(9999, Math.max(1, change))
      const m: Match = {
        id: randomUUID(),
        season: p.season,
        at,
        mode: kind === 'CLASSIC' ? 'CLASSIC' : 'RANKED',
        result: kind === 'REMAKE' ? 'REMAKE' : winning ? 'WIN' : 'LOSS',
        after: level,
        protection: kind === 'PROTECTION',
        bonus: kind === 'BONUS',
        final: true,
        audit: [],
      }
      batch.push(m)
      hit = observe(d, { ...p, at, level }) || hit
    }
    const fresh = ingest(s, batch)
    s.checkpoint = batch.at(-1)!.id
    return fresh.length
      ? sequence(p.level, level, old, stats(s), fresh.slice(-1), hit, true)
      : []
  }
}
