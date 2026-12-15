import { heroes, cooldown, manaCost, skillFor, starLimit } from '../shared/data.js'
import { canTargetSpell, smartAim, spellTarget, destination, weakestAlly, mobile, distSq, inside, contact, allyWard } from '../shared/aim.js'
import { applySummoner } from './summoners.js'
import { burn, castArtisan } from './lanterns.js'
import { primeSpellblade } from './spellblade.js'
import { canRecast, castTide, onTideAttack, primeFlurry, stopDash } from './tide.js'
import { kick } from './kick.js'
import { castStars, gainStar } from './stars.js'

export function resolveTarget(sim, hero, skill, targetId, point, pendingWard) {
  if (targetId != null) {
    if (!Number.isInteger(targetId)) return
    if (skill.target === 'ally' && targetId < 0) {
      const owner = sim.byId.get(-1 - targetId)
      return allyWard(owner, owner === hero ? pendingWard ?? hero.ward : owner?.ward)
    }
    return sim.byId.get(targetId)
  }
  const wards = skill.target === 'ally' ? sim.heroes.filter(h => h.team === hero.team)
    .map(h => h === hero && pendingWard ? pendingWard : h.ward).filter(Boolean) : undefined
  return spellTarget(sim.units, hero, skill, u => sim.visible(hero.team, u), point, wards)
}

export function cast(sim, hero, index, dx = 0, dy = 0, autoAim = true, targetId) {
  if (!Number.isInteger(index) || index < 0 || index >= heroes[hero.type].skills.length) return false
  if (hero.hp <= 0 || hero.untargetable || hero.cd[index] > 0) return false
  if (hero.type === 7 && index === 2 && hero.stars !== starLimit) return false
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(Math.hypot(dx, dy))) return false

  const skill = skillFor(hero, index)
  if (hero._windup && index < 4) return false
  if (hero.airborne || (hero.stun > 0 && !skill.dispel)) return false
  if (hero.root && (skill.blink || skill.mode === 'dash' || (skill.second && index === 0))) return false
  if (hero.type === 6 && skill.second && !canRecast(sim, hero, index)) return false
  const rank = index < 4 ? hero.ranks[index] : 1
  const cost = manaCost(hero, index)
  if (!rank || (index === 2 && hero.level < 6) || hero.mana < cost) return false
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
  const origin = { x: hero.x, y: hero.y }
  const end = target ?? destination(hero, skill, dx, dy)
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
  if (!skill.charges && !skill.second && !skill.window) hero.cd[index] = cooldown(hero, index)
  hero.mana -= cost
  if (index < 4 && skill.target !== 'shot') primeSpellblade(hero, sim.time)
  hero.recall = 0
  if (skill.mode !== 'self' && (dx || dy)) hero.angle = Math.atan2(dy, dx)
  sim.emit('cast', {
    src: hero.id,
    team: hero.team,
    type: hero.type,
    skill: index,
    second: skill.second,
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
    return true
  }
  if (hero.type === 6) primeFlurry(hero)

  // A point is fixed on confirmation, a unit stays locked by reference.
  // Release reads the caster's live position after this frame's inputs.
  if (skill.windup) {
    if (skill.rootTarget) {
      stopDash(target)
      target.root = skill.windup
      target._rootUntil = sim.time + skill.windup
    }
    hero._windup = { skill: index, until: sim.time + skill.windup, release }
  } else release()
  return true

  function release() {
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
  const { atk, maxHp, _life } = hero
  const { radius } = heroes[hero.type].skills[index]
  const enemy = (u) => u.hp > 0 && !u.untargetable && u.team !== hero.team && mobile(u)
  const bonusAtk = atk - heroes[hero.type].atk
  const scale = (base, perRank, ratio) => base + perRank * (rank - 1) + ratio * bonusAtk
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
      if (!enemy(u)) return
      sim.damage(hero, u, amount)
      if (u.hp > 0 && slow) sim.slow(u, slow, duration)
      if (u.hp > 0 && stun) sim.stun(u, stun)
    }
  const pierce = (apply) => {
    for (const u of sim.units) {
      if (enemy(u) && contact(u, origin, end, radius) < Infinity) apply(u)
    }
  }

  switch (hero.type) {
    case 0: // 霁锋
      hero._empowered = _life
      if (index === 0) pierce(strike(scale(80, 35, 1.1)))
      if (index === 1) {
        sim.shield(hero, scale(65, 25, 0.6), 2)
        area(origin, strike(scale(60, 30, 0.75)))
      }
      if (index === 2)
        later(0.3, () =>
          pierce((u) => {
            sim.damage(hero, u, scale(150, 100, 1.4) + 0.2 * (u.maxHp - u.hp))
          }),
        )
      if (index === 3) {
        const blade = strike(scale(45, 20, 0.55))
        later(0.15, () => pierce(blade))
        later(0.65, () => pierce(blade))
      }
      break
    case 1: // 绯羽
      if (index === 0) later(0.15, () => pierce(strike(scale(90, 35, 1.1), { slow: 0.35, duration: 1.5 })))
      if (index === 1) area(origin, strike(scale(50, 25, 0.6), { slow: 0.5, duration: 1.3 }))
      if (index === 2) {
        const rain = strike(scale(65, 35, 0.5), { slow: 0.3, duration: 0.7 })
        for (const t of [0.35, 0.85, 1.35, 1.85]) later(t, () => area(end, rain))
      }
      if (index === 3) later(0.7, () => area(end, strike(scale(75, 35, 0.8), { slow: 0.55, duration: 2 })))
      break
    case 2: // 望舒
      if (index === 0) later(0.35, () => area(end, strike(scale(85, 45, 1.3), { slow: 0.45, duration: 2 })))
      if (index === 1 && locked) later(0.18, () => strike(scale(70, 40, 1), { stun: 1.3 })(locked))
      if (index === 2) {
        later(0.1, () =>
          area(end, (u) => {
            if (enemy(u)) sim.slow(u, 0.6, 1.2)
          }),
        )
        later(1.05, () => area(end, strike(scale(220, 130, 2), { stun: 1 })))
      }
      if (index === 3) {
        sim.shield(hero, scale(65, 30, 0.7), 2.5)
        later(0.2, () => area(origin, strike(scale(40, 20, 0.5), { slow: 0.4, duration: 1.5 })))
      }
      break
    case 3: // 玄岳
      if (index === 0) pierce(strike(scale(75, 35, 0.9), { stun: 0.8 }))
      if (index === 1)
        area(origin, (u) => {
          if (u.team === hero.team && u.kind === 'hero') sim.shield(u, (0.055 + 0.01 * (rank - 1)) * maxHp, 3)
        })
      if (index === 2) later(0.2, () => area(end, strike(scale(125, 100, 1) + 0.03 * maxHp, { stun: 1.5 })))
      if (index === 3) {
        let hits = 0
        const roar = strike(scale(55, 30, 0.7), { slow: 0.4, duration: 1.8 })
        area(origin, (u) => {
          if (enemy(u) && u.kind === 'hero') hits++
          roar(u)
        })
        if (hits) sim.heal(hero, hero, (0.014 + 0.003 * (rank - 1)) * maxHp * hits)
      }
      break
    case 4: {
      // 青萝
      const bloom = (healing, hit) =>
        area(end, (u) => {
          if (u.team === hero.team && u.kind === 'hero') sim.heal(hero, u, healing)
          else hit(u)
        })
      if (index === 0) later(0.2, () => pierce(strike(scale(70, 30, 0.9), { stun: 1 })))
      if (index === 1) bloom(scale(65, 30, 0.8), strike(scale(55, 30, 0.7)))
      if (index === 2) {
        const pulse = () => bloom(scale(50, 25, 0.3), strike(scale(35, 20, 0.25), { slow: 0.25, duration: 1 }))
        pulse()
        for (const t of [1, 2, 3]) later(t, pulse)
      }
      if (index === 3)
        area(end, (u) => {
          if (u.team !== hero.team || u.kind !== 'hero') return
          sim.shield(u, scale(60, 25, 0.6), 2.5)
          sim.haste(u, 0.25, 2.5)
        })
      break
    }
  }
}

