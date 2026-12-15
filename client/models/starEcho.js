import { silhouette } from './echo.js'

export function createStarEchoes(scene) {
  const pool = []
  const steps = new Map()
  function cast(e, time, returning) {
    if (e.second) return steps.delete(e.src)
    const dx = e.tx - e.x, dy = e.ty - e.y
    const yaw = Math.atan2(dx, dy)
    const originYaw = returning ? steps.get(e.src)?.originYaw : yaw
    steps.set(e.src, { time, x: e.x, y: e.y, dx, dy, yaw, originYaw })
  }

  function draw(units, time, onScreen) {
    let count = 0
    // A temporary form can disappear without sending another recast frame.
    for (const id of steps.keys()) {
      if (!units.some(u => u.id === id && u.type === 7)) steps.delete(id)
    }
    function pose(x, y, lift, yaw, attack, fade) {
      if (!onScreen(x, y)) return
      const { actor, material } = pool[count++] ??= silhouette(scene, 7)
      actor.root.visible = true
      actor.root.position.set(x, lift, y)
      actor.root.rotation.y = yaw
      // Pooled impressions are independent poses, never blend from the
      // previous occupant's last frame.
      actor.update(time, .08, { moving: false, skill: 0, hit: 0, attack })
      material.uniforms.fade.value = fade
      material.uniforms.phase.value = time * 5
    }
    for (const u of units) {
      if (u.type !== 7) continue
      if (!u.hp || !u.recast[0]) {
        steps.delete(u.id)
        continue
      }
      const step = steps.get(u.id)
      // The server grants vision of the marker separately from the caster.
      // Never turn a hidden destination into a direction for the echo.
      if (u.anchor) {
        const pulse = Math.sin(time * 3.7)
        const fade = Math.min(1, u.recast[0] * 4) * (.73 + .08 * pulse)
        pose(u.anchor.x, u.anchor.y, .18 + .05 * pulse, step?.originYaw ?? .7, .83, fade)
      }
      if (!step || u.hidden || u.untargetable || time - step.time >= .34) continue
      const { x, y, dx, dy, yaw } = step
      const copies = Math.floor(Math.hypot(dx, dy) / 1.3)
      for (let i = 1; i <= copies; i++) {
        const f = i / (copies + 1)
        const age = time - step.time - .05 * f
        if (age < 0 || age >= .29) continue
        const fade = (.22 + .52 * f) * (1 - (age / .29) ** 2)
        pose(x + dx * f, y + dy * f, .12 * f, yaw, .16 + .31 * f, fade)
      }
    }
    for (let i = count; i < pool.length; i++) pool[i].actor.root.visible = false
  }
  function dispose() {
    for (const { actor, material } of pool) {
      actor.root.removeFromParent()
      actor.dispose()
      material.dispose()
    }
  }
  return { cast, draw, dispose }
}
