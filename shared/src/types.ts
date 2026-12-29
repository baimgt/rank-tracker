import type { z } from 'zod'
import type {
  profile,
  match,
  session,
  settings,
  state,
  simulation,
} from './schemas'
export type Profile = z.infer<typeof profile>
export type Match = z.infer<typeof match>
export type Session = z.infer<typeof session>
export type Style = z.infer<typeof settings>
export type State = z.infer<typeof state>
export type Mode = State['mode']
export type Simulation = z.infer<typeof simulation>
export type Stats = {
  wins: number
  losses: number
  total: number
  wr: number | null
  streak: number
  lose: number
  best: number
  last: string[]
}
export type Snapshot = {
  mode: Mode
  revision: number
  player: Profile | null
  style: Style
  status: string
  active: boolean
  edited: boolean
  stats: Stats | null
  partial: boolean
  baseline: number | null
  target: number | null
  sessionId: string | null
}
export type Panel = Snapshot &
  Pick<State, 'logs' | 'poll' | 'retention' | 'sessions'> & {
    connected: boolean
    nextSend: number
    nextSync: number
    overlayKey?: string
    overlayToken?: string
  }
export type Effect = {
  title: string
  animation: string
  color: string
  durationMs: number
  detail?: string
}
export type Cue = {
  id: string
  revision: number
  mode: Mode
  loss: boolean
  steps: Effect[]
}
