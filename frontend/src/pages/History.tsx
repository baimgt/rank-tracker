import { useState } from 'react'
import { Download, ChartNoAxesCombined, List, Activity } from 'lucide-react'
import { Graph, date, type Props } from './Overview'
import { authHeaders, download } from '../services/client'
import { rank } from '../../../shared/src/rank'
import {
  stats,
  outcome,
} from '../../../backend/src/services/statistics.service'
export function History({ p, act }: Props) {
  const [id, pick] = useState(''),
    [filter, choose] = useState(''),
    [page, go] = useState(0)
  const s = p.sessions.find((s) => s.id === id) ?? p.sessions.at(-1)
  if (!s)
    return (
      <section>
        <h2>Riwayat kosong</h2>
        <p>Mulai sesi pertama di Ringkasan.</p>
      </section>
    )
  const list = s.matches
      .filter((m) => !filter || outcome(m) === filter)
      .reverse(),
    st = stats(s)
  return (
    <>
      <h1 className="title">Riwayat sesi</h1>
      <div className="columns">
        <div className="stack">
          <section>
            <h2>
              <ChartNoAxesCombined />
              Ringkasan
            </h2>
            <select
              aria-label="Sesi"
              value={s.id}
              onChange={(e) => {
                pick(e.target.value)
                go(0)
              }}
            >
              {p.sessions
                .slice()
                .reverse()
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {date(x.start)} · {x.end ? 'Selesai' : 'Aktif'}
                  </option>
                ))}
            </select>
            <p>
              {s.partial ? 'Data sementara · ' : ''}
              {st.total} pertandingan · {st.wins}W / {st.losses}L · WR{' '}
              {st.wr === null ? '—' : st.wr + '%'} · Streak terbaik {st.best}
            </p>
            <Graph s={s} />
            <div className="row">
              {['json', 'csv'].map((f) => (
                <button
                  key={f}
                  onClick={() =>
                    download(
                      p.mode,
                      'id=' + s.id + '&format=' + f,
                      'rankcast-' + p.mode + '.' + f,
                    )
                  }
                >
                  <Download />
                  {f.toUpperCase()}
                </button>
              ))}
            </div>
          </section>
        </div>
        <section>
          <h2>
            <List />
            Riwayat Ranked
          </h2>
          <select
            value={filter}
            onChange={(e) => {
              choose(e.target.value)
              go(0)
            }}
          >
            <option value="">Semua hasil</option>
            <option>WIN</option>
            <option>LOSS</option>
            <option>IGNORE</option>
          </select>
          {list.slice(page * 12, page * 12 + 12).map((m) => (
            <details key={m.id}>
              <summary>
                <b className={outcome(m) === 'WIN' ? 'wins' : 'losses'}>
                  {outcome(m)}
                </b>{' '}
                · {date(m.at)} {m.audit.length ? ' · Koreksi lokal' : ''}
              </summary>
              <p>
                Asli {m.result} ·{' '}
                {rank(m.after)?.title || 'Rank belum tersedia'}{' '}
                {rank(m.after)?.stars} {m.hero} {m.kda}
              </p>
              {m.audit.map((a) => (
                <p key={a.at}>
                  {date(a.at)} · {a.result} · {a.reason}
                </p>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const edit = Object.fromEntries(new FormData(e.currentTarget))
                  if (
                    confirm('Simpan koreksi lokal dan hitung ulang statistik?')
                  )
                    act(
                      'matches/' + encodeURIComponent(m.id) + '/correction',
                      { edit, sessionId: s.id },
                      'PATCH',
                    )
                }}
              >
                <select name="result">
                  <option>WIN</option>
                  <option>LOSS</option>
                  <option>IGNORE</option>
                  <option>ORIGINAL</option>
                </select>
                <input
                  required
                  name="reason"
                  minLength={3}
                  maxLength={180}
                  placeholder="Alasan koreksi"
                />
                <button>Koreksi lokal</button>
              </form>
            </details>
          ))}
          {!list.length && <p>Belum ada pertandingan yang cocok.</p>}
          <div className="row">
            <button disabled={!page} onClick={() => go(page - 1)}>
              Sebelumnya
            </button>
            <button
              disabled={list.length <= (page + 1) * 12}
              onClick={() => go(page + 1)}
            >
              Berikutnya
            </button>
          </div>
        </section>
      </div>
    </>
  )
}
export function Logs({ p, act }: Props) {
  const [health, set] = useState('')
  return (
    <>
      <h1 className="title">Log sistem</h1>
      <section>
        <h2>
          <Activity /> {p.mode} · {p.status}
        </h2>
        <p>
          Sinkronisasi terakhir {date(p.player?.at)} · Revisi {p.revision}
        </p>
        <div className="row wrap">
          <button
            onClick={async () => {
              try {
                const r = await fetch('/api/health', { headers: authHeaders() })
                if (!r.ok) {
                  set('Server bermasalah')
                  return
                }
                const info = (await r.json()) as { storage?: string }
                const backend =
                  info.storage === 'mongodb' ? ' · MongoDB' : ' · JSON lokal'
                set('Server lokal aktif · ' + p.status + backend)
              } catch {
                set('Server terputus')
              }
            }}
          >
            Diagnostik lokal
          </button>
          <button
            onClick={() => download(p.mode, 'format=log', 'diagnostics.json')}
          >
            Ekspor log
          </button>
          <button
            className="danger"
            onClick={() =>
              confirm(
                'Hapus seluruh sesi, pengaturan dan cadangan ' + p.mode + '?',
              ) && act('delete', { confirm: true })
            }
          >
            Hapus data {p.mode}
          </button>
        </div>
        {health && <p>{health}</p>}
        {p.logs.map((l, i) => (
          <div className="log" key={i}>
            <small>{date(l.at)}</small> {l.message}
          </div>
        ))}
      </section>
    </>
  )
}
