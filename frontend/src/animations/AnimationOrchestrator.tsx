import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import type { Cue, Effect, Style } from '../../../shared/src/types'
import { timeline } from '../../../shared/src/effects'
import { play, silence } from '../services/audio'
const dragon =
  'M-92 12Q-55 55 -23 11T30 -21L22 -37 48 -23 66 -31 58 -16 86 -1 53 4 63 15 39 8Q22 -12 -12 21T-92 12Z'
const crown =
  'M-43 19 -56 -23 -25 -8 0 -40 25 -8 56 -23 43 19Z M-40 25H40V31H-40Z'
const bolt = 'M-7 -44 14 -44 0 -9 20 -9 -15 40 -5 4 -25 4Z'
const star =
  'M0 -40 11 -12 41 -9 17 10 25 40 0 23 -25 40 -17 10 -41 -9 -11 -12Z'
const crystal = 'M0 -40 16 -4 0 40 -16 -4Z'
const wing = 'M4 15 22 -21 98 -40 81 -17 42 -10 74 -10 60 6 30 9 53 11 33 28Z'
function Figure({ kind }: { kind: string }) {
  const paths: Record<string, string[]> = {
    star_halo: [star],
    fire_lightning: [bolt, bolt, bolt, bolt],
    fire_burst: [star],
    gold_lightning: [bolt],
    gold_crown: [crown],
    dragon_fire: [dragon],
    crystal_wings: [wing, wing, crystal],
    cosmic_portal: [star, star, star],
    royal_dragon: [dragon, crown],
    celestial_burst: [star, crystal],
    shield: ['M0 -44 40 -27V3Q35 30 0 44Q-35 30 -40 3V-27Z'],
    crown_fade: [crown],
    dragon_fade: [dragon],
    crystal_break: [crystal, crystal, crystal],
    royal_dust: [crown],
    ring_break: [bolt],
    fire_fade: [star],
  }
  const rings: Record<string, number> = {
    double_wave: 2,
    fire_ring: 3,
    purple_vortex: 5,
    cosmic_portal: 4,
    celestial_burst: 6,
    portal_close: 4,
    celestial_fade: 6,
    ring_break: 2,
  }
  return (
    <svg viewBox="-155 -70 310 140" className="figure">
      {Array.from({ length: rings[kind] || 1 }, (_, i) => (
        <circle
          key={i}
          className="ring"
          r={42 + i * 5}
          strokeDasharray={
            kind === 'purple_vortex'
              ? '70 35'
              : kind === 'fire_ring'
                ? '22 10'
                : kind === 'ring_break'
                  ? '50 9'
                  : 'none'
          }
          strokeWidth={kind === 'fire_ring' ? 4 : 1.5}
        />
      ))}
      {kind === 'purple_vortex' || kind === 'fire_ring'
        ? Array.from({ length: kind === 'fire_ring' ? 3 : 6 }, (_, i) => (
            <g className="orb" key={i}>
              <circle cx="51" r="6" fill="currentColor" />
            </g>
          ))
        : null}
      {paths[kind]?.map((path, i) => (
        <g key={i} className="piece">
          <path
            d={path}
            transform={
              path === wing && i
                ? 'scale(-1 1)'
                : path === bolt && kind === 'fire_lightning'
                  ? 'translate(' + (i - 1.5) * 60 + ' 0) scale(.75)'
                  : path === star && kind === 'cosmic_portal'
                    ? 'rotate(' + 120 * i + ') translate(52 0) scale(.24)'
                    : kind === 'crystal_break'
                      ? 'translate(' + (i - 1) * 34 + ' 0)'
                      : kind === 'royal_dragon' && i
                        ? 'translate(0 -30) scale(.65)'
                        : ''
            }
          />
        </g>
      ))}
    </svg>
  )
}
function Scene({
  step,
  style,
  audible,
  done,
}: {
  step: Effect
  style: Style
  audible: boolean
  done: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const kind = step.animation
  const reduced =
    style.reduced ||
    style.preset === 'economy' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  const count = reduced
    ? 0
    : Math.floor(
        ((style.preset === 'cinematic' ? 56 : 28) * style.intensity) / 100,
      )
  useEffect(() => {
    const node = root.current!
    const ms = step.durationMs,
      seconds = ms / 1000
    const timer = setTimeout(done, ms)
    if (audible && style.sound) play(kind, style.volume)
    const ctx = gsap.context(() => {
      const t = gsap.timeline()
      t.fromTo(
        node,
        { opacity: 0 },
        { opacity: 1, duration: Math.min(0.22, seconds * 0.2) },
      ).to(node, { opacity: 0, duration: seconds * 0.2 }, seconds * 0.8)
      if (reduced) return
      const falling = /break|fade|dust|close/.test(kind)
      const duration = seconds * 0.46
      t.from(
        '.headline',
        {
          scale: falling ? 1.15 : 0.72,
          y: falling ? -14 : 14,
          duration: duration * 0.6,
          ease: 'back.out(1.6)',
        },
        0,
      )
      const rings = gsap.utils.toArray<SVGElement>('.ring')
      rings.forEach((el, i) => {
        t.fromTo(
          el,
          {
            x: kind === 'double_wave' ? (i ? -108 : 108) : 0,
            scale: falling ? 1.35 : 0.23,
            transformOrigin: '50% 50%',
            rotation: 0,
          },
          {
            x: 0,
            scale: falling ? 0.15 : 1.12,
            rotation: (i % 2 ? -1 : 1) * 360,
            duration: seconds * 0.8,
            opacity: falling ? 0 : 0.62,
          },
          0,
        )
      })
      node
        .querySelectorAll('.orb')
        .forEach((el, i, all) =>
          t.fromTo(
            el,
            { svgOrigin: '0 0', rotation: (i * 360) / all.length },
            {
              rotation: 540 + (i * 360) / all.length,
              duration: seconds,
              ease: 'none',
            },
            0,
          ),
        )
      node.querySelectorAll('.piece').forEach((el, i) => {
        const orbit = kind.includes('dragon') && i === 0
        const slash = kind === 'fire_lightning'
        t.fromTo(
          el,
          {
            transformOrigin: 'center',
            scale: falling ? 1.1 : 0.15,
            x: slash ? -120 : 0,
            y: slash ? -40 : 0,
            rotation: orbit ? -180 : 0,
          },
          {
            x: 0,
            y: 0,
            rotation: orbit ? 180 : 0,
            scale: 1,
            duration: orbit ? seconds * 0.85 : duration * 0.65,
            ease: orbit ? 'power1.inOut' : 'back.out(1.6)',
          },
          i * duration * 0.12,
        )
        if (falling)
          t.to(
            el,
            { x: (i - 1) * 24, y: 38, opacity: 0, rotation: i * 35, duration },
            seconds * 0.35,
          )
      })
      const rain = /royal|cosmic|dust|fade|break/.test(kind)
      node.querySelectorAll('.spark').forEach((el, i) => {
        const angle = i * 2.4,
          x = 42 * Math.cos(angle),
          y = 45 * Math.sin(angle)
        t.fromTo(
          el,
          {
            xPercent: 0,
            left: rain ? 50 + x + '%' : '50%',
            top: rain ? '-5%' : '50%',
            opacity: 0.95,
            scale: 0.6,
          },
          {
            left: rain
              ? 50 + x - (kind === 'cosmic_portal' ? 20 : 0) + '%'
              : 50 + x + '%',
            top: rain ? '105%' : 50 + y + '%',
            rotation: i * 60,
            scale: 1.4,
            opacity: 0,
            duration: seconds * 0.6,
            ease: rain ? 'power1.in' : 'power2.out',
          },
          (seconds * (i % 8)) / 24,
        )
      })
    }, node)
    return () => {
      clearTimeout(timer)
      ctx.revert()
      silence()
    }
  }, [step, reduced])
  useEffect(() => {
    if (!style.sound) silence()
  }, [style.sound])
  return (
    <div ref={root} className={'scene ' + kind} style={{ color: step.color }}>
      {!reduced && (
        <>
          <Figure kind={kind} />
          {Array.from({ length: count }, (_, i) => (
            <i className="spark" key={i} />
          ))}
        </>
      )}
      <div className="headline">
        <strong>{step.title}</strong>
        <span>{step.detail}</span>
      </div>
    </div>
  )
}
export function AnimationOrchestrator({
  cue,
  style,
  audible,
}: {
  cue?: Cue
  style: Style
  audible: boolean
}) {
  const [queue, set] = useState<{ id: string; steps: Effect[] }[]>([])
  const recent = useRef(new Set<string>(cue ? [cue.id] : []))
  useEffect(() => {
    if (!style.enabled || !cue) {
      if (cue) recent.current.add(cue.id)
      set([])
      return
    }
    if (recent.current.has(cue.id)) return
    const seen = recent.current
    seen.add(cue.id)
    if (seen.size > 64) seen.delete([...seen][0])
    const item = { id: cue.id, steps: timeline(cue.steps, style.duration) }
    set((q) => (cue.loss ? [item] : [...q.slice(0, 2), item]))
  }, [cue, style.enabled])
  const head = queue[0]
  if (!head) return null
  return (
    <Scene
      key={head.id + '-' + head.steps.length}
      step={head.steps[0]}
      style={style}
      audible={audible}
      done={() =>
        set((q) =>
          q[0] !== head
            ? q
            : head.steps.length > 1
              ? [{ ...head, steps: head.steps.slice(1) }, ...q.slice(1)]
              : q.slice(1),
        )
      }
    />
  )
}
