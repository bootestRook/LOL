import { castBuffer, heroes } from '../shared/data.js'
import { contact, distSq, inside, mobile } from '../shared/aim.js'
import { blocked } from '../shared/map.js'

const [wave, shock, , guard] = heroes[6].skills
const remaining = (s, dt) => s > dt + 1e-7 ? s - dt : 0
const waveDamage = (hero, rank) => 30 + 30 * rank + 0.9 * (hero.atk - hero.baseAtk)

export function initTide(h) {
  h.recast = [0, 0, 0, 0]
  h._tideCd = [0, 0, 0, 0]
  h.flurry = h.flurryTime = 0
  h.qTarget = null
  h._echo = []
}

// The first cast starts its cooldown. While a recast replaces the button,
// keep counting the original cooldown, even when the second cast is unused.
function openRecast(h, i) {
  h._tideCd[i] = h.cd[i]
  h.cd[i] = i === 1 ? 0.1 : 0
  h.recast[i] = 3
}

function closeRecast(h, i) {
  h.cd[i] = h._tideCd[i]
  h.recast[i] = h._tideCd[i] = 0
}

function flurry(h, hits) {
  h.flurry = hits
  if (!hits) h.flurryTime = 0
  // Keep the fraction already earned when weaving a skill between strikes.
  // Refreshing the two charges must not reset or accelerate the timer again.
  const interval = heroes[6].interval / (1 + h._attackSpeed + (hits ? 0.4 : 0))
  h.attackCd *= interval / h.interval
  h.interval = interval
}

export function onTideAttack(sim, h, target, dealt) {
  if (mobile(target)) drain(sim, h, dealt)
  if (!h.flurry) return
  const energy = h.level < 7 ? 20 : h.level < 13 ? 30 : 40
  h.mana = Math.min(h.maxMana, h.mana + energy * h.flurry / 2)
  flurry(h, h.flurry - 1)
}

function drain(sim, h, dealt) {
  if (h.buffs.omnivamp) sim.heal(h, h, dealt * h._vamp)
}

export function areaDamage(sim, h, target, amount) {
  const dealt = sim.damage(h, target, amount)
  drain(sim, h, target.kind === 'hero' ? dealt : dealt / 3)
}

export function canRecast(sim, h, index) {
  if (index === 0) {
    const target = sim.byId.get(h.qTarget)
    return target?.hp && !target.untargetable && distSq(h, target) <= wave.recast.range ** 2
  }
  return index === 3 || h._echo.some(u => u.hp && inside(u, h, shock.recast.radius))
}

// The second press is meaningful only while a first hit can still open Q/E.
// Do not predict a hit or expose the potential victim to the client.
export function recastPending(h, index, time) {
  if (index === 0 && h._wave) return true
  return (index === 0 || index === 1) && h._windup?.skill === index &&
    h._windup.until - time <= castBuffer + 1e-7
}

function launch(h, origin, end, rank) {
  const length = Math.hypot(end.x - origin.x, end.y - origin.y)
  if (!length) return
  h._wave = {
    ...origin, dx: (end.x - origin.x) / length, dy: (end.y - origin.y) / length,
    left: length, damage: waveDamage(h, rank),
  }
}

function flyWave(sim, h, dt) {
  const p = h._wave
  const step = Math.min(p.left, wave.projectileSpeed * dt)
  const end = { x: p.x + step * p.dx, y: p.y + step * p.dy }
  let nearest = Infinity, victim
  for (const u of sim.units) {
    if (u.team === h.team || !u.hp || u.untargetable || !mobile(u)) continue
    const distance = contact(u, p, end, wave.radius)
    if (distance < nearest) {
      nearest = distance
      victim = u
    }
  }
  if (!victim) {
    Object.assign(p, end)
    p.left -= step
    if (p.left < 1e-7) h._wave = null
    return
  }
  h._wave = null
  h.qTarget = victim.id
  sim.emit('tideHit', { src: h.id, skill: 0, target: victim.id, x: victim.x, y: victim.y })
  drain(sim, h, sim.damage(h, victim, p.damage))
  if (victim.hp) openRecast(h, 0)
  else h.qTarget = null
}

function dash(h, target, rank, attack) {
  stopDash(h)
  h._dash = { target, attack, rank, safe: { x: h.x, y: h.y } }
}

// Dashes can cross a ridge. On interruption never leave a unit inside it.
export function stopDash(h) {
  if (!h._dash) return
  Object.assign(h, h._dash.safe)
  if (h._dash.attack) h.qTarget = null
  h._dash = null
}

