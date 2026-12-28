import type { Session, Match, Stats } from '../../../shared/src/types'
export function outcome(m: Match) {
  const edit = m.audit.at(-1)?.result
  return edit && edit !== 'ORIGINAL' ? edit : m.result
}
export function eligible(s: Session, m: Match) {
  return (
    m.mode === 'RANKED' &&
    m.final &&
    ['WIN', 'LOSS'].includes(m.result) &&
    m.season === s.baseline.season &&
    m.at > s.start &&
    (!s.end || m.at <= s.end) &&
    !s.watermark.includes(m.id)
  )
}
export function stats(s?: Session): Stats {
  let wins = 0,
    losses = 0,
    streak = 0,
    lose = 0,
    best = 0
  const last: string[] = []
  for (const m of s?.matches || []) {
    if (!s || !eligible(s, m)) continue
    const r = outcome(m)
    if (r === 'WIN') {
      wins++
      streak++
      lose = 0
      best = Math.max(streak, best)
    } else if (r === 'LOSS') {
      losses++
      lose++
      streak = 0
    } else continue
    last.push(r[0])
  }
  const total = wins + losses
  return {
    wins,
    losses,
    total,
    streak,
    lose,
    best,
    wr: total ? Math.round((1000 * wins) / total) / 10 : null,
    last: last.slice(-12),
  }
}
