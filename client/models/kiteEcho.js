import { silhouette } from './echo.js'

export function createKiteEchoes(scene) {
  const copies = new Map()
  const actions = new Map()

  function cast(e, time) {
    // The swap event describes the body travelling towards the paper.
    const swap = e.kind === 'cast'
    const yaw = Math.atan2(e.tx - e.x, e.ty - e.y) + (swap ? Math.PI : 0)
    actions.set(e.src, { time, yaw, skill: swap ? 1 : e.skill, duration: swap ? e.duration : .32 })
  }

  function draw(units, time, dt, onScreen) {
    // A puppet can return to its ordinary form or vanish with an active kite.
    const present = id => units.some(u => u.id === id && u.type === 8)
    for (const id of actions.keys()) if (!present(id)) actions.delete(id)
    for (const id of copies.keys()) if (!present(id)) remove(id)
    for (const u of units) {
      if (u.type !== 8) continue
      const point = u.kite
      if (!point || !onScreen(point.x, point.y)) {
        if (copies.has(u.id)) copies.get(u.id).actor.root.visible = false
        if (!point) actions.delete(u.id)
        continue
      }
      if (!copies.has(u.id)) copies.set(u.id, silhouette(scene, 8))
      const { actor, material } = copies.get(u.id)
      const action = actions.get(u.id)
      const active = action && (action.skill !== 1 || u.dashing)
      const attack = active ? Math.min(1, (time - action.time) / action.duration) : 1
      const pulse = Math.sin(time * 3.6)
      // A revealed paper figure must never point out its hidden owner.
      const axis = u.kiteAxis
      const yaw = u.hidden ? .7 : Math.PI / 2 - 2 * Math.atan2(axis.y, axis.x) + u.angle
      const overlap = u.hidden ? 1 : Math.min(1, Math.hypot(u.x - point.x, u.y - point.y))
      const moving = actor.root.visible && Math.hypot(point.x - actor.root.position.x, point.y - actor.root.position.z) > .003
      actor.root.visible = true
      actor.root.position.set(point.x, .17 + .06 * pulse, point.y)
      actor.root.rotation.y = attack < 1 && action.skill !== 3 ? action.yaw : yaw
      actor.root.scale.setScalar(1 + (u.sizePct || 0))
      actor.update(time, dt, { moving: moving && attack === 1, skill: action?.skill ?? -1, hit: 0, attack })
      material.uniforms.fade.value = Math.min(1, 5 * u.kiteTime) * (.35 + .44 * overlap)
      material.uniforms.phase.value = 4 * time
    }
  }

  function remove(id) {
    const { actor, material } = copies.get(id)
    actor.root.removeFromParent()
    actor.dispose()
    material.dispose()
    copies.delete(id)
  }

  function dispose() {
    for (const id of copies.keys()) remove(id)
  }
  return { cast, draw, dispose }
}
