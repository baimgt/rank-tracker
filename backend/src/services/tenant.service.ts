import type { Cue, Mode, Snapshot } from '../../../shared/src/types'
import { AuthorizedProvider } from '../providers/authorized.provider'
import type { Provider } from '../providers/provider.interface'
import { Controller } from './controller'
import {
  summarize,
  type StateSummary,
  type StorageHandle,
} from './storage.service'
import { isUserActive } from './user.service'

export type TenantControllers = Record<Mode, Controller>

export class TenantManager {
  private readonly loaded = new Map<string, TenantControllers>()
  private readonly pending = new Map<string, Promise<TenantControllers>>()
  private readonly apiFactory: () => Provider
  private emitFn: (tenantId: string, s: Snapshot, cue?: Cue) => void = () => {}

  constructor(
    readonly storage: StorageHandle,
    apiFactory: () => Provider = () => new AuthorizedProvider(),
  ) {
    this.apiFactory = apiFactory
    const def: TenantControllers = {
      LIVE: new Controller(storage.stores.LIVE, this.apiFactory(), (s, c) =>
        this.emitFn('default', s, c),
      ),
      DEMO: new Controller(storage.stores.DEMO, this.apiFactory(), (s, c) =>
        this.emitFn('default', s, c),
      ),
    }
    this.loaded.set('default', def)
  }

  setEmitter(fn: (tenantId: string, s: Snapshot, cue?: Cue) => void) {
    this.emitFn = fn
  }

  get default() {
    return this.loaded.get('default')!
  }

  async get(tenantId: string): Promise<TenantControllers> {
    const existing = this.loaded.get(tenantId)
    if (existing) return existing
    let promise = this.pending.get(tenantId)
    if (!promise) {
      promise = (async () => {
        const stores = await this.storage.openTenant(tenantId)
        const ctrls: TenantControllers = {
          LIVE: new Controller(stores.LIVE, this.apiFactory(), (s, c) =>
            this.emitFn(tenantId, s, c),
          ),
          DEMO: new Controller(stores.DEMO, this.apiFactory(), (s, c) =>
            this.emitFn(tenantId, s, c),
          ),
        }
        this.loaded.set(tenantId, ctrls)
        return ctrls
      })().finally(() => this.pending.delete(tenantId))
      this.pending.set(tenantId, promise)
    }
    return promise
  }

  drop(tenantId: string) {
    if (tenantId === 'default') return
    this.loaded.delete(tenantId)
  }

  async remove(tenantId: string) {
    this.drop(tenantId)
    await this.storage.deleteTenant(tenantId)
  }

  async summary(tenantId: string): Promise<StateSummary | null> {
    const existing = this.loaded.get(tenantId)
    if (existing) return summarize(existing.LIVE.store.value)
    return this.storage.readTenantSummary(tenantId)
  }

  tickAll(onExpired?: (tenantId: string) => void) {
    const now = Date.now()
    for (const [id, ctrls] of this.loaded.entries()) {
      if (id !== 'default') {
        const user = this.storage.users.findById(id)
        if (!user || !isUserActive(user, now)) {
          this.loaded.delete(id)
          onExpired?.(id)
          continue
        }
      }
      ctrls.LIVE.tick()
    }
  }
}