export function passive(sim, hero, target, dealt = 0) {
  if (hero.hp <= 0 || hero.team === target.team) return
  if (hero.type === 5) return burn(sim, hero, target)
  if (hero.type === 6) return onTideAttack(sim, hero, target, dealt)
  if (!mobile(target)) return
  if (hero.type === 7) return gainStar(hero)
  if (hero.type === 0) {
    if (hero._empowered !== hero._life) return
    hero._empowered = null
    if (target.hp > 0) sim.damage(hero, target, 0.4 * hero.atk)
    sim.heal(hero, hero, 8 + 0.3 * hero.atk)
    return
  }
  if (hero.type === 2) {
    if (target.hp > 0) sim.slow(target, 0.18, 1)
    return
  }
  if (hero._hitLife !== hero._life) {
    hero._hitLife = hero._life
    hero._hits = 0
  }
  hero._hits = (hero._hits + 1) % 3
  if (hero._hits) return
  if (hero.type === 1) {
    for (const u of sim.units) {
      if (u.hp > 0 && u.team !== hero.team && mobile(u) && inside(u, target, 2.4)) {
        sim.damage(hero, u, 0.45 * hero.atk)
      }
    }
  }
  if (hero.type === 3) sim.shield(hero, 0.03 * hero.maxHp, 2)
  if (hero.type === 4) sim.heal(hero, weakestAlly(sim.units, hero, 8), 10 + 0.35 * hero.atk)
}
