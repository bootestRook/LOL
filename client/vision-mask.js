import { brushAt, map } from '../shared/map.js'
import { brushReveal, visionRadius, ward } from '../shared/vision.js'

// Trace the same rounded strips as brushAt, once for both fog canvases.
const cover = new Path2D()
const patches = map.brush.map(({ x, y, dx, dy, r }) => {
  const path = new Path2D()
  const a = Math.atan2(dy, dx) - Math.PI / 2
  path.arc(x + dx, y + dy, r, a, a + Math.PI)
  path.arc(x - dx, y - dy, r, a + Math.PI, a + 2 * Math.PI)
  path.closePath()
  cover.addPath(path)
  return path
})

const structure = (u) => u.kind === 'tower' || u.kind === 'core'

export function clearSight(ctx, team, units, wards, reveals, light) {
  ctx.globalCompositeOperation = 'destination-out'
  for (const u of units) {
    if (u.team === team && u.hp && u.kind !== 'keg' && !structure(u)) light(u, visionRadius(u))
  }
  for (const w of wards) light(w, ward.radius)

  // Cover grass again, then lift only the part each source can actually see.
  ctx.globalCompositeOperation = 'source-over'
  ctx.fill(cover)
  ctx.globalCompositeOperation = 'destination-out'
  function inside(source, range, index) {
    if (index === -1) return
    ctx.save()
    ctx.clip(patches[index])
    light(source, range)
    ctx.restore()
  }
  for (const u of units) {
    if (u.team !== team || !u.hp || u.kind === 'keg') continue
    if (structure(u)) light(u, visionRadius(u))
    else inside(u, visionRadius(u), brushAt(u.x, u.y))
  }
  for (const w of wards) inside(w, ward.radius, brushAt(w.x, w.y))
  for (const p of reveals ?? []) {
    if (p.radius) light(p, p.radius)
    else inside(p, brushReveal.radius, p.brush)
  }
}
