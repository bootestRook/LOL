import { castBuffer, heroes } from '../shared/data.js'
import { intervalFor } from '../shared/hero-stats.js'
import { effectValue, tide, tideEnergy, tideSlow, tideVamp } from '../shared/skill-values.js'
import { contact, distSq, inside, mobile } from '../shared/aim.js'
import { blocked } from '../shared/map.js'
import { friendlyWard } from './items/vision.js'
import { blockSpell, justBlocked } from './items/defense.js'

const [wave, shock, , guard] = heroes[6].skills
const remaining = (s, dt) => s > dt + 1e-7 ? s - dt : 0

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
  const interval = intervalFor(h.type, h._attackSpeed + (hits ? 0.4 : 0), h.gearStats.attackSlow)
  h.attackCd *= interval / h.interval
  h.interval = interval
}

export function onTideAttack(sim, h, target, dealt) {
  if (mobile(target)) drain(sim, h, dealt)
  if (!h.flurry) return
  const energy = tideEnergy(h)
  h.mana = Math.min(h.maxMana, h.mana + energy * h.flurry / 2)
  flurry(h, h.flurry - 1)
}

function drain(sim, h, dealt) {
  if (h.buffs.omnivamp) sim.heal(h, h, dealt * h._vamp)
}

export function areaDamage(sim, h, target, amount, slot, maskDamage = h.maskDamage) {
  const type = slot === 1 ? 'magic' : 'physical'
  const dealt = sim.damage(h, target, amount, false, 0, { kind: 'spell', type, slot, area: true, maskDamage })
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
    left: length, damage: effectValue(h, tide.Q.damage, rank),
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
  drain(sim, h, sim.damage(h, victim, p.damage, false, 0, { kind: 'spell', type: 'physical', slot: 0 }))
  if (justBlocked(sim, h, victim)) return
  sim.emit('tideHit', { src: h.id, skill: 0, target: victim.id, x: victim.x, y: victim.y })
  if (victim.hp) {
    h.qTarget = victim.id
    openRecast(h, 0)
  }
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
  if (!target.hp || target.untargetable || (target.kind === 'ward' && !friendlyWard(sim, h, target.id))) return stopDash(h)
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
    const damage = effectValue(h, tide.Q.damage, rank) * (2 - target.hp / target.maxHp)
    sim.emit('tideHit', {
      src: h.id, target: target.id, skill: 0, second: true,
      x: target.x, y: target.y, angle: h.angle,
    })
    drain(sim, h, sim.damage(h, target, damage, false, 0, { kind: 'spell', type: 'physical', slot: 0 }))
  } else shield(sim, h, target, rank)
}

function shield(sim, h, target, rank) {
  const amount = effectValue(h, tide.W.shield, rank)
  sim.shield(h, amount, 2, h)
  if (target !== h && target.kind === 'hero') sim.shield(target, amount, 2, h)
}

function slam(sim, h, rank) {
  sim.emit('tideHit', { src: h.id, skill: 1, x: h.x, y: h.y })
  const damage = effectValue(h, tide.E.damage, rank)
  // With enough haste a new shock can replace the last one before its marks expire.
  clearEcho(h)
  for (const u of sim.units) {
    if (!u.hp || u.untargetable || u.team === h.team || !mobile(u) || !inside(u, h, shock.radius)) continue
    areaDamage(sim, h, u, damage, 1)
    if (!u.hp || justBlocked(sim, h, u)) continue
    u.tideMark = h.id
    h._echo.push(u)
  }
  if (!h._echo.length) return
  h._echoUntil = sim.time + 4
  openRecast(h, 1)
}

function ebb(sim, h, rank) {
  for (const u of h._echo) {
    if (!u.hp || u.untargetable || !inside(u, h, shock.recast.radius)) continue
    if (u.kind === 'hero' && blockSpell(sim, h, u)) continue
    sim.slow(u, tideSlow(rank) / 100, 4, h, true)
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
    if (second) ebb(sim, h, rank)
    else slam(sim, h, rank)
  }
  if (i === 3) {
    if (second) {
      h._vamp = tideVamp(rank) / 100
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
