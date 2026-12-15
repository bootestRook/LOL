import { distSq, mobile, structure } from '../../shared/aim.js'
import { heroes } from '../../shared/data.js'
import { leech } from './defense.js'

const near = (a, b, range) => distSq(a, b) <= (range / 125) ** 2
const bonusHp = h => Math.max(0, h.maxHp - h.baseHp)
const ranged = h => !!heroes[h.type].projectileSpeed
const enemyAura = (sim, h, id) => sim.heroes.some(u =>
  u.hp && u.team !== h.team && u.items.includes(id) && near(h, u, 700))

// Called before conditional HP bonuses. Only the printed HP on items gets amplified.
export function stats(h, s) {
  if (h.items.includes(3083)) s.hp *= 1.12
  s.hp += h.gear.heartHp || 0
  if (h.items.includes(3084)) s.sizePct += Math.min(0.3, (h.maxHp || h.baseHp) * 0.00003)
  if (h.gear.frozen) s.attackSlow = Math.max(s.attackSlow, 0.2)
}

export function incoming(sim, src, h, amount, ctx) {
  return ctx.type === 'magic' && enemyAura(sim, h, 8020) ? amount * 1.12 : amount
}

function empowerMinions(sim, team) {
  const holders = sim.heroes.filter(u => u.team === team && u.hp && u.items.includes(3181))
  for (const u of sim.units) {
    if (u.team !== team || u.kind !== 'minion' || (u.type !== 'cannon' && u.type !== 'super')) continue
    u.bonusResists = 0
    if (u.untargetable) continue
    for (const owner of holders) {
      if (!near(owner, u, 1050)) continue
      const armor = (70 + 6 * Math.max(0, owner.level - 8)) * (ranged(owner) ? 0.5 : 1)
      u.bonusResists = Math.max(u.bonusResists, armor)
    }
  }
}

function chargeHeart(sim, h, dt) {
  const heart = h.gear.heart ??= {}
  const active = h.hp && h.items.includes(3084)
  for (const t of sim.heroes) {
    if (t.team === h.team) continue
    const mark = heart[t.id] ??= { charge: 0, ready: 0 }
    if (!t.hp || !active || sim.time >= mark.expires) mark.charge = 0
    if (!t.hp || !active || sim.time < mark.ready || !near(h, t, 700)) continue
    mark.expires = sim.time + 3
    mark.charge = Math.min(3, mark.charge + dt)
  }
}

function drain(sim, h) {
  const g = h.gear
  if (!h.hp || !h.items.includes(2502) || sim.time - h.fightLast > 5) {
    g.drainAt = null
    return
  }
  if (g.drainAt == null || g.drainAt < h.fightStart) g.drainAt = h.fightStart + 4
  if (sim.time < g.drainAt) return
  g.drainAt += 4
  let total = 0
  for (const t of sim.heroes) {
    if (t.hp && t.team !== h.team && near(h, t, 650))
      total += sim.itemDamage(h, t, bonusHp(h) * 0.03, 'magic')
  }
  if (total) sim.heal(h, h, total * 2.5)
}

const flames = {
  6660: { base: 15, ratio: 0, minion: 1.5, monster: 2 },
  3068: { base: 20, ratio: 0.015, minion: 1.5, monster: 1.8 },
  6664: { base: 15, ratio: 0.01, minion: 1.25, monster: 1.25 },
}

function ignite(sim, h) {
  const g = h.gear
  if (g.burning || !h.items.some(id => flames[id])) return
  if (!g.burnAt || sim.time > g.burnUntil) g.burnAt = sim.time + 1
  g.burnUntil = sim.time + 3
}

