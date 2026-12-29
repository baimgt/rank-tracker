import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ShieldCheck,
  Mail,
  Play,
  RotateCcw,
  Square,
  Monitor,
  Copy,
  Check,
  Settings2,
  RefreshCw,
  Target as Aim,
  ChartNoAxesCombined,
  Radio,
  FlaskConical,
} from 'lucide-react'
import { layouts } from '../../../shared/src/schemas'
import type { Panel, Session, Snapshot, Cue } from '../../../shared/src/types'
import { rank, ranks } from '../../../shared/src/rank'
import { Emblem } from '../components/Emblem'
import { Hud, Metrics, Results, Target } from '../overlay/Hud'
import type { Act } from '../services/client'
export type Props = { p: Panel; act: Act; cue?: Cue; busy: boolean }
export const date = (at?: string) =>
  at
    ? new Date(at).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '—'
export function SessionButtons({ p, act, busy }: Props) {
  return (
    <div className="flex flex-wrap gap-2">
      {p.active ? (
        <>
          <button disabled={busy} onClick={() => act('session/stop')}>
            <Square />
            Stop sesi
          </button>
          <button
            disabled={busy}
            onClick={() =>
              confirm('Arsipkan sesi ini dan mulai dari nol?') &&
              act('session/reset', { confirm: true })
            }
          >
            <RotateCcw />
            Reset
          </button>
        </>
      ) : (
        <>
          {p.sessions.at(-1)?.end &&
            p.sessions.at(-1)?.baseline.season === p.player?.season && (
              <button
                disabled={!p.connected || busy}
                onClick={() => act('session/resume')}
              >
                Lanjutkan
              </button>
            )}
          <button
            className="primary"
            disabled={!p.connected || busy}
            onClick={() => act('session/start')}
          >
            <Play />
            Mulai sesi
          </button>
        </>
      )}
    </div>
  )
}
function Account({ p, act, busy }: Props) {
  const [otp, ask] = useState(false)
  const [clock, tick] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  const wait = Math.max(0, Math.ceil((p.nextSend - clock) / 1000))
  const r = rank(p.player?.level)
  if (p.mode === 'DEMO')
    return (
      <section>
        <h2>
          <FlaskConical />
          Profil simulasi
        </h2>
        <div className="rankBadge">
          {r && (
            <Emblem
              icon={r.icon}
              title={r.title}
              tier={r.tier}
              className="rankIcon"
            />
          )}
          <div>
            <h3>{p.player?.name}</h3>
            <div className="gold">
              {r?.title} ★ {r?.stars}
            </div>
          </div>
        </div>
        <p>
          Hasil DEMO tersimpan terpisah dari akun LIVE. Jalankan simulasi lewat
          Demo Lab.
        </p>
        <Link className="btn primary" to="/demo">
          Buka Demo Lab <ArrowRight />
        </Link>
      </section>
    )
  return (
    <section>
      <h2>
        <ShieldCheck />
        Akun MLBB
      </h2>
      {p.connected ? (
        <>
          <div className="rankBadge">
            {r && (
              <Emblem
                icon={r.icon}
                title={r.title}
                tier={r.tier}
                className="rankIcon"
              />
            )}
            <div>
              <h3>{p.player?.name}</h3>
              <div className="gold">
                {r?.title} ★ {r?.stars}
              </div>
            </div>
          </div>
          <p>
            {p.player?.season ? 'Season ' + p.player.season + ' · ' : ''}
            Sinkron terakhir {date(p.player?.at)}
          </p>
          <div className="row wrap">
            <button
              disabled={
                busy || p.nextSync > clock || p.status === 'AUTH_REQUIRED'
              }
              onClick={() => act('sync')}
            >
              <RefreshCw />
              {p.nextSync > clock
                ? Math.ceil((p.nextSync - clock) / 1000) + ' dtk'
                : 'Sinkronkan'}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                confirm('Akhiri sesi dan putuskan akun?') &&
                act('provider/disconnect')
              }
            >
              Putuskan akun
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            {p.status === 'AUTH_REQUIRED'
              ? 'Verifikasi ulang akun yang sama untuk memulihkan sesi.'
              : 'Masukkan kedua ID yang tertera di profil Mobile Legends kamu.'}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              const form = e.currentTarget
              const ok = await act(
                'provider/connect',
                Object.fromEntries(new FormData(form)),
              )
              if (ok) ask(!otp)
            }}
          >
            <div className="fields">
              <label>
                ID Pemain
                <input
                  name="role"
                  placeholder="123456789"
                  pattern="[1-9][0-9]*"
                  inputMode="numeric"
                  maxLength={15}
                  readOnly={otp}
                  required
                />
              </label>
              <label>
                ID Server
                <input
                  name="zone"
                  placeholder="1234"
                  pattern="[1-9][0-9]*"
                  inputMode="numeric"
                  maxLength={8}
                  readOnly={otp}
                  required
                />
              </label>
            </div>
            {otp && (
              <>
                <label>
                  Kode verifikasi
                  <input
                    name="vc"
                    placeholder="4 digit"
                    pattern="[0-9]{4}"
                    maxLength={4}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    autoFocus
                  />
                </label>
                <button
                  type="button"
                  className="plain"
                  onClick={() => ask(false)}
                >
                  Ubah ID / kirim ulang
                </button>
              </>
            )}
            <button
              className="primary wide"
              disabled={busy || (!otp && wait > 0)}
            >
              {busy
                ? 'Memproses…'
                : otp
                  ? 'Verifikasi akun'
                  : wait
                    ? 'Kirim ulang dalam ' + wait + ' dtk'
                    : 'Kirim kode verifikasi'}
              <ArrowRight />
            </button>
          </form>
          <div className="note">
            <Mail />
            Kode dikirim ke kotak masuk game. Sembunyikan kode saat siaran.
          </div>
        </>
      )}
    </section>
  )
}
export function Preview({
  data,
  cue,
  test = false,
  clear,
}: {
  data: Snapshot
  cue?: Cue
  test?: boolean
  clear?: () => void
}) {
  const [copied, copy] = useState(false)
  const [width, height] = layouts[data.style.layout]
  const tokenParam =
    'overlayToken' in data &&
    typeof data.overlayToken === 'string' &&
    data.overlayToken
      ? '?u=' + encodeURIComponent(data.overlayToken)
      : 'overlayKey' in data &&
          typeof data.overlayKey === 'string' &&
          data.overlayKey
        ? '?key=' + encodeURIComponent(data.overlayKey)
        : ''
  const url =
    location.origin +
    '/overlay' +
    (data.mode === 'DEMO' ? '/demo' : '') +
    tokenParam
  const empty = !data.player
  const preview = empty
    ? {
        ...data,
        status: '',
        player: { name: 'SkyRift', season: null, at: '', level: 214 },
        stats: {
          wins: 12,
          losses: 3,
          streak: 5,
          wr: 80,
          total: 15,
          lose: 0,
          best: 5,
          last: 'WWLWWWLWWWWW'.split(''),
        },
        baseline: 205,
      }
    : data
  return (
    <section className="previewPanel">
      <div className="row">
        <h2>
          <Monitor />
          Pratinjau overlay
        </h2>
        {test ? (
          <button onClick={clear}>Tutup tes</button>
        ) : (
          <span className="tag">{empty ? 'CONTOH' : data.mode}</span>
        )}
      </div>
      <div className="stage">
        <Hud preview data={preview} cue={cue} test={test} />
      </div>
      <div className="row">
        <b>Browser Source OBS</b>
        <small>
          {width} × {height} px
        </small>
      </div>
      <div className="copy row">
        <input
          aria-label="URL OBS"
          readOnly
          value={url}
          onClick={(e) => e.currentTarget.select()}
        />
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url)
              copy(true)
              setTimeout(() => copy(false), 1800)
            } catch {
              alert('Pilih URL lalu tekan Ctrl+C.')
            }
          }}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? 'Disalin' : 'Salin URL'}
        </button>
      </div>
      {empty && <small>OBS akan kosong sampai akun terhubung.</small>}
    </section>
  )
}
export function Graph({ s }: { s?: Session }) {
  const points = s?.points.filter((p) => p.level !== null) ?? []
  if (points.length < 2)
    return (
      <div className="empty">
        Grafik muncul setelah rank atau bintang berubah.
      </div>
    )
  const levels = points.map((p) => p.level!),
    low = Math.min(...levels),
    high = Math.max(...levels)
  const line = levels.map((l, i) => [
    10 + (i * 480) / (levels.length - 1),
    105 - ((l - low) * 90) / Math.max(high - low, 1),
  ])
  const label = (level: number) =>
    rank(level)?.title + ' ★ ' + rank(level)?.stars
  return (
    <>
      <svg viewBox="0 0 500 120" width="100%" className="chart">
        <defs>
          <linearGradient id="fade" x2="0" y2="1">
            <stop stopColor="#e9c47e" stopOpacity=".35" />
            <stop offset="1" stopColor="#e9c47e" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon
          points={'10,120 ' + line.join(' ') + ' 490,120'}
          fill="url(#fade)"
        />
        <polyline
          points={line.join(' ')}
          stroke="#e9c47e"
          fill="none"
          strokeWidth="2.5"
        />
        {line.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={3} fill="#e9c47e">
            <title>{date(points[i].at) + ' · ' + label(levels[i])}</title>
          </circle>
        ))}
      </svg>
      <div className="row">
        <small>{label(levels[0])}</small>
        <small>{label(levels.at(-1)!)}</small>
      </div>
    </>
  )
}
export function Preferences({ p, act }: Props) {
  const [level, set] = useState(p.target ?? 0)
  const r = rank(level)
  return (
    <section>
      <h2>
        <Aim />
        Target & sinkronisasi
      </h2>
      <Target data={p} />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          if (
            Number(f.get('retention')) < p.sessions.length &&
            !confirm(
              'Sesi lama di luar batas penyimpanan dihapus ketika sesi baru dibuat. Lanjutkan?',
            )
          )
            return
          act('preferences', {
            target: level || null,
            poll: Number(f.get('poll')),
            retention: Number(f.get('retention')),
          })
        }}
      >
        <div className="fields">
          <label>
            Target rank
            <select
              value={r?.start || 0}
              onChange={(e) => set(+e.target.value)}
            >
              <option value={0}>Nonaktif</option>
              {ranks.map((row) => (
                <option key={row.start} value={row.start}>
                  {row.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Bintang
            <input
              type="number"
              disabled={!r}
              min={r ? r.start - r.base : 0}
              max={r ? r.end - r.base : 0}
              value={r?.stars ?? 0}
              onChange={(e) =>
                r &&
                set(
                  Math.min(
                    r.end,
                    Math.max(r.start, r.base + Number(e.target.value)),
                  ),
                )
              }
            />
          </label>
        </div>
        <div className="fields">
          <label>
            Interval sinkron (dtk)
            <input
              name="poll"
              type="number"
              min={60}
              max={600}
              defaultValue={p.poll}
              required
            />
          </label>
          <label>
            Simpan sesi
            <input
              name="retention"
              type="number"
              min={1}
              max={500}
              defaultValue={p.retention}
              required
            />
          </label>
        </div>
        <button className="wide">Simpan pengaturan</button>
      </form>
    </section>
  )
}
export function Overview(props: Props) {
  const { p, cue } = props
  return (
    <>
      <div className="row wrap title">
        <div>
          <div className="kicker">
            <Radio /> MOBILE LEGENDS: BANG BANG
          </div>
          <h1>
            Rank Tracker<span>.</span>
          </h1>
        </div>
        <SessionButtons {...props} />
      </div>
      <div className="columns">
        <div className="stack">
          <Account {...props} />
          <section>
            <div className="row">
              <h2>
                <ChartNoAxesCombined />
                Statistik sesi
              </h2>
              <small>{p.active ? 'Aktif' : 'Tidak aktif'}</small>
            </div>
            <Metrics
              data={p}
              visible={{
                ...p.style.visible,
                wins: true,
                losses: true,
                wr: true,
                streak: true,
              }}
            />
            <div className="row">
              <small>Total {p.stats?.total ?? '—'} match</small>
              <small>Streak tertinggi {p.stats?.best ?? '—'}</small>
            </div>
            <Results last={p.stats?.last} />
          </section>
          <Preferences {...props} />
        </div>
        <div className="stack">
          <Preview data={p} cue={cue} />
          <Link className="btn" to="/designer">
            <Settings2 />
            Sesuaikan tampilan overlay
          </Link>
          <section>
            <h2>
              <ChartNoAxesCombined />
              Perkembangan rank
            </h2>
            <Graph s={p.sessions.at(-1)} />
          </section>
        </div>
      </div>
    </>
  )
}
