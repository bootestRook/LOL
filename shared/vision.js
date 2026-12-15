import { blocked } from './map.js'

export const ward = { range: 6, radius: 10, duration: 60, cooldown: 90 }
// A basic attack from brush opens sight around the release point, not the moving attacker.
export const brushReveal = { radius: 2.4, duration: 2 }

// A ward may cross a thin ridge. If the endpoint itself is solid, move it
// back along the aim line until it reaches a clear patch of ground.
export function wardLocation(me, point) {
  const dx = point.x - me.x
  const dy = point.y - me.y
  const distance = Math.hypot(dx, dy)
  for (let d = Math.min(distance, ward.range); d > 0; d -= 0.1) {
    const x = me.x + (dx / distance) * d
    const y = me.y + (dy / distance) * d
    if (!blocked(x, y)) return { x, y }
  }
  return { x: me.x, y: me.y }
}

// Ground-plane distance used by the server and both fog renderers.
export function visionRadius(unit) {
  return unit.kind === 'hero' ? 15 : unit.kind === 'minion' ? 9 : 11
}
