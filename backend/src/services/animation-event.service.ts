import type { Match, Stats, Effect } from '../../../shared/src/types'
import { win, loss, special } from '../../../shared/src/effects'
import { rank, delta } from '../../../shared/src/rank'
export function sequence(
  before: number | null,
  after: number | null,
  old: Stats,
  current: Stats,
  matches: Match[],
  hit: boolean,
  linked = false,
) {
  const steps: Effect[] = []
  const a = rank(before),
    b = rank(after),
    diff = delta(before, after)
  const m = matches.at(-1)
  if (a && b && a.start !== b.start)
    steps.push(special(b.start > a.start ? 'up' : 'down', b.title))
  if (hit) steps.push(special('target'))
  if (matches.length > 1)
    steps.push(
      special(
        'summary',
        matches.length + ' MATCH • ' + current.streak + ' WIN STREAK',
      ),
    )
  else if (m)
    steps.push(
      m.result === 'WIN' ? win(current.streak) : loss(old.streak, current.lose),
    )
  if (m?.protection && linked) steps.push(special('protection'))
  else if (m?.bonus && linked) steps.push(special('bonus'))
  else if (diff !== null && (diff || linked))
    steps.push(
      special(
        diff > 0 ? 'plus' : diff < 0 ? 'minus' : 'same',
        diff ? (diff > 0 ? '+' : '') + diff + ' ★' : '',
      ),
    )
  return steps
}