function advanceDash(sim, h, dt) {
  const d = h._dash
  const { target, attack, rank } = d
  if (!target.hp || target.untargetable || (target.kind === 'ward' && !sim.byId.get(-target.id - 1)?.ward)) return stopDash(h)
  const dx = target.x - h.x, dy = target.y - h.y
  const distance = Math.hypot(dx, dy)
  const step = ((attack ? wave.recast : guard).dashSpeed + h.speed) * dt
  const gap = attack ? (target.r + h.r) * 0.86 : 0
  const length = Math.min(step, Math.max(0, distance - gap))
  if (distance) {
    h.angle = Math.atan2(dy, dx)
    h.x += dx * length / distance
    h.y += dy * length / distance
  }
  if (!blocked(h.x, h.y, h.r)) d.safe = { x: h.x, y: h.y }
  if (distance > gap + step + 1e-7) return
  // If the near edge of an enemy overlaps terrain, land at its clear centre.
  if (blocked(h.x, h.y, h.r) && !blocked(target.x, target.y, h.r)) d.safe = { x: target.x, y: target.y }
  stopDash(h)
  if (attack) {
    const damage = waveDamage(h, rank) * (2 - target.hp / target.maxHp)
    sim.emit('tideHit', {
      src: h.id, target: target.id, skill: 0, second: true,
      x: target.x, y: target.y, angle: h.angle,
    })
    drain(sim, h, sim.damage(h, target, damage))
  } else shield(sim, h, target, rank)
}

function shield(sim, h, target, rank) {
  const amount = 15 + 45 * rank + 0.8 * h.ap
  sim.shield(h, amount, 2)
  if (target !== h && target.kind === 'hero') sim.shield(target, amount, 2)
}

function slam(sim, h, rank) {
  sim.emit('tideHit', { src: h.id, skill: 1, x: h.x, y: h.y })
  const damage = 10 + 25 * rank + 0.9 * h.atk
  h._echo = sim.units.filter(u => u.hp && !u.untargetable && u.team !== h.team && mobile(u) && inside(u, h, shock.radius))
  if (!h._echo.length) return
  h._echoUntil = sim.time + 4
  for (const u of h._echo) {
    u.tideMark = h.id
    areaDamage(sim, h, u, damage)
  }
  openRecast(h, 1)
}

function ebb(h, rank) {
  for (const u of h._echo) {
    if (!u.hp || u.untargetable || !inside(u, h, shock.recast.radius) || u.type === 'dragon' || u.type === 'titan') continue
    u.tideSlow = (25 + 10 * rank) / 100
    u._decay = u.tideSlow / (u.buffs?.cleanse ? 1.4 : 4)
    u._slow = Math.max(u._slow, u.tideSlow)
  }
}

export function primeFlurry(h) {
  h.flurryTime = 3
  flurry(h, 2)
}

export function castTide(sim, h, i, origin, end, rank, second) {
  if (second) closeRecast(h, i)
  if (i === 0) {
    if (second) dash(h, end, rank, true)
    else launch(h, origin, end, rank)
  }
  if (i === 1) {
    if (second) ebb(h, rank)
    else slam(sim, h, rank)
  }
  if (i === 3) {
    if (second) {
      h._vamp = (6 + 4 * rank) / 100
      h.buffs.omnivamp = 4
    } else {
      openRecast(h, i)
      if (end === h) shield(sim, h, h, rank)
      else dash(h, end, rank, false)
    }
  }
}

function clearEcho(h) {
  for (const u of h._echo) if (u.tideMark === h.id) delete u.tideMark
  h._echo = []
  h._echoUntil = 0
}

export function resetTide(h) {
  stopDash(h)
  clearEcho(h)
  for (const i of [0, 1, 3]) if (h.recast[i]) closeRecast(h, i)
  h.qTarget = h._wave = null
  delete h.buffs.omnivamp
  flurry(h, 0)
}

export function tickTide(sim, h, dt) {
  if (h.flurry) {
    h.flurryTime = remaining(h.flurryTime, dt)
    if (!h.flurryTime) flurry(h, 0)
  }
  if (h._echoUntil && sim.time >= h._echoUntil - 1e-7) clearEcho(h)
  for (const i of [0, 1, 3]) {
    if (!h.recast[i]) continue
    h._tideCd[i] = remaining(h._tideCd[i], dt)
    h.recast[i] = remaining(h.recast[i], dt)
    if (h.recast[i] && (i !== 0 || sim.byId.get(h.qTarget)?.hp)) continue
    closeRecast(h, i)
    if (i === 0) h.qTarget = null
  }
  if (h._wave) flyWave(sim, h, dt)
  if (h._dash) advanceDash(sim, h, dt)
}
