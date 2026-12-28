import { Howl } from 'howler'
import { tiers, broken } from '../../../shared/src/effects'
const bank = new Map<string, Howl>()
let current: Howl | undefined
// Procedural one-shot sound effects. A pitch envelope and filtered noise form each impact.
function synth(kind: string) {
  const i = tiers.findIndex((t) => t.animation === kind)
  const down =
    broken.some((t) => t.animation === kind) || kind === 'crystal_break'
  const rate = 22050,
    n = Math.round(rate * (down ? 0.72 : i >= 7 ? 1.28 : 0.65))
  const bytes = new Uint8Array(44 + n * 2),
    v = new DataView(bytes.buffer)
  const str = (at: number, s: string) =>
    [...s].forEach((c, j) => v.setUint8(at + j, c.charCodeAt(0)))
  str(0, 'RIFF')
  v.setUint32(4, 36 + 2 * n, true)
  str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  str(36, 'data')
  v.setUint32(40, n * 2, true)
  const freq = down
    ? 105
    : ([740, 630, 185, 305, 98, 84, 121, 880, 63, 970, 78, 493, 664][i] ?? 510)
  let noise = 0,
    phase = 0
  for (let j = 0; j < n; j++) {
    const t = j / rate,
      u = j / n
    noise = noise * 0.88 + (Math.random() - 0.5) * 0.22
    phase +=
      (Math.PI *
        2 *
        freq *
        (1 + 0.65 * Math.exp(-15 * t) + (down ? -0.5 : 0.12) * u)) /
      rate
    const rumble = freq < 200
    const value =
      Math.sin(phase) * 0.36 +
      Math.sin(phase * 2.017) * 0.16 +
      (rumble ? noise * 1.8 : noise * 0.14) +
      Math.sin(phase * 3.73) * 0.08
    const envelope =
      Math.min(1, t * 90) *
      Math.exp(-4 * u) *
      (1 - u) *
      (i === 1 ? 0.6 + 0.4 * Math.cos(t * 32) : 1)
    v.setInt16(
      44 + 2 * j,
      Math.max(-1, Math.min(1, value * envelope)) * 26000,
      true,
    )
  }
  return (
    'data:audio/wav;base64,' +
    btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
  )
}
export function silence() {
  current?.stop()
}
export function play(kind: string, volume: number) {
  silence()
  try {
    if (!bank.has(kind))
      bank.set(
        kind,
        new Howl({ src: [synth(kind)], format: ['wav'], preload: true }),
      )
    current = bank.get(kind)!
    current.volume(volume / 100)
    current.play()
  } catch {
    console.warn('Audio tidak tersedia.')
  }
}
