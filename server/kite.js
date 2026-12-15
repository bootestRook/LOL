import { cooldown, heroes, kiteCapacity, kiteSpeed, kiteWeaveCd } from '../shared/data.js'
import { contact, destination, distSq, inside, kiteEnd, kiteOrigin, mobile, structure } from '../shared/aim.js'
import { blocked } from '../shared/map.js'
import { effectValue, kite } from '../shared/skill-values.js'
import { blockSpell, justBlocked } from './items/defense.js'
import { stopDash } from './tide.js'

const { skills, passive } = heroes[8]
const [dash, swap, field, spin] = skills
const remaining = (n, dt) => n > dt + 1e-7 ? n - dt : 0
const enemy = (h, u) => u.hp > 0 && u.team !== h.team && !u.untargetable && mobile(u)
const point = u => ({ x: u.x, y: u.y })
const bonusHp = u => u.kind === 'hero' ? Math.max(0, u.maxHp - u.baseHp) : 0

// A fixed point on the reflection axis, independent of which side we occupy.
function reflect(h) {
  const pivot = h._kitePivot
  h.kite = kiteEnd({ ...pivot, kite: pivot, kiteAxis: h.kiteAxis }, h)
}

function clearPaper(h) {
  h.kite = h.kiteField = h.kiteAxis = h._kitePivot = h._kiteFlight = null
  h.kiteTime = h.kiteShards = h.recast[2] = h._kiteUltCd = 0
  h._input.casts.delete(1)
  if (h._input.casts.get(2)?.second) h._input.casts.delete(2)
}

export function resetKite(h, died = false) {
  if (h.kiteField) h.cd[2] = h._kiteUltCd
  h.recast = [0, 0, 0, 0]
  h.weaveCd = h.kiteEmpower = 0
  h._kiteMarks = new Map()
  if (!died) {
    h.swaps = kiteCapacity(h)
    h.swapRecharge = 0
  }
  clearPaper(h)
  syncKiteButtons(h)
}

// R keeps ticking behind the replacement button. A depleted pool never
// ends the field and a successful hit may reopen both buttons mid-flight.
export function syncKiteButtons(h) {
  h.cd[1] = h._kiteFlight?.left || (h.swaps ? 0 : h.swapRecharge)
  if (h.kiteField) h.cd[2] = h.cd[1]
}

function recharge(h) {
  const max = kiteCapacity(h)
  h.swaps = Math.min(max, h.swaps + 1)
  if (h.swaps === max) h.swapRecharge = 0
  else if (!h.swapRecharge) h.swapRecharge = cooldown(h, 1)
  syncKiteButtons(h)
}

function shardPoint(h, i) {
  const a = i * 2 * Math.PI / field.shards
  return { x: h.kiteField.x + Math.cos(a) * field.radius, y: h.kiteField.y + Math.sin(a) * field.radius }
}

function fire(sim, h, u, i) {
  h.kiteShards &= ~(1 << i)
  sim.emit('kiteShard', { src: h.id, target: u.id, targetTeam: u.team, ...shardPoint(h, i), tx: u.x, ty: u.y })
  sim.damage(h, u, effectValue(h, kite.R.damage, h.ranks[2]) + 0.02 * bonusHp(u))
}

// One successful action grants one stock. Echoes, bonus damage, shards
// and the other targets of an area hit don't recursively refill the pool.
function fieldHit(sim, h, u) {
  if (!h.kiteField || !h.hp) return
  recharge(h)
  if (!h.kiteShards || !u.hp || !mobile(u)) return
  let best, distance = Infinity
  for (let i = 0; i < field.shards; i++) {
    if (!(h.kiteShards & (1 << i))) continue
    const d = distSq(shardPoint(h, i), u)
    if (d < distance) {
      distance = d
      best = i
    }
  }
  fire(sim, h, u, best)
}

