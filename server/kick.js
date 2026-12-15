import { contact, kickLanding, mobile } from '../shared/aim.js'
import { heroes } from '../shared/data.js'
import { effectValue, tide } from '../shared/skill-values.js'
import { cancelAttack } from './attacks.js'
import { areaDamage, stopDash } from './tide.js'
import { blockSpell } from './items/defense.js'
import { onControl } from './equipment.js'

export function kickDamage(hero, rank = hero.ranks[2]) {
  return effectValue(hero, tide.R.damage, rank)
}

// Knockups ignore tenacity. Epic monsters still take the collision damage.
export function lift(sim, hero, unit, duration = 1) {
  if (unit.type === 'dragon' || unit.type === 'titan') return
  unit.airborne = Math.max(unit.airborne, duration)
  if (unit.kind !== 'hero') return
  onControl(sim, hero, unit, true)
  stopDash(unit)
  cancelAttack(unit)
  unit.recall = 0
  unit.target = null
  // Held stick/attack commands are sent only on changes. Clear one-shots only.
  unit._input.casts.clear()
  Object.assign(unit._input, { tapUntil: 0, recall: false, ward: null })
}

const { kickRadius } = heroes[6].skills[2]
function collide(sim, k, from) {
  for (const u of sim.units) {
    if (!u.hp || u.untargetable || !mobile(u) || u.team === k.hero.team || k.hit.has(u.id)) continue
    if (contact(u, from, k.target, kickRadius) === Infinity) continue
    k.hit.add(u.id)
    if (u.kind === 'hero' && blockSpell(sim, k.hero, u)) continue
    lift(sim, k.hero, u)
    areaDamage(sim, k.hero, u, k.damage, 2, k.maskDamage)
  }
}

export function kick(sim, hero, target, rank) {
  if (target.untargetable || !sim.visible(hero.team, target)) {
    hero.cd[2] = 0
    return
  }

  // Resolve direction only after the windup, including any last-frame Flash.
  if (blockSpell(sim, hero, target)) return
  lift(sim, hero, target)
  const { x, y } = target
  if (x !== hero.x || y !== hero.y) hero.angle = Math.atan2(y - hero.y, x - hero.x)
  const end = kickLanding(hero, target)
  const flight = Math.hypot(end.x - x, end.y - y) / 8
  target._landingAt = sim.time + flight
  const damage = kickDamage(hero, rank)
  const bonus = Math.max(0, target.maxHp - target.baseHp) * (9 + 3 * rank) / 100
  const k = { hero, target, x, y, end, flight, elapsed: 0, damage: damage + bonus, maskDamage: hero.maskDamage, hit: new Set([target.id]) }
  sim.kicks.push(k)
  sim.emit('tideHit', { src: hero.id, target: target.id, skill: 2, x, y, tx: end.x, ty: end.y, flight })
  sim.callForHelp(target, hero)
  areaDamage(sim, hero, target, damage, 2)
  collide(sim, k, target)
}

// The body remains a collider for the full second, even if the kick killed
// the primary target or a cliff shortened the actual flight.
export function tickKicks(sim, dt) {
  for (let i = sim.kicks.length - 1; i >= 0; i--) {
    const k = sim.kicks[i]
    k.elapsed += dt
    const from = { x: k.target.x, y: k.target.y }
    const t = k.elapsed >= k.flight ? 1 : k.elapsed / k.flight
    k.target.x = k.x + (k.end.x - k.x) * t
    k.target.y = k.y + (k.end.y - k.y) * t
    if (k.elapsed + 1e-7 >= 1) sim.kicks.splice(i, 1)
    else collide(sim, k, from)
  }
}
