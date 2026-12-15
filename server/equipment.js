import { heroes, items, isDoll, movementSpeed } from '../shared/data.js'
import { mobile } from '../shared/aim.js'
import { baseStats, intervalFor } from '../shared/hero-stats.js'
import { resistMultiplier } from './resistance.js'
import { starPower } from './stars.js'
import { spellblade, landSpellblade } from './spellblade.js'
import * as actives from './items/actives.js'
import * as consumables from './items/consumables.js'
import * as defense from './items/defense.js'
import * as lethality from './items/lethality.js'
import * as magic from './items/magic.js'
import * as marks from './items/marks.js'
import * as progression from './items/progression.js'
import * as quests from './items/quests.js'
import * as support from './items/support.js'
import * as tank from './items/tank.js'

// Start from printed stats every time. Conditional bonuses are never compounded
// against a previous frame's derived panel.
const empty = {
  hp: 0, mana: 0, atk: 0, ap: 0, armor: 0, mr: 0, move: 0, movePct: 0,
  abilityHaste: 0, basicHaste: 0, ultHaste: 0, summonerHaste: 0,
  magicPen: 0, lethality: 0, range: 0, attackSpeed: 0, hpRegen: 0, manaRegen: 0,
  crit: 0, critDamage: 0, lifeSteal: 0, omnivamp: 0, healPower: 0, tenacity: 0,
  slowResist: 0, armorPen: 0, magicPenPct: 0, atkPct: 0, apPct: 0, attackSlow: 0,
  regenFlat: 0, manaFlat: 0, sizePct: 0, goldPer10: 0,
}
const modules = [tank, progression, support, consumables, marks, defense, magic, actives, lethality, quests]
const hooks = name => modules.map(m => m[name]).filter(Boolean)
const stats = hooks('stats'), ticks = hooks('tick'), hits = hooks('hit'), hurts = hooks('hurt')
const casts = hooks('cast'), kills = hooks('kill'), deaths = hooks('death')

function equipmentStats(h, def) {
  const s = { ...empty }
  for (const id of h.items) {
    const values = items[id].stats
    for (const key in values) s[key] += values[key]
  }
  for (const update of stats) update(h, s)
  if (h.items.includes(3089)) s.apPct += 0.3
  if (h.items.includes(3008) || h.items.includes(3168)) s.omnivamp += (h.gear.hunts || 0) * 0.006
  if (h.items.includes(3158)) s.summonerHaste += 10
  if (h.items.includes(3171)) s.summonerHaste += 20
  if (h.gear.quickUntil > h.now && h.items.includes(3171)) s.movePct += def.projectileSpeed ? 0.08 : 0.1
  if (h.gear.trinityUntil > h.now && h.items.includes(3078)) s.move += 20
  if (h.items.includes(3170)) {
    const adaptive = 0.05 * (def.speed * 125 + s.move) * (1 + s.movePct)
    if (s.ap > s.atk || (!s.atk && def.role === '法师')) s.ap += adaptive
    else s.atk += adaptive * 0.6
  }
  if (h.spellblade === 3100 && h._bladeUntil > h.now) s.attackSpeed += 0.5
  return s
}

