import { mkdir, readFile, open, rename, copyFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { MongoClient, type Collection } from 'mongodb'
import { ZodError } from 'zod'
import { state, settings } from '../../../shared/src/schemas'
import { rank } from '../../../shared/src/rank'
import type { State, Mode } from '../../../shared/src/types'
import { now } from './session.service'
import { stats } from './statistics.service'
import {
  FileUserStore,
  MongoUserStore,
  type UserDocument,
  type UserStore,
} from './user.service'

export interface StateStore {
  readonly mode: Mode
  value: State
  load(): Promise<void>
  commit(next: State, purge?: boolean): Promise<void>
}

export type StateSummary = {
  rank: string | null
  stars: number | null
  active: boolean
  sessionId: string | null
  wins: number
  losses: number
  total: number
  streak: number
  loseStreak: number
  bestStreak: number
  wr: number | null
  sessionsCount: number
}

export type StateDocument = State & {
  _id: string
  tenantId?: string
  updatedAt: Date
  summary: StateSummary
}

export type StateCollection = Pick<
  Collection<StateDocument>,
  'findOne' | 'replaceOne' | 'deleteMany'
>

export type StorageHandle = {
  kind: 'mongodb' | 'file'
  label: string
  stores: Record<Mode, StateStore>
  users: UserStore
  openTenant(tenantId: string): Promise<Record<Mode, StateStore>>
  deleteTenant(tenantId: string): Promise<void>
  readTenantSummary(tenantId: string): Promise<StateSummary | null>
  close(): Promise<void>
}

export function initial(mode: Mode): State {
  const demo = mode === 'DEMO'
  return {
    schemaVersion: 1,
    mode,
    revision: 0,
    owner: demo ? 'demo' : null,
    player: demo
      ? { name: 'SkyRift', level: 214, season: 'Demo 1', at: now() }
      : null,
    sessions: [],
    style: settings.parse({}),
    target: 236,
    logs: [],
    poll: 60,
    retention: 100,
  }
}

export function log(d: State, message: string) {
  d.logs = [{ at: now(), message }, ...d.logs].slice(0, 100)
}

function sanitizeMatch(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw
  const m = { ...(raw as Record<string, unknown>) }
  for (const key of ['protection', 'bonus', 'hero', 'kda'] as const) {
    if (m[key] === null) delete m[key]
  }
  return m
}

function migrate(raw: unknown): unknown {
  if (raw && typeof raw === 'object' && 'schemaVersion' in raw) {
    const obj = { ...(raw as Record<string, unknown>) }
    if (obj.schemaVersion === 0) {
      obj.schemaVersion = 1
      obj.retention ??= 100
      obj.poll ??= 60
    }
    if (Array.isArray(obj.sessions)) {
      obj.sessions = obj.sessions.map((s) => {
        if (!s || typeof s !== 'object') return s
        const sess = { ...(s as Record<string, unknown>) }
        if (Array.isArray(sess.matches)) {
          sess.matches = sess.matches.map(sanitizeMatch)
        }
        return sess
      })
    }
    return obj
  }
  return raw
}

export function summarize(d: State): StateSummary {
  const latest = d.sessions.at(-1)
  const st = stats(latest)
  const r = rank(d.player?.level)
  return {
    rank: r?.title ?? null,
    stars: r?.stars ?? null,
    active: !!latest && !latest.end,
    sessionId: latest?.id ?? null,
    wins: st.wins,
    losses: st.losses,
    total: st.total,
    streak: st.streak,
    loseStreak: st.lose,
    bestStreak: st.best,
    wr: st.wr,
    sessionsCount: d.sessions.length,
  }
}

export function resolveDbName(uri: string, explicit?: string) {
  if (explicit?.trim()) return explicit.trim()
  try {
    const pathname = new URL(uri).pathname.replace(/^\/+/, '')
    if (pathname) return decodeURIComponent(pathname)
  } catch {
    // Fallback to default database name if URI parsing fails.
  }
  return 'rankcast'
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
function assertTenantId(tenantId: string) {
  if (tenantId !== 'default' && !UUID_RE.test(tenantId))
    throw Error('ID tenant tidak valid.')
}
export function tenantDocId(tenantId: string, mode: Mode) {
  assertTenantId(tenantId)
  return tenantId === 'default' ? mode : 'u:' + tenantId + ':' + mode
}

export class Store implements StateStore {
  dir: string
  file: string
  value: State
  constructor(
    root: string,
    readonly mode: Mode,
  ) {
    this.dir = join(root, mode)
    this.file = join(this.dir, 'state.json')
    this.value = initial(mode)
  }
  async load() {
    await mkdir(join(this.dir, 'backups'), { recursive: true })
    let damaged = false
    for (const file of [
      this.file,
      this.file + '.tmp',
      ...['last', 'older'].map((n) => join(this.dir, 'backups', n + '.json')),
    ]) {
      try {
        const parsed = migrate(JSON.parse(await readFile(file, 'utf8')))
        const valid = state.parse(parsed)
        if (valid.mode !== this.mode) throw Error('mode')
        this.value = valid
        if (file !== this.file) {
          if (damaged)
            await rename(this.file, this.file + '.corrupt-' + Date.now()).catch(
              (e) => {
                if (e.code !== 'ENOENT') throw e
              },
            )
          log(valid, 'Pemulihan dari cadangan. Periksa kembali sesi terakhir.')
          await this.commit(valid)
        }
        return
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') damaged = true
      }
    }
    if (damaged)
      throw Error(
        'Data rusak dan cadangan tidak valid. File asli dipertahankan.',
      )
    await this.commit(this.value)
  }
  async commit(next: State, purge = false) {
    const valid = state.parse({ ...next, revision: this.value.revision + 1 })
    if (valid.mode !== this.mode) throw Error('mode')
    const temp = this.file + '.tmp',
      last = join(this.dir, 'backups', 'last.json'),
      older = join(this.dir, 'backups', 'older.json')
    const f = await open(temp, 'w', 0o600)
    try {
      await f.writeFile(JSON.stringify(valid))
      await f.sync()
    } finally {
      await f.close()
    }
    const optional = (err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw err
    }
    if (purge) {
      await rm(last, { force: true })
      await rm(older, { force: true })
    } else {
      await copyFile(last, older).catch(optional)
      await copyFile(this.file, last).catch(optional)
    }
    await rename(temp, this.file)
    this.value = valid
  }
}

export class MongoStore implements StateStore {
  value: State
  private readonly docId: string
  constructor(
    private readonly collection: StateCollection,
    readonly mode: Mode,
    readonly tenantId = 'default',
  ) {
    this.docId = tenantDocId(tenantId, mode)
    this.value = initial(mode)
  }
  async load() {
    const doc = await this.collection.findOne({ _id: this.docId })
    if (!doc) {
      await this.commit(this.value)
      return
    }
    let valid: State
    try {
      valid = state.parse(migrate(doc))
    } catch (err) {
      const detail =
        err instanceof ZodError && err.issues[0]
          ? ' (' +
            (err.issues[0].path.join('.') || 'root') +
            ': ' +
            err.issues[0].message +
            ')'
          : ''
      throw Error(
        'Data MongoDB untuk mode ' +
          this.mode +
          ' tidak valid' +
          detail +
          '. Dokumen asli dipertahankan.',
      )
    }
    if (valid.mode !== this.mode)
      throw Error('Mode dokumen MongoDB tidak cocok: ' + this.mode)
    this.value = valid
  }
  async commit(next: State, _purge = false) {
    const valid = state.parse({ ...next, revision: this.value.revision + 1 })
    if (valid.mode !== this.mode) throw Error('mode')
    const clean = JSON.parse(JSON.stringify(valid)) as State
    const doc: StateDocument = {
      ...clean,
      _id: this.docId,
      tenantId: this.tenantId,
      updatedAt: new Date(),
      summary: summarize(clean),
    }
    await this.collection.replaceOne({ _id: this.docId }, doc, { upsert: true })
    this.value = clean
  }
}

export async function createStorage(options: {
  root: string
  mongoUri: string | null
  mongoDb?: string
}): Promise<StorageHandle> {
  if (options.mongoUri) {
    const dbName = resolveDbName(options.mongoUri, options.mongoDb)
    const client = new MongoClient(options.mongoUri, {
      serverSelectionTimeoutMS: 10000,
      ignoreUndefined: true,
    })
    try {
      await client.connect()
      const db = client.db(dbName)
      await db.command({ ping: 1 })
      const collection = db.collection<StateDocument>('states')
      const usersCol = db.collection<UserDocument>('users')
      const users = new MongoUserStore(usersCol)
      const stores: Record<Mode, StateStore> = {
        LIVE: new MongoStore(collection, 'LIVE', 'default'),
        DEMO: new MongoStore(collection, 'DEMO', 'default'),
      }
      await Promise.all([
        users.load(),
        ...Object.values(stores).map((s) => s.load()),
      ])
      return {
        kind: 'mongodb',
        label: 'MongoDB (' + dbName + ')',
        stores,
        users,
        async openTenant(tenantId: string) {
          assertTenantId(tenantId)
          if (tenantId === 'default') return stores
          const next: Record<Mode, StateStore> = {
            LIVE: new MongoStore(collection, 'LIVE', tenantId),
            DEMO: new MongoStore(collection, 'DEMO', tenantId),
          }
          await Promise.all(Object.values(next).map((s) => s.load()))
          return next
        },
        async deleteTenant(tenantId: string) {
          assertTenantId(tenantId)
          if (tenantId === 'default') return
          await collection.deleteMany({
            _id: {
              $in: [
                tenantDocId(tenantId, 'LIVE'),
                tenantDocId(tenantId, 'DEMO'),
              ],
            },
          })
        },
        async readTenantSummary(tenantId: string) {
          const doc = await collection.findOne({
            _id: tenantDocId(tenantId, 'LIVE'),
          })
          if (!doc) return null
          return doc.summary ?? summarize(state.parse(migrate(doc)))
        },
        close: () => client.close(),
      }
    } catch (err) {
      await client.close().catch(() => {})
      throw err
    }
  }
  const unlock = await writerLock(options.root)
  try {
    const users = new FileUserStore(options.root)
    const stores: Record<Mode, StateStore> = {
      LIVE: new Store(options.root, 'LIVE'),
      DEMO: new Store(options.root, 'DEMO'),
    }
    await Promise.all([
      users.load(),
      ...Object.values(stores).map((s) => s.load()),
    ])
    return {
      kind: 'file',
      label: 'JSON lokal (' + options.root + ')',
      stores,
      users,
      async openTenant(tenantId: string) {
        assertTenantId(tenantId)
        if (tenantId === 'default') return stores
        const dir = join(options.root, 'users', tenantId)
        const next: Record<Mode, StateStore> = {
          LIVE: new Store(dir, 'LIVE'),
          DEMO: new Store(dir, 'DEMO'),
        }
        await Promise.all(Object.values(next).map((s) => s.load()))
        return next
      },
      async deleteTenant(tenantId: string) {
        assertTenantId(tenantId)
        if (tenantId === 'default') return
        await rm(join(options.root, 'users', tenantId), {
          recursive: true,
          force: true,
        })
      },
      async readTenantSummary(tenantId: string) {
        assertTenantId(tenantId)
        const file =
          tenantId === 'default'
            ? join(options.root, 'LIVE', 'state.json')
            : join(options.root, 'users', tenantId, 'LIVE', 'state.json')
        try {
          const parsed = state.parse(
            migrate(JSON.parse(await readFile(file, 'utf8'))),
          )
          return summarize(parsed)
        } catch {
          return null
        }
      },
      close: unlock,
    }
  } catch (err) {
    await unlock().catch(() => {})
    throw err
  }
}

export async function writerLock(root: string) {
  await mkdir(root, { recursive: true })
  const file = join(root, 'writer.lock')
  for (let i = 0; i < 2; i++) {
    try {
      const f = await open(file, 'wx')
      await f.writeFile(String(process.pid))
      await f.close()
      return () => rm(file, { force: true })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      const pid = Number(await readFile(file, 'utf8'))
      try {
        process.kill(pid, 0)
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ESRCH') {
          await rm(file, { force: true })
          continue
        }
        throw err
      }
      throw Error('RankCast sudah berjalan.')
    }
  }
  throw Error('Gagal mengunci penyimpanan')
}
