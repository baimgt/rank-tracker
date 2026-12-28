import type { Credentials, Provider } from '../providers/provider.interface'
import type { Match } from '../../../shared/src/types'
import { Problem } from '../config'
export async function history(
  api: Provider,
  auth: Credentials,
  since?: string,
) {
  const items: Match[] = []
  const cursors = new Set<string>()
  let cursor: string | undefined,
    partial = false
  for (let i = 0; i < 12; i++) {
    const page = await api.page(auth, cursor)
    items.push(...page.items)
    partial ||= page.partial
    if (!since || !page.next || page.items.some((m) => m.at <= since))
      return { items, partial }
    if (cursors.has(page.next)) break
    cursors.add(page.next)
    cursor = page.next
  }
  return { items, partial: true }
}
export function retryAt(error: unknown, attempt: number) {
  const err =
    error instanceof Problem ? error : new Problem('Koneksi MLBB gagal.', 502)
  return {
    status: err.status === 401 ? 'AUTH_REQUIRED' : 'STALE',
    wait: Math.max(
      err.retry,
      Math.min(120000, 5000 * 2 ** Math.min(attempt, 5) + Math.random() * 1000),
    ),
    message: err.message,
  }
}
