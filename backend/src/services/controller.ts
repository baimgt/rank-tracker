import { createHash } from 'node:crypto'
import { z } from 'zod'
import type {
  State,
  Panel,
  Effect,
  Cue,
  Snapshot,
  Match,
} from '../../../shared/src/types'
import { settings, simulation, match } from '../../../shared/src/schemas'
import { rank, delta } from '../../../shared/src/rank'
import { special } from '../../../shared/src/effects'
import { ensure, Problem } from '../config'
import type { Provider, Credentials } from '../providers/provider.interface'
import { MockProvider } from '../providers/mock.provider'
import { type StateStore, initial, log } from './storage.service'
import { active, begin, observe, now, reached } from './session.service'
import { snapshot } from './snapshot'
import { history, retryAt } from './sync.service'
import { stats } from './statistics.service'
import { ingest } from './match.service'
import { sequence } from './animation-event.service'
const account = z.object({
  role: z.string().regex(/^[1-9]\d{0,14}$/),
  zone: z.string().regex(/^[1-9]\d{0,7}$/),
})
const key = (role: string, zone: string) =>
  createHash('sha256')
    .update(role + '-' + zone)
    .digest('hex')
export class Controller {
  auth?: Credentials
  pending = ''
  attempts = 0
  nextSend = 0
  nextSync = 0
  failures = 0
  blockedUntil = 0
  busy = false
  status: string
  get demo() {
    return this.store.mode === 'DEMO'
  }
  constructor(
    readonly store: StateStore,
    readonly api: Provider,
    readonly emit: (s: Snapshot, c?: Cue) => void,
  ) {
    this.status = this.demo
      ? 'DEMO'
      : store.value.player
        ? 'AUTH_REQUIRED'
        : 'DISCONNECTED'
  }
  view() {
    return snapshot(this.store.value, this.status)
  }
  panel(): Panel {
    const { logs, sessions, player, poll, retention } = this.store.value
    return {
      ...this.view(),
      player,
      logs,
      sessions,
      poll,
      retention,
      connected: this.demo || (!!this.auth && this.status !== 'AUTH_REQUIRED'),
      nextSend: this.nextSend,
      nextSync: this.nextSync,
    }
  }
  tick() {
    if (
      this.auth &&
      !this.busy &&
      this.status !== 'AUTH_REQUIRED' &&
      this.nextSync <= Date.now()
    )
      this.run('sync', {}).catch(() => {
        if (this.nextSync <= Date.now()) this.nextSync = Date.now() + 60000
      })
  }
  async sync(d: State, creds: Credentials, baseline = false) {
    const before = d.player
    const p = await this.api.profile(creds)
    const s = active(d)
    const old = stats(s)
    const ended = d.sessions.at(-1)
    const backfill =
      !s && ended?.end && Date.now() - Date.parse(ended.end) < 600000
        ? ended
        : undefined
    let items: Match[] = [],
      partial = true
    let retry = 0
    if (this.api.retired) {
      partial = false
      if (!d.logs.some((l) => l.message.includes('(10407)')))
        log(
          d,
          'API riwayat Moonton nonaktif (10407). Pelacakan WIN/LOSE, WS & animasi aktif lewat perubahan bintang.',
        )
    } else if (s || baseline || backfill) {
      try {
        const page = await history(
          this.api,
          creds,
          baseline ? undefined : (s || backfill)?.start,
        )
        items = page.items
        partial = this.api.retired ? false : page.partial || !p.season
      } catch (err) {
        if (err instanceof Problem && err.status === 401) throw err
        retry = err instanceof Problem ? err.retry : 0
        const detail =
          err instanceof Problem ? ' (' + err.status + ')' : ''
        log(d, 'Riwayat belum tersedia' + detail + '. Menggunakan deteksi bintang.')
      }
    }
    if (!p.season && before?.season && !this.api.retired) {
      p.season = before.season
      partial = true
    }
    if (s && s.baseline.season === null && p.season) {
      if (s.matches.every((m) => m.id.startsWith('star:'))) {
        s.baseline = { ...s.baseline, season: p.season }
        for (const m of s.matches) if (m.season === null) m.season = p.season
      }
    }
    const seasonChanged =
      !!before?.season && !!p.season && p.season !== before.season
    const hit = observe(d, p)
    let fresh: Match[] = []
    if (s && !seasonChanged) {
      s.partial = partial
      fresh = ingest(s, items)
      s.checkpoint = items[0]?.id ?? s.checkpoint
      if (fresh.length === 1 && fresh[0].after === null && p.level !== null) {
        const stored = s.matches.find((m) => m.id === fresh[0].id)
        if (stored) stored.after = p.level
        fresh[0].after = p.level
      }
      if (
        !baseline &&
        fresh.length === 0 &&
        before?.level != null &&
        p.level != null &&
        p.level !== before.level
      ) {
        const pTime = Date.parse(p.at)
        const alreadyTracked = s.matches.some(
          (m) =>
            !m.id.startsWith('star:') &&
            m.after === p.level &&
            Math.abs(Date.parse(m.at) - pTime) <= 300000,
        )
        if (!alreadyTracked) {
          const won = p.level > before.level
          const starDiff = delta(before.level, p.level)
          const at = new Date(
            Math.max(pTime, Date.parse(s.start) + 1),
          ).toISOString()
          const prov = match.parse({
            id: 'star:' + at + ':' + before.level + ':' + p.level,
            at,
            season: s.baseline.season,
            mode: 'RANKED',
            final: true,
            result: won ? 'WIN' : 'LOSS',
            after: p.level,
            ...(won && starDiff !== null && starDiff > 1
              ? { bonus: true }
              : {}),
            audit: [],
          })
          fresh = ingest(s, [prov])
        }
      }
      if (s.partial && this.status !== 'PARTIAL') {
        const note = !p.season && this.api.lastNote ? ' (' + this.api.lastNote + ')' : ''
        log(
          d,
          'Riwayat API belum lengkap' +
            note +
            '. Hasil dicatat dari perubahan bintang.',
        )
      }
    }
    if (backfill && backfill.baseline.season === p.season) {
      backfill.partial = partial
      ingest(backfill, items)
    }
    if (seasonChanged) log(d, 'Season berubah. Mulai sesi baru.')
    this.failures = 0
    this.nextSync = Date.now() + Math.max(d.poll * 1000, retry)
    this.status = s?.partial || (baseline && partial) ? 'PARTIAL' : 'CONNECTED'
    if (retry) this.blockedUntil = Date.now() + retry
    if (this.status === 'PARTIAL' && retry)
      log(d, 'Batas API riwayat tercapai. Menunggu sebelum mencoba lagi.')
    if (baseline) {
      const created = begin(
        d,
        items.filter((m) => m.final).map((m) => m.id),
      )
      created.partial = partial
      this.status = partial ? 'PARTIAL' : 'CONNECTED'
      return []
    }
    if (!s || seasonChanged || !before) return []
    const late = fresh.length && s.matches.at(-1)?.id !== fresh.at(-1)?.id
    if (late || fresh.length > 1)
      return [
        ...(hit ? [special('target')] : []),
        special('summary', fresh.length + ' MATCH • RIWAYAT DIPERBARUI'),
      ]
    return sequence(before.level, p.level, old, stats(s), fresh, hit)
  }
  async run(action: string, body: unknown) {
    ensure(!this.busy, 'Sinkronisasi sedang berjalan. Coba sesaat lagi.', 409)
    this.busy = true
    const d = structuredClone(this.store.value)
    const s = active(d)
    let steps: Effect[] = [],
      purge = false
    const previous = this.auth,
      oldStatus = this.status
    try {
      switch (action) {
        case 'provider/connect': {
          ensure(
            !this.demo && (!this.auth || this.status === 'AUTH_REQUIRED'),
            'Putuskan akun aktif terlebih dahulu.',
          )
          const { role, zone } = account.parse(body),
            ids = { role_id: Number(role), zone_id: Number(zone) }
          ensure(
            Date.now() >= this.blockedUntil,
            'Tunggu sebelum mencoba lagi.',
            429,
          )
          const hash = key(role, zone)
          ensure(
            !d.owner || d.owner === hash,
            'Akun berbeda. Ekspor lalu hapus data akun lama melalui Log.',
          )
          const vc = z
            .object({
              vc: z
                .string()
                .regex(/^\d{4}$/)
                .optional(),
            })
            .parse(body).vc
          if (!vc) {
            ensure(
              this.nextSend <= Date.now(),
              'Tunggu sebelum mengirim ulang kode.',
              429,
            )
            this.nextSend = Date.now() + 10000
            await this.api.send(ids)
            this.nextSend = Date.now() + 60000
            this.pending = hash
            this.attempts = 0
            log(d, 'Kode dikirim ke kotak masuk game.')
          } else {
            ensure(
              this.pending === hash && this.attempts < 5,
              'Minta kode baru untuk akun ini.',
            )
            this.attempts++
            const credentials = await this.api.login(ids, vc)

            steps = await this.sync(d, credentials)
            this.auth = credentials
            this.pending = ''
            d.owner = hash
            log(d, 'Profil akun terverifikasi.')
          }
          break
        }
        case 'provider/disconnect':
        case 'delete': {
          if (action === 'delete')
            ensure(
              z.object({ confirm: z.literal(true) }).safeParse(body).success,
              'Konfirmasi diperlukan.',
            )
          else ensure(!this.demo, 'Gunakan LIVE.')
          if (this.auth) {
            try {
              await this.api.disconnect(this.auth)
            } catch {
              log(
                d,
                'Sesi lokal dilepas. Logout jarak jauh belum terkonfirmasi.',
              )
            }
          }
          this.auth = undefined
          this.pending = ''
          if (s) s.end = now()
          d.player = null
          this.status = this.demo ? 'DEMO' : 'DISCONNECTED'
          if (action === 'delete') {
            Object.assign(d, initial(d.mode))
            purge = true
          }
          break
        }
        case 'sync':
          ensure(
            this.auth && this.status !== 'AUTH_REQUIRED',
            'Verifikasi akun terlebih dahulu.',
          )
          ensure(
            this.nextSync <= Date.now(),
            'Tunggu jadwal sinkronisasi berikutnya.',
            429,
          )
          steps = await this.sync(d, this.auth)
          break
        case 'session/start':
        case 'session/reset':
        case 'session/resume': {
          const reset = action === 'session/reset'
          ensure(
            !reset ||
              z.object({ confirm: z.literal(true) }).safeParse(body).success,
            'Konfirmasi reset diperlukan.',
          )
          ensure(!s || reset, 'Sesi sudah aktif.')
          ensure(
            d.player &&
              (this.demo || (this.auth && this.status !== 'AUTH_REQUIRED')),
            'Hubungkan akun terlebih dahulu.',
          )
          const resume = action === 'session/resume'
          if (resume) {
            const prev = d.sessions.at(-1)
            ensure(
              prev && prev.baseline.season === d.player.season,
              'Sesi ini tidak dapat dilanjutkan.',
            )
            prev.end = null
          }
          if (this.demo) {
            if (!resume)
              begin(
                d,
                [],
                new Date(
                  Math.max(Date.now(), Date.parse(d.player.at)),
                ).toISOString(),
              )
          } else {
            ensure(
              Date.now() >= this.blockedUntil,
              'Tunggu hingga batas API berakhir.',
              429,
            )
            steps = await this.sync(d, this.auth!, !resume)
          }
          log(d, resume ? 'Sesi dilanjutkan.' : 'Baseline sesi tersimpan.')
          break
        }
        case 'session/stop':
          ensure(s, 'Tidak ada sesi aktif.')
          s.end = new Date(
            Math.max(Date.now(), Date.parse(d.player!.at)),
          ).toISOString()
          log(d, 'Sesi dihentikan.')
          break
        case 'demo/event':
          ensure(this.demo && s, 'Mulai sesi DEMO terlebih dahulu.')
          steps = new MockProvider().simulate(d, simulation.parse(body))
          break
        case 'overlay/settings':
          d.style = settings.parse(body)
          break
        case 'preferences': {
          const input = z
            .object({
              target: z.int().min(1).max(9999).nullable(),
              poll: z.int().min(60).max(600),
              retention: z.int().min(1).max(500),
            })
            .parse(body)
          ensure(
            input.target === null || rank(input.target),
            'Target tidak valid.',
          )
          Object.assign(d, input)
          if (this.auth && this.status === 'CONNECTED')
            this.nextSync = Math.max(
              this.blockedUntil,
              Date.parse(d.player!.at) + d.poll * 1000,
            )
          if (s && s.target !== d.target) {
            s.target = d.target
            s.achieved = false
            if (reached(s, d.player!)) steps = [special('target')]
          }
          break
        }
        case 'correction': {
          const { id, sessionId, edit } = z
            .object({
              id: z.string(),
              sessionId: z.string(),
              edit: match.shape.audit.unwrap().element.omit({ at: true }),
            })
            .parse(body)
          const m = d.sessions
            .find((x) => x.id === sessionId)
            ?.matches.find((x) => x.id === id)
          ensure(m, 'Pertandingan tidak ditemukan.')
          m.audit.push({ ...edit, at: now() })
          log(d, 'Koreksi lokal tersimpan. Hasil asli dipertahankan.')
          break
        }
        default:
          throw new Problem('Perintah tidak ditemukan.', 404)
      }
      await this.store.commit(d, purge)
      const v = this.view()
      const cue = steps.length
        ? {
            id: [v.sessionId, v.revision, steps[0].animation].join(':'),
            revision: v.revision,
            mode: v.mode,
            loss: steps.some(
              (x) => x.detail?.startsWith('DEFEAT') || x.title === 'DEFEAT',
            ),
            steps,
          }
        : undefined
      this.emit(v, cue)
      return this.panel()
    } catch (e) {
      this.auth = previous
      this.status = oldStatus
      if (e instanceof Problem && e.retry) {
        this.blockedUntil = Date.now() + e.retry
        this.nextSend = Math.max(this.nextSend, this.blockedUntil)
      }
      if (
        action === 'sync' ||
        action === 'provider/connect' ||
        (action.startsWith('session/') && !this.demo)
      ) {
        const report = retryAt(e, this.failures)
        if (
          previous &&
          (!(e instanceof Problem) ||
            e.status === 401 ||
            e.status >= 500 ||
            e.retry)
        ) {
          this.status = report.status
          this.nextSync = Date.now() + report.wait
          this.failures++
        }
        const fail = structuredClone(this.store.value)
        log(
          fail,
          e instanceof z.ZodError ? 'Data tidak valid.' : report.message,
        )
        await this.store.commit(fail)
        this.emit(this.view())
        if (!(e instanceof Problem || e instanceof z.ZodError))
          throw new Problem(report.message, 502)
      }
      throw e
    } finally {
      this.busy = false
    }
  }
}
