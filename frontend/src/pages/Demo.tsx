import { useState } from 'react'
import { FlaskConical, Trophy } from 'lucide-react'
import { Preview, SessionButtons, type Props } from './Overview'
import { tiers } from '../../../shared/src/effects'
import { Metrics } from '../overlay/Hud'
export function Demo(props: Props) {
  const { p, act, cue, busy } = props
  const [count, set] = useState(5)
  const disabled = !p.active || busy
  const run = (event: string, n = 1) => act('demo/event', { event, count: n })
  return (
    <>
      <div className="title row wrap">
        <h1>Demo Lab</h1>
        <SessionButtons {...props} />
      </div>
      <div className="columns">
        <div className="stack">
          <section>
            <h2>
              <FlaskConical />
              Simulasi pertandingan
            </h2>
            <p>
              {p.active
                ? 'Simulasi ini tampil di overlay DEMO.'
                : 'Klik Mulai sesi untuk mengaktifkan simulator.'}
            </p>
            <div className="twocol">
              {Object.entries({
                WIN: 'Victory',
                LOSS: 'Defeat',
                BONUS: 'Bonus ★',
                PROTECTION: 'Proteksi ★',
                UP: 'Rank up',
                DOWN: 'Rank down',
                UNCHANGED: 'Kalah · ★ tetap',
                CLASSIC: 'Classic',
                REMAKE: 'Remake',
                SEASON: 'Ganti season',
              }).map(([k, v]) => (
                <button
                  disabled={disabled}
                  className={k}
                  key={k}
                  onClick={() => run(k)}
                >
                  {v}
                </button>
              ))}
            </div>
          </section>
          <section>
            <h2>
              <Trophy />
              Tambah kemenangan
            </h2>
            <div className="flex flex-wrap gap-2">
              {tiers.map((t) => (
                <button
                  disabled={disabled}
                  key={t.threshold}
                  onClick={() => run('STREAK', t.threshold)}
                >
                  +{t.threshold}
                </button>
              ))}
            </div>
            <div className="row">
              <input
                type="number"
                min={1}
                max={100}
                aria-label="Jumlah kemenangan"
                value={count}
                onChange={(e) => set(+e.target.value)}
              />
              <button
                disabled={disabled || count < 1 || count > 100}
                onClick={() => run('STREAK', count)}
              >
                Tambah
              </button>
            </div>
            <small>
              Setiap tombol menambah kemenangan ke streak saat ini. Untuk
              menguji milestone tertentu, reset sesi dahulu.
            </small>
          </section>
        </div>
        <div className="stack">
          <Preview data={p} cue={cue} />
          <section>
            <Metrics data={p} />
          </section>
        </div>
      </div>
    </>
  )
}
