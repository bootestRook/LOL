import { move } from '../shared/map.js'

// The seat keeps its original ID while commands, aiming and the camera
// temporarily belong to another unit.
export function controlledHero(units, id) {
  const body = units.find(u => u.id === id)
  return body.puppetId == null ? body : units.find(u => u.id === body.puppetId)
}

// A click supplies an endpoint, whereas a stick supplies a direction. Never
// predict beyond the final short step while waiting for the arrival snapshot.
function advance(pos, command, speed, seconds, radius) {
  const { moveTo } = command
  const x = moveTo ? moveTo.x - pos.x : command.x
  const y = moveTo ? moveTo.y - pos.y : command.y
  const distance = Math.hypot(x, y)
  if (!distance) return pos
  const scale = moveTo ? Math.min(1, speed * seconds / distance)
    : speed * seconds / Math.max(1, distance)
  return move(pos, x * scale, y * scale, radius)
}

// Follow a new direction on the next render, between the host's 20 Hz updates.
// Only the displayed position is predicted. Range checks, spells and collision
// outcomes always use the simulation's position.
export function playerMotion(last, me, command, dt, age, from = me) {
  if (!last || !me.hp || me.stun || me.root || me.binding || me.airborne || me.dashing || me.recall || age > 0.12) return me
  // Only the host knows the route for a targeted spell or touch pursuit.
  // Correcting towards a succession of stationary predictions pulses at 20 Hz.
  if (!(command.x || command.y) && (command.cast?.chase || command.priority)) {
    const w = Math.min(1, age / 0.05)
    return { x: from.x + (me.x - from.x) * w, y: from.y + (me.y - from.y) * w }
  }
  if (me.windup && (command.attack || !(command.x || command.y))) return me
  const step = Math.min(dt, 0.08)
  const p = advance(last, command, me.speed, step, me.r)
  const goal = advance(me, command, me.speed, Math.min(age, 0.05), me.r)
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
