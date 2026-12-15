// The path sampler uses arc length, so isolated changes to a lane don't stretch its paving.
export function path(points) {
  const segments = []
  let length = 0
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i]
    const l = Math.hypot(q.x - p.x, q.y - p.y)
    const nx = (q.y - p.y) / l, ny = (p.x - q.x) / l
    segments.push({ ...p, nx, ny, start: length, end: length + l })
    length += l
  }
  function at(distance, offset = 0) {
    const i = segments.findIndex(s => distance < s.end)
    const n = i < 0 ? segments.length - 1 : i
    const s = segments[n], d = distance - s.start
    const before = segments[n - 1] || s, after = segments[n + 1] || s
    const a = Math.max(0, .5 - d * .15), b = Math.max(0, .5 - (s.end - distance) * .15)
    return [
      s.x - d * s.ny + offset * (a * before.nx + b * after.nx + (1 - a - b) * s.nx),
      s.y + d * s.nx + offset * (a * before.ny + b * after.ny + (1 - a - b) * s.ny),
    ]
  }
  return { length, at }
}

export function seed(n) {
  return () => ((n = Math.imul(n, 1664525) + 1013904223 | 0) >>> 0) / 4294967296
}
