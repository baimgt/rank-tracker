import type { Match, Profile } from '../../../shared/src/types'
export type Account = { role_id: number; zone_id: number }
export type Credentials = { ids: Account; jwt: string }
export type Page = { items: Match[]; next?: string; partial: boolean }
export interface Provider {
  lastNote?: string
  retired?: boolean
  send(ids: Account): Promise<void>
  login(ids: Account, vc: string): Promise<Credentials>
  profile(auth: Credentials): Promise<Profile>
  page(auth: Credentials, cursor?: string): Promise<Page>
  disconnect(auth: Credentials): Promise<void>
}
