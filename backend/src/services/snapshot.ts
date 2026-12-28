import type { State, Snapshot } from '../../../shared/src/types'
import { stats } from './statistics.service'
export function snapshot(d: State, status: string): Snapshot {
  const s = d.sessions.at(-1)
  const player = d.player
    ? { ...d.player, name: d.style.visible.nickname ? d.player.name : '' }
    : null
  const partial = !!s?.partial || status === 'PARTIAL'
  return {
    mode: d.mode,
    revision: d.revision,
    player,
    status,
    style: d.style,
    sessionId: s?.id ?? null,
    active: !!s && !s.end,
    edited: !!s?.matches.some(
      (m) => m.audit.length && m.audit.at(-1)?.result !== 'ORIGINAL',
    ),
    partial,
    stats: s && (!partial || s.matches.length > 0) ? stats(s) : null,
    baseline:
      s && s.baseline.season === player?.season ? s.baseline.level : null,
    target: d.target,
  }
}