export function recalculate(h) {
  const def = heroes[h.type]
  const base = baseStats(h.type, h.level)
  h.baseAtk = base.atk
  h.baseHp = base.hp
  const blade = spellblade(h)
  if (blade !== h.spellblade) h._bladeUntil = 0
  h.spellblade = blade
  const s = h.gearStats = equipmentStats(h, def)
  const newMax = Math.round((base.hp + s.hp) * (h.buffs.titan ? 1.12 : 1) * (isDoll(h) ? 0.55 : 1))
  if (h.hp > 0) h.hp = Math.max(1, Math.min(newMax, h.hp + Math.max(0, newMax - h.maxHp)))
  h.maxHp = newMax
  const maxMana = base.mana + (def.energy ? 0 : s.mana)
  h.mana = Math.min(maxMana, h.mana + Math.max(0, maxMana - h.maxMana))
  h.maxMana = maxMana
  h.hpRegen = base.hpRegen * (1 + s.hpRegen) + s.regenFlat
  h.manaRegen = def.energy ? base.manaRegen :
    base.manaRegen * (1 + s.manaRegen) + s.manaFlat + (h.buffs.blue ? 6 : 0)
  h.crit = Math.min(1, s.crit)
  const dragon = h.buffs.dragon ? 1.1 : 1
  h.ap = s.ap * (1 + s.apPct) * dragon
  h.atk = (base.atk + s.atk) * (1 + s.atkPct) * dragon * (h.buffs.red ? 1.1 : 1) + starPower(h)
  h.speed = (def.speed + movementSpeed(s.move)) * (1 + h._haste + s.movePct)
  h.range = isDoll(h) ? 1.8 : (h.type === 7 && h.empower ? def.skills[1].radius : def.range) + s.range / 125
  h._attackSpeed = s.attackSpeed + base.attackSpeed
  h.interval = intervalFor(h.type, h._attackSpeed + (h.flurry ? 0.4 : 0), s.attackSlow)
  const blueHaste = h.level < 6 ? 10 : h.level < 11 ? 15 : 20
  h.abilityHaste = s.abilityHaste + (h.buffs.blue ? blueHaste : 0)
  h.ultHaste = s.ultHaste
  h.basicHaste = s.basicHaste
  h.summonerHaste = s.summonerHaste
  h.cdr = h.abilityHaste / (100 + h.abilityHaste)
  h.armor = base.armor + s.armor
  h.mr = base.mr + s.mr
  h.lifesteal = s.lifeSteal
}

function tickCooldowns(h, dt) {
  for (const id in h.gearCd) {
    if (h.gearCd[id] <= dt + 1e-7) delete h.gearCd[id]
    else h.gearCd[id] -= dt
  }
}

// Combat effects belong to the acting unit. Lane quests, shop progression
// and consumables belong to the seat. Only a mask has separate gear timers.
export function tickPuppetEquipment(sim, p, dt) {
  if (!isDoll(p)) tickCooldowns(p, dt)
  tank.tick(sim, p, dt)
  support.tick(sim, p)
  marks.tick(sim, p, dt)
  defense.tick(sim, p)
  magic.tick(sim, p)
  lethality.tick(sim, p)
  recalculate(p)
}

export function tickEquipment(sim, h, dt, fountain) {
  tickCooldowns(h, dt)
  const active = h.items.length || h.jungleDone || h.gear.elixir || h.gear.trailUntil || h.gear.censerUntil ||
    h.gear.rapidsUntil || h.gear.meleeAuraUntil || h.gear.rangedAuraUntil || h.gear.sleighUntil || h.gear.frozen
  for (const tick of ticks) tick(sim, h, dt, fountain)
  if (active || h.gear.frozen) recalculate(h)
  // Accumulate sub-HP recovery at 20 Hz, including during trades. Rounding
  // each tick would either erase regeneration or give every hero 20 HP/s.
  if (!h.hp || fountain || h.dummy || h.hp >= h.maxHp || h.gear.reviveUntil) {
    h.gear.regen = 0
    return
  }
  h.gear.regen = (h.gear.regen || 0) + h.hpRegen * dt * received(h) * (wounded(h) ? 0.6 : 1)
  const value = Math.floor(h.gear.regen + 1e-9)
  h.gear.regen -= value
  h.hp = Math.min(h.maxHp, h.hp + value)
}

export function useItem(sim, h, slot, point) {
  if (!items[h.items[slot]]?.active) return
  if (consumables.useConsumable(sim, h, slot, point) || actives.useActive(sim, h, slot, point)) {
    h._undo.length = 0
    recalculate(h)
  }
}

export function onCast(sim, h, slot, mana) {
  h._undo.length = 0
  if (slot >= 4 && h.items.includes(3171)) h.gear.quickUntil = sim.time + 4
  for (const cast of casts) cast(sim, h, slot, mana)
}