function fold(sim, h) {
  stopKiteFlight(h)
  if (h.kiteField) {
    h.weaveCd = 0
    const nearby = sim.units.filter(u => enemy(h, u) && inside(u, h.kiteField, field.radius))
    for (let i = 0; i < field.shards && h.hp; i++) {
      if (!(h.kiteShards & (1 << i))) continue
      const living = nearby.filter(u => u.hp > 0)
      if (!living.length) break
      const heroes = living.filter(u => u.kind === 'hero')
      const pool = heroes.length ? heroes : living
      fire(sim, h, pool[Math.floor(Math.random() * pool.length)], i)
    }
    if (h.kiteField) h.cd[2] = h._kiteUltCd
  }
  clearPaper(h)
  syncKiteButtons(h)
}

export function syncKite(sim, h) {
  if (!h.kite) return
  if (!h.kiteTime || (h.kiteField && distSq(h, h.kiteField) > field.radius ** 2)) return fold(sim, h)
  reflect(h)
}

export const kiteFlightTime = h =>
  Math.min(0.45, Math.max(0.15, Math.ceil(Math.sqrt(distSq(h, h.kite)) / kiteSpeed(h.ranks[1]) * 20) / 20))

export function stopKiteFlight(h) {
  if (!h._kiteFlight) return
  if (blocked(h.x, h.y, h.r)) Object.assign(h, h._kiteFlight.safe)
  h._kiteFlight = null
  reflect(h)
  syncKiteButtons(h)
}

export function tickKite(sim, h, dt) {
  h.weaveCd = remaining(h.weaveCd, dt)
  h.kiteEmpower = remaining(h.kiteEmpower, dt)
  for (const [u, m] of h._kiteMarks) if (!u.hp || m.until <= sim.time) h._kiteMarks.delete(u)
  if (h.swapRecharge) {
    h.swapRecharge = remaining(h.swapRecharge, dt)
    if (!h.swapRecharge) recharge(h)
  }
  if (!h.kite) return
  h.kiteTime = remaining(h.kiteTime, dt)
  const flight = h._kiteFlight
  if (flight) {
    if (h.root || h.stun || h.airborne || h.untargetable) stopKiteFlight(h)
    else {
      const step = Math.min(1, dt / flight.left)
      h.x += (flight.to.x - h.x) * step
      h.y += (flight.to.y - h.y) * step
      if (!blocked(h.x, h.y, h.r)) flight.safe = point(h)
      flight.left = remaining(flight.left, dt)
      if (!flight.left) stopKiteFlight(h)
    }
  }
  if (h.kiteField) {
    h._kiteUltCd = remaining(h._kiteUltCd, dt)
    h.recast[2] = h.kiteTime
    h._kiteHeal = remaining(h._kiteHeal, dt)
    if (!h._kiteHeal) {
      sim.heal(h, h, effectValue(h, kite.R.heal, h.ranks[2]))
      h._kiteHeal = 0.5
    }
  }
  syncKiteButtons(h)
  syncKite(sim, h)
}

function ratio(h) {
  const fraction = Math.min(1, Math.sqrt(distSq(h, h.kite)) / (2 * field.radius))
  return passive.echo + (passive.maxEcho - passive.echo) * fraction
}

// Bits 1 and 2 represent distinct attackers. The mark belongs to the victim,
// the recovery timer to the caster. A fresh life cannot inherit a mark.
function mark(sim, h, u, sources) {
  if (h.weaveCd || !h.hp) return
  const old = h._kiteMarks.get(u)
  if (old && old.until > sim.time && old.life === u._life) sources |= old.sources
  if (sources !== 3) {
    h._kiteMarks.set(u, { sources, until: sim.time + passive.mark, life: u._life })
    return
  }
  h._kiteMarks.clear()
  h.weaveCd = kiteWeaveCd(h)
  h.cd[0] = h.cd[3] = 0
  sim.emit('weave', { src: h.id, target: u.id, targetTeam: u.team, x: u.x, y: u.y })
  if (u.hp) sim.damage(h, u, effectValue(h, kite.p.damage) + 0.03 * bonusHp(u))
}

