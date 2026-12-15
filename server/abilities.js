import { heroes, cooldown, isDoll, manaCost, skillFor, skillKeys, starLimit } from '../shared/data.js'
import { castSilk, gatherShard } from './silk.js'
import { dollEnd } from '../shared/silk.js'
import { basicValues } from '../shared/basic-values.js'
import { effectValue } from '../shared/skill-values.js'
import { canTargetSpell, smartAim, spellTarget, destination, weakestAlly, mobile, distSq, inside, contact } from '../shared/aim.js'
import { friendlyWard, itemWards } from './items/vision.js'
import { blockSpell, justBlocked } from './items/defense.js'
import { applySummoner } from './summoners.js'
import { burn, castArtisan } from './lanterns.js'
import { onCast } from './equipment.js'
import { primeSpellblade } from './spellblade.js'
import { canRecast, castTide, onTideAttack, primeFlurry, stopDash } from './tide.js'
import { kick } from './kick.js'
import { castStars, gainStar } from './stars.js'
import { castKite, kiteAttack, kiteFlightTime, stopKiteFlight, syncKite } from './kite.js'

export function resolveTarget(sim, hero, skill, targetId, point, pendingWard) {
  if (targetId != null) {
    if (!Number.isInteger(targetId)) return
    if (skill.target === 'ally' && targetId < 0) return friendlyWard(sim, hero, targetId, pendingWard)
    return sim.byId.get(targetId)
  }
  const wards = skill.target === 'ally' ? sim.heroes.filter(h => h.team === hero.team).flatMap(itemWards) : undefined
  if (wards && pendingWard) wards.unshift(pendingWard)
  return spellTarget(sim.units, hero, skill, u => sim.visible(hero.team, u), point, wards)
}

export function cast(sim, hero, index, dx = 0, dy = 0, autoAim = true, targetId) {
  if (!Number.isInteger(index) || index < 0 || index >= heroes[hero.type].skills.length) return false
  if (hero.hp <= 0 || hero.untargetable || hero.cd[index] > 0) return false
  if (hero.backlash || hero.puppetId != null || (hero.owner != null && index >= 4)) return false
  if (hero.type === 9 && !isDoll(hero) && index === 0 && hero._puppet) return false
  if (isDoll(hero) && hero.root && !hero.binding && (index === 2 || index === 3)) return false
  if (hero.type === 7 && index === 2 && hero.stars !== starLimit) return false
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(Math.hypot(dx, dy))) return false

  const skill = skillFor(hero, index)
  if (hero._windup && index < 4) return false
  if (hero.airborne || (hero.stun > 0 && !skill.dispel)) return false
  if (hero.root && (skill.swap || skill.blink || skill.mode === 'dash' || (skill.second && index === 0))) return false
  if (skill.swap && (!hero.kite || !hero.swaps || hero._kiteFlight)) return false
  if (hero.type === 6 && skill.second && !canRecast(sim, hero, index)) return false
  const rank = index < 4 ? hero.ranks[index] : 1
  const cost = manaCost(hero, index)
  if ((!rank && !skill.swap) || (index === 2 && hero.level < 6) || hero.mana < cost) return false
  if (skill.charges && !hero.charges) return false
  const auto = autoAim && dx === 0 && dy === 0
  let target
  if (skill.target) {
    const point = auto ? null : { x: hero.x + dx, y: hero.y + dy }
    target = resolveTarget(sim, hero, skill, targetId, point)
    if (!canTargetSpell(hero, skill, target) || !sim.visible(hero.team, target) || !inside(target, hero, skill.range)) return false
    if (hero.root && skill.target === 'ally' && target !== hero) return false
    dx = target.x - hero.x
    dy = target.y - hero.y
  } else if (hero.type === 6 && skill.second && index === 0) {
    target = sim.byId.get(hero.qTarget)
  } else if (auto && skill.mode !== 'self') {
    const aim = smartAim(sim.units, hero, index, skill, (u) => sim.visible(hero.team, u))
    dx = aim.x
    dy = aim.y
  }
  if (hero._kiteFlight && (index < 4 || skill.blink)) stopKiteFlight(hero)
  if (hero.kite) syncKite(sim, hero)
  if (skill.swap && !hero.kite) return false
  const origin = { x: hero.x, y: hero.y }
  const end = isDoll(hero) && (index === 0 || index === 3)
    ? dollEnd(sim.byId.get(hero.owner), hero, index) : target ?? destination(hero, skill, dx, dy)
  if (skill.spell === 'flash' && distSq(origin, end) < 0.01) return false
  const { radius } = skill
  const enemy = (u) => u.hp > 0 && !u.untargetable && u.team !== hero.team && mobile(u)
  let locked
  if (hero.type === 2 && index === 1) {
    let nearest = Infinity
    for (const u of sim.units) {
      if (!enemy(u)) continue
      const d = contact(u, origin, end, radius)
      if (d < nearest) {
        locked = u
        nearest = d
      }
    }
    // A blind hit can still stun, but its cast event must not disclose the victim's position.
    if (locked && sim.visible(hero.team, locked)) {
      end.x = locked.x
      end.y = locked.y
    }
  }

  if (skill.spell === 'heal') target = weakestAlly(sim.units, hero, radius, false)
  if (!skill.swap && !skill.charges && !skill.second && !skill.window && !hero.binding) hero.cd[index] = cooldown(hero, index)
  hero.mana -= cost
  if (isDoll(hero)) sim.byId.get(hero.owner).mana = hero.mana
  onCast(sim, hero, skill.swap ? 1 : index, cost)
  if (index < 4 && skill.target !== 'shot') primeSpellblade(hero, sim.time)
  hero.recall = 0
  if (skill.mode !== 'self' && (dx || dy)) hero.angle = Math.atan2(dy, dx)
  sim.emit('cast', {
    src: hero.id,
    team: hero.team,
    type: hero.type,
    skill: index,
    second: skill.second,
    duration: skill.swap ? kiteFlightTime(hero) : undefined,
    puppet: isDoll(hero) || undefined,
    owner: hero.owner,
    binding: !!hero.binding || undefined,
    pull: end.pull,
    spell: skill.spell,
    target: target?.id,
    ...origin,
    tx: end.x,
    ty: end.y,
  })
  if (skill.mode === 'dash' || skill.blink) {
    stopDash(hero)
    hero.x = end.x
    hero.y = end.y
  }
  if (skill.spell) {
    applySummoner(sim, hero, skill.spell, target)
    if (hero.kite && skill.blink) syncKite(sim, hero)
    return true
  }
  if (hero.type === 6) primeFlurry(hero)

  // A point is fixed on confirmation, a unit stays locked by reference.
  // Release reads the caster's live position after this frame's inputs.
  if (skill.windup) {
    if (skill.rootTarget) {
      if (blockSpell(sim, hero, target)) return true
      stopDash(target)
      target.root = skill.windup
      target._rootUntil = sim.time + skill.windup
    }
    hero._windup = { skill: index, until: sim.time + skill.windup, release }
  } else release()
  return true

  function release() {
    if (hero.type === 9) return castSilk(sim, hero, index, origin, end, rank, skill.second)
    if (hero.type === 8) return castKite(sim, hero, index, origin, end, rank, skill.second)
    if (hero.type === 7) return castStars(sim, hero, index, origin, end, rank)
    if (hero.type === 5) return castArtisan(sim, hero, index, end, rank, cost)
    if (hero.type === 6) {
      if (index === 2) return kick(sim, hero, target, rank)
      return castTide(sim, hero, index, origin, end, rank, skill.second)
    }
    applyAbility(sim, hero, index, origin, end, locked, rank)
  }
}

