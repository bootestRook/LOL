import { heroes, cooldown, manaCost, skillFor } from '../shared/data.js'
import { canTargetSpell, smartAim, spellTarget, destination, weakestAlly, mobile, distSq, inside } from '../shared/aim.js'
import { applySummoner } from './summoners.js'
import { burn, castArtisan } from './lanterns.js'
import { primeSpellblade } from './spellblade.js'

// Distance along a swept disc at first contact, used both for piercing and single hits.
function contact(u, start, end, radius) {
  const dx = end.x - start.x,
    dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  if (!length) return inside(u, start, radius) ? 0 : Infinity
  const along = ((u.x - start.x) * dx + (u.y - start.y) * dy) / length
  const gapSq = (radius + u.r) ** 2 - (distSq(start, u) - along ** 2)
  if (gapSq < 0) return Infinity
  const span = Math.sqrt(gapSq)
  return along + span < 0 || along - span > length ? Infinity : Math.max(0, along - span)
}

export function cast(sim, hero, index, dx = 0, dy = 0, autoAim = true, targetId) {
  if (!Number.isInteger(index) || index < 0 || index >= heroes[hero.type].skills.length) return false
  if (hero.hp <= 0 || hero.cd[index] > 0) return false
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(Math.hypot(dx, dy))) return false

  const skill = skillFor(hero, index)
  if (hero.stun > 0 && !skill.dispel) return false
  const rank = index < 4 ? hero.ranks[index] : 1
  const cost = manaCost(hero, index)
  if (!rank || (index === 2 && hero.level < 6) || hero.mana < cost) return false
  if (skill.charges && !hero.charges) return false
  const auto = autoAim && dx === 0 && dy === 0
  let target
  if (skill.target) {
    if (targetId != null) {
      target = sim.byId.get(targetId)
      if (!canTargetSpell(hero, skill, target) || !sim.visible(hero.team, target)) return false
    } else {
      const point = auto ? null : { x: hero.x + dx, y: hero.y + dy }
      target = spellTarget(sim.units, hero, skill, (u) => sim.visible(hero.team, u), point)
    }
    if (!target || !inside(target, hero, skill.range)) return false
    dx = target.x - hero.x
    dy = target.y - hero.y
  } else if (auto && skill.mode !== 'self') {
    const aim = smartAim(sim.units, hero, index, skill, (u) => sim.visible(hero.team, u))
    dx = aim.x
    dy = aim.y
  }
  const origin = { x: hero.x, y: hero.y }
  const end = target ?? destination(hero, skill, dx, dy)
  if (skill.spell === 'flash' && distSq(origin, end) < 0.01) return false
  const { radius } = skill
  const { atk, maxHp, _life } = hero
  const enemy = (u) => u.hp > 0 && u.team !== hero.team && mobile(u)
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
  if (!skill.charges) hero.cd[index] = cooldown(hero, index)
  hero.mana -= cost
  if (index < 4 && skill.target !== 'shot') primeSpellblade(hero, sim.time)
  hero.recall = 0
  if (skill.mode !== 'self' && (dx || dy)) hero.angle = Math.atan2(dy, dx)
  sim.emit('cast', {
    src: hero.id,
    team: hero.team,
    type: hero.type,
    skill: index,
    spell: skill.spell,
    target: target?.id,
    ...origin,
    tx: end.x,
    ty: end.y,
  })
  if (skill.mode === 'dash' || skill.blink) {
    hero.x = end.x
    hero.y = end.y
  }
  if (skill.spell) {
    applySummoner(sim, hero, skill.spell, target)
    return true
  }
  if (hero.type === 5) {
    castArtisan(sim, hero, index, end, rank, cost)
    return true
  }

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
  return true
}

export function passive(sim, hero, target) {
  if (hero.hp <= 0 || hero.team === target.team) return
  if (hero.type === 5) return burn(sim, hero, target)
  if (!mobile(target)) return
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
