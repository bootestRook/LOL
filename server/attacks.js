import { heroes, rollAttack } from '../shared/data.js'
import { inside, mobile } from '../shared/aim.js'
import { passive } from './abilities.js'
import { hitKeg } from './lanterns.js'
import { consumeSpellblade } from './spellblade.js'
import { consumeStarAttack } from './stars.js'

// Align the release and the impact to the same 50 ms steps seen by clients.
const steps = (seconds) => Math.round(seconds * 20) / 20

export function beginAttack(sim, hero, target) {
  hero.target = target.id
  if (hero.attackCd > 0) return
  const def = heroes[hero.type]
  const duration = steps(def.windup * hero.interval / def.interval)
  hero.angle = Math.atan2(target.y - hero.y, target.x - hero.x)
  hero._swing = { target, duration, release: sim.time + duration, touch: hero._input.target == null }
  // Count the windup inside the interval. Only continuous attacks carry the
  // fraction of a step by which the previous cooldown ended early.
  hero.attackCd = hero.interval - hero._attackOvershoot
}

export function cancelAttack(hero) {
  if (!hero._swing) return
  hero._swing = null
  hero.attackCd = 0
  hero.target = null
}

export function advanceAttack(sim, hero) {
  const { target, release, duration } = hero._swing
  // Alternating turn order can give a fleeing hero one extra step. Allow for
  // both positions rounding to centimetres when the attack was accepted.
  const walk = target.kind === 'hero' ? target.speed * (duration + 0.05) + 0.02 : 0
  const reach = hero.range + Math.max(0.75, walk)
  if (target.locked || target.untargetable || !inside(target, hero, reach) || !sim.visible(hero.team, target)) {
    cancelAttack(hero)
    return false
  }
  hero.target = target.id
  hero.angle = Math.atan2(target.y - hero.y, target.x - hero.x)
  if (sim.time + 1e-7 < release) return true
  hero._swing = null
  const speed = heroes[hero.type].projectileSpeed
  const dist = Math.hypot(target.x - hero.x, target.y - hero.y)
  const flight = speed ? Math.max(0.05, steps(dist / speed)) : 0
  sim.emitAttack(hero, target, flight)

  // Once launched, the shot belongs to this target even if the player moves,
  // switches orders or dies. A respawn is a different life.
  const { atk, lifesteal, _life } = hero
  const damage = mobile(target) || target.kind === 'keg' ? rollAttack(hero, atk) : atk * 0.72
  const bonus = hero.empower ? consumeStarAttack(hero, target) : 0
  const proc = consumeSpellblade(hero, sim.time)
  const red = hero.buffs.red
  const life = target._life
  function hit() {
    if (!target.hp || target._life !== life || target.locked || target.untargetable || sim.winner !== null) return
    if (target.kind === 'keg') return hitKeg(sim, hero, target, damage, 0, proc)
    const dealt = sim.damage(hero, target, damage + proc + bonus)
    if (hero._life !== _life) return
    if (mobile(target)) {
      if (target.kind === 'hero') sim.callForHelp(target, hero)
      if (red) sim.slow(target, 0.17, 1.2)
      if (lifesteal) sim.heal(hero, hero, dealt * lifesteal)
    }
    passive(sim, hero, target, dealt)
  }
  if (flight) sim.after(flight, hit)
  else hit()
  return true
}
