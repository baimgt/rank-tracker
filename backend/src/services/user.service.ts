import { mkdir, open, readFile, rename } from 'node:fs/promises'
import { randomBytes, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { Collection } from 'mongodb'
import { z } from 'zod'
import { safeEqual } from '../middleware/auth'

const userSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  code: z.string().min(6).max(64),
  overlayToken: z.string().min(16).max(64),
  months: z.int().min(1).max(60),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  revoked: z.boolean().default(false),
  note: z.string().trim().max(200).optional(),
})

export type UserRecord = z.infer<typeof userSchema>

export type UserDocument = UserRecord & { _id: string }

export type UserCollection = Pick<
  Collection<UserDocument>,
  'find' | 'replaceOne' | 'deleteOne'
>

export interface UserStore {
  load(): Promise<void>
  list(): UserRecord[]
  findById(id: string): UserRecord | undefined
  findByCode(code: string): UserRecord | undefined
  findByOverlayToken(token: string): UserRecord | undefined
  create(input: {
    name: string
    months: number
    note?: string
  }): Promise<UserRecord>
  extend(id: string, months: number): Promise<UserRecord | null>
  update(
    id: string,
    patch: { revoked?: boolean; name?: string; note?: string },
  ): Promise<UserRecord | null>
  remove(id: string): Promise<boolean>
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function normalizeCode(code: string) {
  return code.trim().toUpperCase().replace(/\s+/g, '')
}

export function generateAccessCode() {
  const bytes = randomBytes(12)
  let raw = ''
  for (let i = 0; i < 12; i++) raw += CODE_CHARS[bytes[i] % CODE_CHARS.length]
  return 'RC-' + raw.slice(0, 4) + '-' + raw.slice(4, 8) + '-' + raw.slice(8)
}

export function addMonths(from: Date, months: number) {
  const d = new Date(from.getTime())
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const lastDay = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate()
  d.setUTCDate(Math.min(day, lastDay))
  return d
}

export function isUserActive(u: UserRecord, now = Date.now()) {
  return !u.revoked && Date.parse(u.expiresAt) > now
}

export function userStatus(
  u: UserRecord,
  now = Date.now(),
): 'ACTIVE' | 'EXPIRED' | 'REVOKED' {
  if (u.revoked) return 'REVOKED'
  if (Date.parse(u.expiresAt) <= now) return 'EXPIRED'
  return 'ACTIVE'
}

abstract class BaseUserStore implements UserStore {
  protected items = new Map<string, UserRecord>()

  abstract load(): Promise<void>
  protected abstract saveRecord(record: UserRecord): Promise<void>
  protected abstract deleteRecord(id: string): Promise<void>

  list() {
    return [...this.items.values()].sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    )
  }

  findById(id: string) {
    return this.items.get(id)
  }

  findByCode(code: string) {
    const target = normalizeCode(code)
    if (!target) return undefined
    let match: UserRecord | undefined
    for (const u of this.items.values()) {
      if (safeEqual(normalizeCode(u.code), target)) match = u
    }
    return match
  }

  findByOverlayToken(token: string) {
    const clean = token.trim()
    if (!clean) return undefined
    let match: UserRecord | undefined
    for (const u of this.items.values()) {
      if (safeEqual(u.overlayToken, clean)) match = u
    }
    return match
  }

  async create(input: { name: string; months: number; note?: string }) {
    const now = new Date()
    let code = generateAccessCode()
    while (this.findByCode(code)) code = generateAccessCode()
    const note = input.note?.trim()
    const record = userSchema.parse({
      id: randomUUID(),
      name: input.name.trim(),
      code,
      overlayToken: randomBytes(18).toString('base64url'),
      months: input.months,
      createdAt: now.toISOString(),
      expiresAt: addMonths(now, input.months).toISOString(),
      revoked: false,
      ...(note ? { note } : {}),
    })
    await this.saveRecord(record)
    this.items.set(record.id, record)
    return record
  }

  async extend(id: string, months: number) {
    const existing = this.items.get(id)
    if (!existing) return null
    const base = new Date(Math.max(Date.now(), Date.parse(existing.expiresAt)))
    const updated = userSchema.parse({
      ...existing,
      months: Math.min(60, existing.months + months),
      expiresAt: addMonths(base, months).toISOString(),
      revoked: false,
    })
    await this.saveRecord(updated)
    this.items.set(id, updated)
    return updated
  }

  async update(
    id: string,
    patch: { revoked?: boolean; name?: string; note?: string },
  ) {
    const existing = this.items.get(id)
    if (!existing) return null
    const next: Record<string, unknown> = {
      ...existing,
      ...(patch.revoked !== undefined ? { revoked: patch.revoked } : {}),
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    }
    if (patch.note !== undefined) {
      const cleaned = patch.note.trim()
      if (cleaned) next.note = cleaned
      else delete next.note
    }
    const updated = userSchema.parse(next)
    await this.saveRecord(updated)
    this.items.set(id, updated)
    return updated
  }

  async remove(id: string) {
    if (!this.items.has(id)) return false
    await this.deleteRecord(id)
    this.items.delete(id)
    return true
  }
}

export class FileUserStore extends BaseUserStore {
  private readonly file: string
  constructor(private readonly root: string) {
    super()
    this.file = join(root, 'users.json')
  }

  async load() {
    await mkdir(this.root, { recursive: true })
    try {
      const raw = JSON.parse(await readFile(this.file, 'utf8'))
      const parsed = z.array(userSchema).parse(raw)
      this.items = new Map(parsed.map((u) => [u.id, u]))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
        this.items = new Map()
        return
      }
      throw e
    }
  }

  private async persistAll(next: Map<string, UserRecord>) {
    await mkdir(this.root, { recursive: true })
    const temp = this.file + '.tmp'
    const f = await open(temp, 'w', 0o600)
    try {
      await f.writeFile(JSON.stringify([...next.values()], null, 2))
      await f.sync()
    } finally {
      await f.close()
    }
    await rename(temp, this.file)
  }

  protected async saveRecord(record: UserRecord) {
    const next = new Map(this.items)
    next.set(record.id, record)
    await this.persistAll(next)
  }

  protected async deleteRecord(id: string) {
    const next = new Map(this.items)
    next.delete(id)
    await this.persistAll(next)
  }
}

export class MongoUserStore extends BaseUserStore {
  constructor(private readonly collection: UserCollection) {
    super()
  }

  async load() {
    const docs = await this.collection.find({}).toArray()
    this.items = new Map()
    for (const doc of docs) {
      const clean = { ...(doc as Record<string, unknown>) }
      if (clean.note === null) delete clean.note
      const parsed = userSchema.parse(clean)
      this.items.set(parsed.id, parsed)
    }
  }

  protected async saveRecord(record: UserRecord) {
    const clean = JSON.parse(JSON.stringify(record)) as UserRecord
    await this.collection.replaceOne({ _id: record.id }, clean, {
      upsert: true,
    })
  }

  protected async deleteRecord(id: string) {
    await this.collection.deleteOne({ _id: id })
  }
}
