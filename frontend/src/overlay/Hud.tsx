import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Flame, Star } from 'lucide-react'
import type { Snapshot, Cue, Style } from '../../../shared/src/types'
import { layouts } from '../../../shared/src/schemas'
import { rank, delta, progress } from '../../../shared/src/rank'
import { aura } from '../../../shared/src/effects'
import { Emblem } from '../components/Emblem'
import { AnimationOrchestrator } from '../animations/AnimationOrchestrator'
import './hud.css'
export function Counter({
  value,
  reduced,
}: {
  value: number
  reduced: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null),
    previous = useRef(value)
  useEffect(() => {
    const from = previous.current
    previous.current = value
    if (reduced || from === value) return
    const start = performance.now()
    let id = 0
    const frame = (time: number) => {
      const t = Math.min(1, (time - start) / 800)
      if (ref.current)
        ref.current.textContent = String(Math.round(from + (value - from) * t))
      if (t < 1) id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  }, [value, reduced])
  return <span ref={ref}>{value}</span>
}
export function Metrics({
  data,
  visible = data.style.visible,
}: {
  data: Snapshot
  visible?: Style['visible']
}) {
  const st = data.stats
  const items = [
    ['wins', 'WIN', st?.wins],
    ['losses', 'LOSE', st?.losses],
    ['wr', 'WIN RATE', st?.wr == null ? '—' : st.wr + '%'],
    [
      'streak',
      st?.lose ? 'LOSE STREAK' : 'STREAK',
      st ? st.streak || st.lose : undefined,
    ],
  ] as const
  return (
    <div className="metrics">
      {items.map(
        ([key, label, n]) =>
          visible[key] && (
            <div
              key={key}
              className={
                key +
                (key === 'streak' && st?.lose
                  ? ' negative' + (st.lose >= 3 ? ' warning' : '')
                  : '')
              }
            >
              <small>{label}</small>
              <b key={n}>
                {key === 'streak' && !!st?.streak && (
                  <Flame size="1em" fill="currentColor" />
                )}
                {n ?? '—'}
                {key === 'streak' && data.partial && st ? '*' : ''}
              </b>
            </div>
          ),
      )}
    </div>
  )
}
export function Results({ last = [] }: { last?: string[] }) {
  return (
    <div className="results">
      {Array.from({ length: 12 }, (_, i) => (
        <b key={i + last.join('')} className={last[i] || ''}>
          {last[i] || '·'}
        </b>
      ))}
    </div>
  )
}
export function Target({ data }: { data: Snapshot }) {
  const g = progress(data.player?.level, data.target)
  if (!g) return null
  return (
    <div className="goal">
      <div>
        <span>Target · {g.title}</span>
        <strong>
          {g.comparable ? g.value + ' / ' : ''}
          {g.goal} ★
        </strong>
      </div>
      <div className="track">
        <i style={{ width: g.percent + '%' }} />
      </div>
    </div>
  )
}
export function Hud({
  data,
  cue,
  preview = false,
  test = false,
}: {
  data: Snapshot
  cue?: Cue
  preview?: boolean
  test?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(0)
  const st = data.style,
    v = st.visible,
    [width, height] = layouts[st.layout]
  const vertical = st.layout === 'vertical',
    compact = st.layout === 'compact'
  const [w, h] = vertical ? [320, 470] : compact ? [752, 116] : [590, 290]
  const factor =
    (Math.min((width - 2 * st.margin) / w, (height - 2 * st.margin) / h, 1) *
      st.scale) /
    100
  const anchor = st.anchor
  const pos = (size: number, len: number, end: boolean, offset: number) =>
    Math.max(
      0,
      Math.min(
        Math.max(0, size - len * factor),
        (anchor === 'center'
          ? (size - len * factor) / 2
          : end
            ? size - len * factor - st.margin
            : st.margin) + offset,
      ),
    )
  const left = pos(width, w, anchor.endsWith('right'), st.x),
    top = pos(height, h, anchor.startsWith('bottom'), st.y)
  const p = data.player,
    r = rank(p?.level),
    diff = delta(data.baseline, p?.level)
  const accent =
    st.dynamic && r
      ? [
          '',
          '#C49D80',
          '#9DDCCD',
          '#FFBB66',
          '#EC8279',
          '#52E5AC',
          '#BB8DFF',
          '#E9C47E',
        ][r.tier]
      : st.accent
  const reduced =
    !!useReducedMotion() || st.reduced || st.preset === 'economy' || !st.enabled
  useEffect(() => {
    const el = ref.current!
    const resize = () =>
      setFit(Math.min(el.clientWidth / width, el.clientHeight / height))
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    return () => ro.disconnect()
  }, [width, height])
  const flag =
    data.status === 'DEMO' || data.status === 'CONNECTED' ? '' : data.status
  const blank = !p && !preview
  return (
    <div
      ref={ref}
      className={'canvas ' + (preview ? 'preview' : 'broadcast')}
      style={{ aspectRatio: preview ? width + '/' + height : undefined }}
    >
      {!blank && (
        <div
          style={{
            width,
            height,
            position: 'absolute',
            transform: 'scale(' + fit + ')',
          }}
        >
          <motion.div
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            style={{ position: 'absolute', left, top }}
          >
            <div
              className={
                'hud ' +
                (compact ? 'compact' : vertical ? 'vertical' : 'full') +
                (reduced ? ' quiet' : '')
              }
              data-aura={st.aura ? aura(data.stats?.streak || 0) : 'normal'}
              style={
                {
                  width: w,
                  height: h,
                  transform: 'scale(' + factor + ')',
                  transformOrigin: 'top left',
                  fontFamily: st.font,
                  '--accent': accent,
                  '--base':
                    st.background +
                    Math.round(st.opacity * 2.55)
                      .toString(16)
                      .padStart(2, '0'),
                } as CSSProperties
              }
            >
              {!reduced && <i className="rimGlow" aria-hidden />}
              <div className="hudFx" aria-hidden>
                <span className="fxSpot" />
                <span className="fxOrb" />
                {!reduced && <span className="fxSheen" />}
              </div>
              <div className="identity">
                {v.emblem && (
                  <Emblem
                    icon={r?.icon}
                    title={r?.title}
                    tier={r?.tier ?? 1}
                  />
                )}
                <div className="ranktext">
                  <small>
                    {v.nickname && p?.name
                      ? p.name
                      : v.rank
                        ? 'CURRENT RANK'
                        : 'RANKED SESSION'}
                  </small>
                  {v.rank && <strong>{r?.title ?? 'Belum terhubung'}</strong>}
                </div>
                {v.stars && (
                  <div className="stars">
                    <Star fill="currentColor" />
                    {r ? <Counter value={r.stars} reduced={reduced} /> : '—'}
                    {diff !== null && !compact && (
                      <small>
                        {diff > 0 ? '+' : ''}
                        {diff} sesi
                      </small>
                    )}
                  </div>
                )}
              </div>
              <Metrics data={data} />
              {!compact && v.history && <Results last={data.stats?.last} />}
              {!compact && v.target && <Target data={data} />}
              <AnimationOrchestrator
                key={data.sessionId}
                style={st}
                cue={cue}
                audible={!preview || test}
              />
              <div className="flags">
                {data.mode === 'DEMO' && <span>DEMO</span>}
                {test && <span>TEST</span>}
                {flag && <span>{flag}</span>}
                {data.edited && <span>KOREKSI</span>}
                {data.stats && data.partial && <span>* Sementara</span>}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  )
}