function burn(sim, h) {
  const g = h.gear
  const fire = flames[h.items.find(id => flames[id])]
  if (!fire || !h.hp || sim.time > g.burnUntil) {
    g.burnAt = null
    return
  }
  if (sim.time < g.burnAt) return
  g.burnAt++
  const damage = fire.base + bonusHp(h) * fire.ratio
  const radius = 325 + 125 * h.r * Math.max(0, h.gearStats.sizePct)
  // Damage from the aura itself cannot extend its three-second window.
  g.burning = true
  for (const t of sim.units) {
    if (!t.hp || t.team === h.team || !mobile(t) || !near(h, t, radius)) continue
    let amount = damage * (fire[t.kind] || 1)
    if (t.kind === 'minion') {
      const tickDamage = Math.round(amount * 100 / (100 + (t.bonusResists || 0)))
      if (t.hp <= 2 * tickDamage) amount = 2 * tickDamage * (1 + (t.bonusResists || 0) / 100)
    }
    sim.itemDamage(h, t, amount, 'magic')
  }
  g.burning = false
}

export function tick(sim, h, dt) {
  const g = h.gear
  g.frozen = h.hp && enemyAura(sim, h, 3110)
  const siege = h.hp && h.items.includes(3181)
  if (siege || g.siege) empowerMinions(sim, h.team)
  g.siege = siege
  if (!siege) g.siegeStacks = 0
  if (g.heart || h.items.includes(3084)) chargeHeart(sim, h, dt)
  if (g.burnAt) burn(sim, h)
  if (g.drainAt || h.items.includes(2502)) drain(sim, h)
  if (h.hp && h.hp < h.maxHp && h.items.includes(3083) && bonusHp(h) >= 2000 && !(g.regrowAt > sim.time)) {
    g.regrowAt = sim.time + 0.5
    sim.heal(h, h, 0.015 * h.maxHp)
  }
}

export function hurt(sim, src, h) {
  if (src === h) return
  h.gear.regrowAt = Math.max(h.gear.regrowAt || 0, sim.time + (src.kind === 'hero' ? 8 : 3))
  ignite(sim, h)
}

export function hit(sim, h, t, dealt, ctx) {
  ignite(sim, h)
  if (ctx.kind !== 'attack' || !h.hp) return
  const g = h.gear
  const mark = t.kind === 'hero' && g.heart?.[t.id]
  let bonus = 0
  if (mark && h.items.includes(3084) && mark.charge >= 3 - 1e-7) {
    mark.charge = 0
    mark.ready = sim.time + 30
    bonus = 70 + 0.06 * h.maxHp
    g.heartHp = (g.heartHp || 0) + 0.1 * bonus
    sim.refresh(h)
  }
  if (h.items.includes(3181)) {
    const building = structure(t)
    const eligible = building || t.kind === 'hero' || t.type === 'dragon' || t.type === 'titan'
    const stacks = g.siegeUntil > sim.time ? g.siegeStacks : 0
    if (stacks >= 4 && eligible) {
      g.siegeStacks = 0
      const damage = building ? 3 * h.baseAtk + 0.1 * h.maxHp : 1.2 * h.baseAtk + 0.05 * h.maxHp
      bonus += damage * (ranged(h) ? 0.7 : 1)
    } else {
      g.siegeStacks = Math.min(4, stacks + 1)
      g.siegeUntil = sim.time + 10
    }
  }
  if (bonus && t.hp) {
    const value = sim.itemDamage(h, t, bonus)
    if (h.lifesteal && mobile(t)) leech(sim, h, value * h.lifesteal)
  }
}

export function kill(sim, h, t) {
  if (!h.items.includes(6664) || !mobile(t)) return
  const hero = t.kind === 'hero'
  if (hero && !(t._hitBy.get(h.id) >= sim.time - 3)) return
  const damage = (15 + bonusHp(h) * 0.01) * (hero ? 4 : 2)
  for (const u of sim.units) {
    if (u !== t && u.hp && u.team !== h.team && mobile(u) && near(t, u, hero ? 500 : 350))
      sim.itemDamage(h, u, damage, 'magic')
  }
}
