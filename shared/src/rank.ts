import rules from '../../backend/config/rank-rules.json'
export const ranks = rules.rows
export function rank(level?: number | null) {
  const row = ranks.find(
    (r) => level != null && r.start <= level && r.end >= level,
  )
  return row && level != null ? { ...row, stars: level - row.base } : null
}
export function delta(a?: number | null, b?: number | null) {
  const first = rank(a),
    last = rank(b)
  return first && last && first.base === last.base
    ? last.stars - first.stars
    : null
}
export function progress(
  level: number | null | undefined,
  target: number | null,
) {
  const a = rank(level),
    b = rank(target)
  if (!a || !b) return null
  const base = a.base === b.base ? b.base : 0
  return {
    value: a.stars,
    goal: b.stars,
    title: b.title,
    comparable: a.base === b.base,
    percent:
      level! >= target!
        ? 100
        : Math.min(
            100,
            Math.max(0, (100 * (level! - base)) / Math.max(1, target! - base)),
          ),
  }
}
