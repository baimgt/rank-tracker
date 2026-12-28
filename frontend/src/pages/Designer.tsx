import { useState } from 'react'
import {
  Palette,
  LayoutPanelTop,
  AudioLines,
  Play,
  Layers,
  Save,
} from 'lucide-react'
import type { Style, Cue } from '../../../shared/src/types'
import { themes, modules, layouts, settings } from '../../../shared/src/schemas'
import {
  tiers,
  broken,
  extra,
  special,
  loss,
  win,
} from '../../../shared/src/effects'
import { Preview, type Props } from './Overview'
const choices = [
  ...tiers.map((t) => win(t.threshold)),
  win(9),
  ...broken.map((b) => loss(b.minPrevious)),
  ...Object.keys(extra).map((k) => special(k as keyof typeof extra)),
]
export function Designer({ p, act, busy, cue }: Props) {
  const [s, set] = useState<Style>(p.style)
  const [selected, select] = useState(0)
  const [test, show] = useState<Cue>()
  const change = (patch: Partial<Style>) => set((old) => ({ ...old, ...patch }))
  const range = (
    key:
      | 'scale'
      | 'opacity'
      | 'margin'
      | 'duration'
      | 'intensity'
      | 'volume'
      | 'x'
      | 'y',
    label: string,
    min = 0,
    max = 100,
  ) => (
    <label>
      {label} · {s[key]}
      <input
        type="range"
        value={s[key]}
        min={min}
        max={max}
        onChange={(e) => change({ [key]: Number(e.target.value) })}
      />
    </label>
  )
  const toggle = (
    key: 'dynamic' | 'aura' | 'enabled' | 'sound' | 'reduced',
    label: string,
  ) => (
    <label className="toggle">
      <input
        type="checkbox"
        checked={s[key]}
        onChange={() => change({ [key]: !s[key] })}
      />
      {label}
    </label>
  )
  const options = (
    key: 'layout' | 'font' | 'anchor' | 'preset',
    label: string,
    values: string[],
  ) => (
    <label>
      {label}
      <select
        value={s[key]}
        onChange={(e) => change({ [key]: e.target.value })}
      >
        {values.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <>
      <div className="row title wrap">
        <h1>Overlay Designer</h1>
        <button
          className="primary"
          disabled={busy}
          onClick={async () => {
            if (await act('overlay/settings', s, 'PUT')) show(undefined)
          }}
        >
          <Save />
          Simpan ke OBS
        </button>
      </div>
      <div className="columns">
        <div className="stack">
          <section>
            <h2>
              <Palette />
              Tema
            </h2>
            <div className="twocol">
              {Object.entries(themes).map(([theme, accent]) => (
                <button
                  className={'theme ' + (s.theme === theme ? 'chosen' : '')}
                  key={theme}
                  onClick={() =>
                    change({
                      theme: theme as Style['theme'],
                      accent,
                      dynamic: false,
                    })
                  }
                >
                  <i style={{ background: accent }} />
                  {theme}
                </button>
              ))}
            </div>
            <div className="twocol">
              {(['accent', 'background'] as const).map((key) => (
                <label className="toggle" key={key}>
                  <input
                    type="color"
                    value={s[key]}
                    onChange={(e) => change({ [key]: e.target.value })}
                  />
                  {key === 'accent' ? 'Aksen' : 'Latar'}
                </label>
              ))}
            </div>
            {toggle('dynamic', 'Warna mengikuti rank')}
          </section>
          <section>
            <h2>
              <LayoutPanelTop />
              Kanvas & posisi
            </h2>
            <div className="twocol">
              {options('layout', 'Layout', Object.keys(layouts))}
              {options('anchor', 'Jangkar', [
                'center',
                'top-left',
                'top-right',
                'bottom-left',
                'bottom-right',
              ])}
              {options('font', 'Font', [
                'Segoe UI',
                'Arial',
                'Georgia',
                'Consolas',
              ])}
              {range('margin', 'Margin', 0, 64)}
              {range('scale', 'Skala %', 25, 200)}
              {range('opacity', 'Opasitas %')}
              {range(
                'x',
                'Posisi X',
                -layouts[s.layout][0],
                layouts[s.layout][0],
              )}
              {range(
                'y',
                'Posisi Y',
                -layouts[s.layout][1],
                layouts[s.layout][1],
              )}
            </div>
            {s.scale > 100 && (
              <small>
                Skala besar dapat memotong widget pada kanvas sempit.
              </small>
            )}
          </section>
          <section>
            <h2>
              <Layers />
              Elemen overlay
            </h2>
            <div className="twocol">
              {(Object.keys(modules) as (keyof typeof modules)[]).map((k) => (
                <label className="toggle" key={k}>
                  <input
                    type="checkbox"
                    checked={s.visible[k]}
                    onChange={() =>
                      change({ visible: { ...s.visible, [k]: !s.visible[k] } })
                    }
                  />
                  {modules[k]}
                </label>
              ))}
            </div>
            <small>
              Riwayat dan target hanya tampil pada kartu non-compact.
            </small>
          </section>
          <section>
            <h2>
              <AudioLines />
              Efek & audio
            </h2>
            <div className="twocol">
              {toggle('enabled', 'Animasi')}
              {toggle('aura', 'Aura streak')}
              {toggle('reduced', 'Kurangi gerakan')}
              {toggle('sound', 'Suara OBS')}
              {options('preset', 'Performa', [
                'economy',
                'standard',
                'cinematic',
              ])}
              {range('duration', 'Durasi %', 25, 150)}
              {range('intensity', 'Partikel %')}
              {range('volume', 'Volume %')}
            </div>
            <button
              onClick={() =>
                confirm('Kembalikan draf ke pengaturan awal?') &&
                set(settings.parse({}))
              }
            >
              Reset desain
            </button>
          </section>
        </div>
        <div className="stack stickyPreview">
          <Preview
            data={{ ...p, style: s }}
            cue={test || cue}
            test={!!test}
            clear={() => show(undefined)}
          />
          <section>
            <h2>
              <Play />
              Tes animasi
            </h2>
            <div className="row">
              <select
                aria-label="Efek"
                value={selected}
                onChange={(e) => select(Number(e.target.value))}
              >
                {choices.map((c, i) => (
                  <option key={i} value={i}>
                    {c.title}
                  </option>
                ))}
              </select>
              <button
                disabled={!s.enabled}
                onClick={() =>
                  show({
                    mode: p.mode,
                    revision: p.revision,
                    steps: [choices[selected]],
                    id: crypto.randomUUID(),
                    loss: true,
                  })
                }
              >
                <Play />
                Putar
              </button>
            </div>
            <small>
              Hanya untuk pratinjau. Perubahan desain dikirim setelah disimpan.
            </small>
          </section>
        </div>
      </div>
    </>
  )
}