export function onControl(sim, h, t, immobilized) {
  if (h?.kind !== 'hero' || t.kind !== 'hero' || h.team === t.team) return
  if (immobilized) defense.immobilize(sim, h, t)
  support.control(sim, h, t, immobilized)
  progression.control(sim, h, t, immobilized)
}

export function onAid(sim, h, t, amount, kind) {
  if (h === t || h.kind !== 'hero' || t.kind !== 'hero' || h.team !== t.team) return
  if (h.items.includes(3171)) h.gear.quickUntil = sim.time + 4
  support.aid(sim, h, t, amount, kind)
  progression.aid(sim, h, t)
}

export const wounded = h => h.buffs?.ignite || h.buffs?.grievous
export function received(h) {
  let bonus = h.items?.includes(3065) ? 1.25 : 1
  if (h.items?.includes(3168) && h.hp < h.maxHp / 2) bonus *= 1.12
  return bonus
}

export function onKill(sim, h, t, assist = false) {
  if (h.kind !== 'hero') return
  if (t.kind === 'hero' && (h.items.includes(3008) || h.items.includes(3168)))
    h.gear.hunts = Math.min(10, (h.gear.hunts || 0) + 1)
  for (const kill of kills) kill(sim, h, t, assist)
}

export function onDeath(sim, h) {
  h._undo.length = 0
  for (const death of deaths) death(sim, h)
}

export function onDamage(sim, h, t, value, ctx) {
  if (ctx.kind === 'bleed' || ctx.kind === 'pet') return
  if (t.kind === 'hero') for (const hurt of hurts) hurt(sim, h, t, value, ctx)
  if (h.kind !== 'hero' || ctx.kind === 'transfer') return
  if (ctx.kind === 'spell' && h.items.includes(3171)) h.gear.quickUntil = sim.time + 4
  if (ctx.kind === 'attack' && h.items.includes(3078)) h.gear.trinityUntil = sim.time + 2
  if (ctx.spellblade) landSpellblade(sim, h, t, ctx)
  for (const hit of hits) hit(sim, h, t, value, ctx)
}


export function damageAmount(sim, h, t, amount, penetration, ctx) {
  if (ctx.kind === 'bleed' || ctx.kind === 'pet') return amount
  if (h.kind === 'hero' && ctx.kind !== 'transfer') {
    amount = marks.outgoing(sim, h, t, amount, ctx)
    amount = actives.outgoing(sim, h, t, amount, ctx)
    amount = magic.outgoing(sim, h, t, amount, ctx)
    amount = lethality.outgoing(sim, h, t, amount, ctx)
    amount = quests.outgoing(sim, h, t, amount, ctx)
    if (h.items.includes(3168) && h.hp > h.maxHp / 2 && ctx.type !== 'true') amount *= 1.04
  }
  if (ctx.type !== 'true') {
    if (ctx.kind !== 'transfer' && h.buffs?.exhaust) amount *= 0.65
    if (t.gear?.vulnerableUntil > sim.time) amount *= 1 + t.gear.vulnerable
    if (t.gear?.bloodUntil > sim.time) amount *= 1 + t.gear.bloodAmp
    if (ctx.kind !== 'transfer') amount = actives.redirect(sim, h, t, amount, ctx)
    amount *= resistMultiplier(t, h, ctx.type === 'magic', penetration)
  }
  if (t.kind === 'hero') {
    amount = tank.incoming(sim, h, t, amount, ctx)
    amount = quests.incoming(sim, h, t, amount, ctx)
    amount = support.incoming(sim, h, t, amount, ctx)
    amount = defense.incoming(sim, h, t, amount, ctx)
  }
  return amount
}

export function vamp(sim, h, t, dealt, ctx) {
  if (!h.hp || !h.gearStats?.omnivamp || !mobile(t) || ctx.kind === 'pet' || ctx.kind === 'summoner' || ctx.kind === 'transfer') return
  sim.heal(h, h, dealt * h.gearStats.omnivamp * (t.kind === 'minion' || t.kind === 'monster' ? 0.2 : 1))
}