function applyAbility(sim, hero, index, origin, end, locked, rank) {
  const { _life, maskDamage } = hero
  const { radius } = heroes[hero.type].skills[index]
  const enemy = (u) => u.hp > 0 && !u.untargetable && u.team !== hero.team && mobile(u)
  // Delayed hits use the caster's stats at release.
  const values = basicValues[hero.type][skillKeys[index]]
  const damage = values.damage && effectValue(hero, values.damage, rank)
  const shield = values.shield && effectValue(hero, values.shield, rank)
  const heal = values.heal && effectValue(hero, values.heal, rank)
  const type = hero.type === 0 || hero.type === 1 ? 'physical' : 'magic'
  const hit = (u, amount) => sim.damage(hero, u, amount, false, 0, {
    kind: 'spell', type, slot: index, maskDamage, area: !(hero.type === 2 && index === 1),
  })
  const later = (delay, apply) =>
    sim.after(delay, () => {
      if (hero._life === _life) apply()
    })
  const area = (center, apply) => {
    for (const u of sim.units) {
      if (u.hp > 0 && mobile(u) && inside(u, center, radius)) apply(u)
    }
  }
  const strike =
    (amount, { slow, duration, stun } = {}) =>
    (u) => {
      if (!enemy(u)) return false
      hit(u, amount)
      if (justBlocked(sim, hero, u)) return false
      if (u.hp > 0 && slow) sim.slow(u, slow, duration, hero)
      if (u.hp > 0 && stun) sim.stun(u, stun, hero)
      return true
    }
  const pierce = (apply) => {
    for (const u of sim.units) {
      if (enemy(u) && contact(u, origin, end, radius) < Infinity) apply(u)
    }
  }

  switch (hero.type) {
    case 0: // 霁锋
      hero._empowered = _life
      if (index === 0) pierce(strike(damage))
      if (index === 1) {
        sim.shield(hero, shield, 2, hero)
        area(origin, strike(damage))
      }
      if (index === 2)
        later(0.3, () =>
          pierce((u) => {
            const execute = 0.2 * (u.maxHp - u.hp)
            hit(u, damage + (u.kind === 'monster' ? Math.min(execute, 300) : execute))
          }),
        )
      if (index === 3) {
        const blade = strike(damage)
        later(0.15, () => pierce(blade))
        later(0.65, () => pierce(blade))
      }
      break
    case 1: // 绯羽
      if (index === 0) later(0.15, () => pierce(strike(damage, { slow: 0.35, duration: 1.5 })))
      if (index === 1) area(origin, strike(damage, { slow: 0.5, duration: 1.3 }))
      if (index === 2) {
        const rain = strike(damage, { slow: 0.3, duration: 0.7 })
        for (const t of [0.35, 0.85, 1.35, 1.85]) later(t, () => area(end, rain))
      }
      if (index === 3) later(0.7, () => area(end, strike(damage, { slow: 0.55, duration: 2 })))
      break
    case 2: // 望舒
      if (index === 0) later(0.35, () => area(end, strike(damage, { slow: 0.45, duration: 2 })))
      if (index === 1 && locked) later(0.18, () => strike(damage, { stun: 1.3 })(locked))
      if (index === 2) {
        // A ward catches the initial slow and the same moon's delayed impact.
        // Heroes who only enter later can still block at impact.
        const protectedTargets = new Set()
        const moon = strike(damage, { stun: 1 })
        later(0.1, () =>
          area(end, (u) => {
            if (!enemy(u)) return
            if (u.kind === 'hero' && blockSpell(sim, hero, u)) protectedTargets.add(u)
            else sim.slow(u, 0.6, 1.2, hero)
          }),
        )
        later(1.05, () => area(end, (u) => {
          if (!protectedTargets.has(u)) moon(u)
        }))
      }
      if (index === 3) {
        sim.shield(hero, shield, 2.5, hero)
        later(0.2, () => area(origin, strike(damage, { slow: 0.4, duration: 1.5 })))
      }
      break
    case 3: // 玄岳
      if (index === 0) pierce(strike(damage, { stun: 0.8 }))
      if (index === 1)
        area(origin, (u) => {
          if (u.team === hero.team && u.kind === 'hero') sim.shield(u, shield, 3, hero)
        })
      if (index === 2) later(0.2, () => area(end, strike(damage, { stun: 1.5 })))
      if (index === 3) {
        let hits = 0
        const roar = strike(damage, { slow: 0.4, duration: 1.8 })
        area(origin, (u) => {
          if (roar(u) && u.kind === 'hero') hits++
        })
        if (hits) sim.heal(hero, hero, heal * hits)
      }
      break
    case 4: {
      // 青萝
      const bloom = (healing, hit) =>
        area(end, (u) => {
          if (u.team === hero.team && u.kind === 'hero') sim.heal(hero, u, healing)
          else hit(u)
        })
      if (index === 0) later(0.2, () => pierce(strike(damage, { stun: 1 })))
      if (index === 1) bloom(heal, strike(damage))
      if (index === 2) {
        const pulse = () => bloom(heal, strike(damage, { slow: 0.25, duration: 1 }))
        pulse()
        for (const t of [1, 2, 3]) later(t, pulse)
      }
      if (index === 3)
        area(end, (u) => {
          if (u.team !== hero.team || u.kind !== 'hero') return
          sim.shield(u, shield, 2.5, hero)
          sim.haste(u, 0.25, 2.5)
        })
      break
    }
  }
}