export function kiteAttack(sim, h, u, body = true) {
  const tower = structure(u)
  if (!tower && !mobile(u)) return
  const extra = h.kiteEmpower && !tower ? effectValue(h, kite.Q.bonus, h.ranks[0]) : 0
  h.kiteEmpower = 0
  const paper = !body || (h.kite && inside(u, h.kite, h.range))
  if (paper) sim.emit('kite', { src: h.id, skill: -1, ...h.kite, tx: u.x, ty: u.y })
  const amount = (body ? extra : 0) + (paper ? (h.atk + extra) * (tower ? 0.1 : ratio(h)) : 0)
  if (amount && u.hp) sim.damage(h, u, amount)
  if (!tower) mark(sim, h, u, (body ? 1 : 0) | (paper ? 2 : 0))
  fieldHit(sim, h, u)
}

function cross(sim, h, slot, origin, end, rank) {
  if (!h.kite) {
    Object.assign(h, kiteOrigin({ ...origin, angle: h.angle }, end))
    h._kitePivot = { x: (origin.x + h.kite.x) / 2, y: (origin.y + h.kite.y) / 2 }
    h.kiteTime = swap.duration
  }
  const from = h.kite
  reflect(h)
  const sweep = slot === 3
  const amount = effectValue(h, sweep ? kite.W.damage : kite.Q.damage, rank)
  const share = ratio(h)
  if (sweep) sim.haste(h, spin.haste, 1)
  else h.kiteEmpower = dash.empower
  sim.emit('kite', { src: h.id, skill: slot, ...from, tx: h.kite.x, ty: h.kite.y })
  let primary, bodyHits = 0, paperHits = 0
  for (const u of sim.units) {
    if (!enemy(h, u)) continue
    const body = sweep ? inside(u, h, spin.radius) : contact(u, origin, end, dash.radius) < Infinity
    const paper = sweep ? inside(u, h.kite, spin.radius) : contact(u, from, h.kite, dash.radius) < Infinity
    if (!body && !paper) continue
    // A spell ward intercepts both paths of the same cast.
    const total = (body ? amount : 0) + (paper ? amount * share : 0)
    sim.damage(h, u, total, false, 0, { kind: 'spell', type: 'physical', slot, area: true })
    if (justBlocked(sim, h, u) || !h.hp) continue
    if (!primary || u.kind === 'hero' && primary.kind !== 'hero') primary = u
    if (body) bodyHits++
    if (paper) paperHits++
    if (!sweep) sim.slow(u, dash.slow[rank - 1], 1.5, h)
    mark(sim, h, u, (body ? 1 : 0) | (paper ? 2 : 0))
  }
  if (sweep && primary) {
    const count = n => n ? 1 + (n - 1) / 4 : 0
    sim.heal(h, h, effectValue(h, kite.W.heal, rank) * (count(bodyHits) + share * count(paperHits)))
  }
  if (primary) fieldHit(sim, h, primary)
  syncKite(sim, h)
}

function openField(sim, h, origin, end) {
  h.kite = origin
  h.kiteField = h._kitePivot = { x: (origin.x + end.x) / 2, y: (origin.y + end.y) / 2 }
  h.kiteAxis = { x: -Math.sin(h.angle), y: Math.cos(h.angle) }
  h.kiteTime = h.recast[2] = field.duration
  h.kiteShards = (1 << field.shards) - 1
  h._kiteHeal = 0.5
  h._kiteUltCd = h.cd[2]
  h.weaveCd = 0
  syncKiteButtons(h)
  for (const u of sim.units) {
    if (!enemy(h, u) || u.type === 'dragon' || u.type === 'titan' ||
        contact(u, origin, end, field.width) === Infinity) continue
    if (u.kind === 'hero' && blockSpell(sim, h, u)) continue
    stopDash(u)
    stopKiteFlight(u)
    const center = h.kiteField
    Object.assign(u, destination(u, field, center.x - u.x, center.y - u.y))
    sim.root(u, 1, h)
  }
}

export function castKite(sim, h, slot, origin, end, rank, second) {
  if (slot === 0 || slot === 3) return cross(sim, h, slot, origin, end, rank)
  if (slot === 2 && !second) return openField(sim, h, origin, end)
  h.swaps--
  if (!h.swapRecharge) h.swapRecharge = cooldown(h, 1)
  h._kiteFlight = { left: kiteFlightTime(h), to: end, safe: origin }
  h._input.casts.delete(1)
  h._input.casts.delete(2)
  syncKiteButtons(h)
}
