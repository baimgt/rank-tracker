import { mkdir, readFile, open, rename, copyFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { MongoClient, type Collection } from 'mongodb'
import { state, settings } from '../../../shared/src/schemas'
import { rank } from '../../../shared/src/rank'
import type { State, Mode } from '../../../shared/src/types'
import { now } from './session.service'
import { stats } from './statistics.service'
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
  _id: Mode
  updatedAt: Date
  summary: StateSummary
}
export type StateCollection = Pick<
  Collection<StateDocument>,
  'findOne' | 'replaceOne'
>
export type StorageHandle = {
  kind: 'mongodb' | 'file'
  label: string
  stores: Record<Mode, StateStore>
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
function migrate(raw: unknown): unknown {
  if (raw && typeof raw === 'object' && 'schemaVersion' in raw) {
    const obj = { ...(raw as Record<string, unknown>) }
    if (obj.schemaVersion === 0) {
      obj.schemaVersion = 1
      obj.retention ??= 100
      obj.poll ??= 60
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
  constructor(
    private readonly collection: StateCollection,
    readonly mode: Mode,
  ) {
    this.value = initial(mode)
  }
  async load() {
    const doc = await this.collection.findOne({ _id: this.mode })
    if (!doc) {
      await this.commit(this.value)
      return
    }
    let valid: State
    try {
      valid = state.parse(migrate(doc))
    } catch {
      throw Error(
        'Data MongoDB untuk mode ' +
          this.mode +
          ' tidak valid. Dokumen asli dipertahankan.',
      )
    }
    if (valid.mode !== this.mode)
      throw Error('Mode dokumen MongoDB tidak cocok: ' + this.mode)
    this.value = valid
  }
  async commit(next: State, _purge = false) {
    const valid = state.parse({ ...next, revision: this.value.revision + 1 })
    if (valid.mode !== this.mode) throw Error('mode')
    const doc: StateDocument = {
      ...valid,
      _id: this.mode,
      updatedAt: new Date(),
      summary: summarize(valid),
    }
    await this.collection.replaceOne({ _id: this.mode }, doc, { upsert: true })
    this.value = valid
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
    })
    try {
      await client.connect()
      const db = client.db(dbName)
      await db.command({ ping: 1 })
      const collection = db.collection<StateDocument>('states')
      const stores: Record<Mode, StateStore> = {
        LIVE: new MongoStore(collection, 'LIVE'),
        DEMO: new MongoStore(collection, 'DEMO'),
      }
      await Promise.all(Object.values(stores).map((s) => s.load()))
      return {
        kind: 'mongodb',
        label: 'MongoDB (' + dbName + ')',
        stores,
        close: () => client.close(),
      }
    } catch (err) {
      await client.close().catch(() => {})
      throw err
    }
  }
  const unlock = await writerLock(options.root)
  try {
    const stores: Record<Mode, StateStore> = {
      LIVE: new Store(options.root, 'LIVE'),
      DEMO: new Store(options.root, 'DEMO'),
    }
    await Promise.all(Object.values(stores).map((s) => s.load()))
    return {
      kind: 'file',
      label: 'JSON lokal (' + options.root + ')',
      stores,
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
