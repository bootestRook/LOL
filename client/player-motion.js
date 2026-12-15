import { move } from '../shared/map.js'

// Follow a new direction on the next render, between the host's 20 Hz updates.
// Only the displayed position is predicted. Range checks, spells and collision
// outcomes always use the simulation's position.
export function playerMotion(last, me, command, dt, age) {
  if (!last || !me.hp || me.stun || me.root || me.airborne || me.dashing || me.recall || age > 0.12) return me
  if (me.windup && (command.attack || !(command.x || command.y))) return me
  const speed = me.speed / Math.max(1, Math.hypot(command.x, command.y))
  const vx = command.x * speed, vy = command.y * speed
  const step = Math.min(dt, 0.08)
  const p = move(last, vx * step, vy * step, me.r)
  const lead = Math.min(age, 0.05)
  const goal = move(me, vx * lead, vy * lead, me.r)
  const dx = goal.x - p.x, dy = goal.y - p.y
  // A change of direction just before a network update can put the new
  // goal on the opposite side. Limit corrections per frame, especially at
  // high refresh rates, and cap prediction at two steps against obstacles.
  const error = Math.hypot(dx, dy)
  if (error < 0.001) return goal
  const blend = Math.min(1 - Math.exp(-dt * 20), me.speed * step * 0.55 / error)
  const shown = move(p, dx * blend, dy * blend, me.r)
  const leadX = shown.x - me.x, leadY = shown.y - me.y
  const distance = Math.hypot(leadX, leadY)
  const limit = me.speed * 0.1
  if (distance <= limit) return shown
  return move(me, leadX * limit / distance, leadY * limit / distance, me.r)
}