export function passive(sim, hero, target, dealt = 0, ranks = hero.ranks) {
  if (hero.hp <= 0 || hero.team === target.team) return
  if (hero.type === 9 || hero.owner != null) gatherShard(sim, hero, target)
  // A projectile launched by an earlier disguise still earns shards, but
  // cannot trigger the passive of the hero chosen after release.
  if (hero.type === 9 || hero.ranks !== ranks) return
  if (hero.type === 5) return burn(sim, hero, target)
  if (hero.type === 6) return onTideAttack(sim, hero, target, dealt)
  if (hero.type === 8) return kiteAttack(sim, hero, target)
  if (!mobile(target)) return
  if (hero.type === 7) return gainStar(hero)
  const values = basicValues[hero.type].p
  if (hero.type === 0) {
    if (hero._empowered !== hero._life) return
    hero._empowered = null
    if (target.hp > 0) sim.damage(hero, target, effectValue(hero, values.damage), false, 0, { kind: 'spell', type: 'physical' })
    sim.heal(hero, hero, effectValue(hero, values.heal))
    return
  }
  if (hero.type === 2) {
    if (target.hp > 0) sim.slow(target, 0.18, 1, hero)
    return
  }
  if (hero._hitLife !== hero._life) {
    hero._hitLife = hero._life
    hero._hits = 0
  }
  hero._hits = (hero._hits + 1) % 3
  if (hero._hits) return
  if (hero.type === 1) {
    const amount = effectValue(hero, values.damage)
    for (const u of sim.units) {
      if (u.hp > 0 && u.team !== hero.team && mobile(u) && inside(u, target, 2.4)) {
        sim.damage(hero, u, amount, false, 0, { kind: 'spell', type: 'physical' })
      }
    }
  }
  if (hero.type === 3) sim.shield(hero, effectValue(hero, values.shield), 2, hero)
  if (hero.type === 4) sim.heal(hero, weakestAlly(sim.units, hero, 8), effectValue(hero, values.heal))
}
