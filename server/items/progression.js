import { heroes } from '../../shared/data.js'
import { distSq, mobile } from '../../shared/aim.js'
import { baseStats } from '../../shared/hero-stats.js'
import { maxLevel } from '../experience.js'

// Only one unfinished mana item can be carried at a time. Its progress
// follows the component through crafting, not the inventory slot.
const manaItems = {
  3070: { gain: 3, cap: 4 },
  3003: { gain: 5, cap: 5, upgrade: 3040 },
  3004: { gain: 3, cap: 4, upgrade: 3042, attacks: true },
  3119: { gain: 3, cap: 4, upgrade: 3121, attacks: true },
  2526: { gain: 4, cap: 5, upgrade: 2530 },
}
const charging = id => manaItems[id] !== undefined
const progress = h => h.gear.progression ??= {}
const eternity = h => h.items.includes(3803) || h.items.includes(6657)

// Inventory quantities, ward charges and earned progress are independent.
export function counter(h, id) {
  const g = h.gear
  const p = g.progression
  if (charging(id)) return p?.pool || 0
  if (id === 1082 || id === 3041) return p?.glory || 0
  if (id === 1083) return p?.harvest === 100 ? null : 100 - (p?.harvest || 0)
  if (id === 6657) return p?.years || 0
  if (id === 3008 || id === 3168) return g.hunts || 0
  if (id === 3032) return (g.wildCrit || 0) / 10
  if (id === 3084) return Math.floor(g.heartHp || 0)
  if (id === 3087 || id === 3094 || id === 3095 || id === 6699) return Math.floor(g.charge || 0)
  if (id === 3124) return g.rageUntil > h.now ? g.rage : 0
  if (id === 3742) return g.momentum || 0
  if (id === 6672) return g.krakenUntil > h.now ? g.kraken : 0
  if (id === 6697) return g.hubris || 0
  if (id === 3865) return h.supportGold || 0
  if (id >= 1101 && id <= 1103) return 35 - (h.jungleTreats || 0)
  return null
}

export function stats(h, s) {
  const p = progress(h)
  const def = heroes[h.type]
  if (h.items.includes(1054)) {
    s.regenFlat += 0.8
    if (p.recoverUntil > h.now) {
      s.regenFlat += p.recovery * Math.min(1, (1 - h.hp / h.maxHp) / 0.75)
    }
  }
  if (h.items.includes(1056)) {
    const perSecond = p.drainUntil > h.now ? 2 : 1
    if (def.energy || h.mana >= h.maxMana) s.regenFlat += perSecond * 0.45
    else s.manaFlat += perSecond
  }
  if (p.glory && h.items.includes(1082)) s.ap += 4 * p.glory
  if (p.glory && h.items.includes(3041)) {
    s.ap += 5 * p.glory
    if (p.glory >= 10) s.movePct += 0.1
  }
  if (p.years && h.items.includes(6657)) {
    s.hp += 10 * p.years
    s.mana += 30 * p.years
    s.ap += 3 * p.years
  }
  if (def.energy) return
  if (p.pool && h.items.some(charging)) s.mana += p.pool
  if (h.items.includes(3003)) s.ap += s.mana * 0.01
  if (h.items.includes(3040)) s.ap += s.mana * 0.02
  if (h.items.includes(3004) || h.items.includes(3042))
    s.atk += (baseStats(h.type, h.level).mana + s.mana) * 0.02
  if (h.items.includes(3119) || h.items.includes(3121)) s.hp += s.mana * 0.15
  if (h.items.includes(2526) || h.items.includes(2530)) s.healPower += s.mana * 0.00005
}

function evolve(h, id) {
  const p = progress(h)
  const { upgrade } = manaItems[id]
  if (p.pool !== 360 || !upgrade) return
  h.items[h.items.indexOf(id)] = upgrade
  h._undo.length = 0
  p.pool = p.ammo = p.nextCharge = 0
}

function charge(sim, h, t, spell) {
  const id = h.items.find(charging)
  if (!id || heroes[h.type].energy || !mobile(t)) return
  const { gain, attacks, cap } = manaItems[id]
  const p = progress(h)
  if (spell ? spell.charged : !attacks) return
  if (!p.ammo || p.pool === 360) return
  if (spell) spell.charged = true
  if (p.ammo === cap) p.nextCharge = sim.time + 8
  p.ammo--
  p.pool = Math.min(360, (p.pool || 0) + gain * (t.kind === 'hero' ? 2 : 1))
  evolve(h, id)
  sim.refresh(h)
}

function tickMana(sim, h, id) {
  const p = progress(h)
  const cap = manaItems[id].cap
  p.ammo ??= 0
  if (p.ammo < cap) {
    if (!p.nextCharge) p.nextCharge = sim.time + 8
    while (p.ammo < cap && sim.time + 1e-7 >= p.nextCharge) {
      p.ammo++
      p.nextCharge += 8
    }
    if (p.ammo === cap) p.nextCharge = 0
  }
  // A component may already be fully charged when a recipe is completed.
  evolve(h, id)
}

function tickCrown(sim, h, p) {
  if (p.nextHeal > sim.time || heroes[h.type].energy) return
  let active = sim.time - h.fightLast < 5
  let weakest
  for (const ally of sim.heroes) {
    if (ally === h || !ally.hp || ally.team !== h.team) continue
    if (p.helped?.[ally.id] > sim.time && sim.time - ally.fightLast < 5) active = true
    if (ally.hp === ally.maxHp || distSq(h, ally) > (900 / 125) ** 2) continue
    if (!weakest || ally.hp / ally.maxHp < weakest.hp / weakest.maxHp) weakest = ally
  }
  if (!active || !weakest) return
  p.nextHeal = sim.time + 1
  sim.heal(h, weakest, h.maxMana * 0.008)
}

export function tick(sim, h, dt) {
  const p = progress(h)
  if (!h.items.includes(1082) && !h.items.includes(3041)) p.glory = 0
  if (!h.items.includes(1083)) p.harvest = 0
  if (h.items.includes(6657)) {
    p.boughtAt ??= sim.time
    const years = Math.min(10, Math.floor((sim.time - p.boughtAt + 1e-7) / 60))
    const complete = years === 10 && p.years !== 10
    p.years = years
    if (complete && h.level < maxLevel) {
      h._undo.length = 0
      sim.gainXp(h, h.nextXp)
    }
  } else {
    p.boughtAt = undefined
    p.years = 0
  }
  const id = h.items.find(charging)
  if (id) tickMana(sim, h, id)
  else p.nextCharge = p.ammo = 0
  if (!h.hp) return
  if (p.chapter > 0) {
    h.mana = Math.min(h.maxMana, h.mana + h.maxMana * 0.2 * Math.min(dt, p.chapter) / 3)
    p.chapter -= dt
  }
  if (h.items.includes(2530)) tickCrown(sim, h, p)
}

export function level(sim, h) {
  if (h.items.includes(3802) && !heroes[h.type].energy) progress(h).chapter = 3
}

export function cast(sim, h, slot, mana) {
  if (slot >= 4 || heroes[h.type].energy) return
  if (mana > 0 && eternity(h)) sim.heal(h, h, Math.min(20, mana * 0.25))
  if (h.items.some(charging) || h.items.includes(3042)) {
    const p = progress(h)
    p.casts ??= []
    p.casts[slot] = { time: sim.time }
    p.lastSlot = slot
  }
}

export function aid(sim, h, t) {
  const p = progress(h)
  if (h.items.includes(2530)) {
    p.helped ??= {}
    p.helped[t.id] = sim.time + 3
  }
  const spell = p.casts?.[p.lastSlot]
  if (spell && sim.time - spell.time < 0.5) charge(sim, h, t, spell)
}

export function control(sim, h, t, immobilized) {
  if (t.kind !== 'hero' || !h.items.includes(3121) || h.gearCd[3121]) return
  const def = heroes[h.type]
  if (def.projectileSpeed && !immobilized) return
  const count = sim.heroes.filter(u => u.hp && u.team !== h.team && distSq(h, u) <= (1200 / 125) ** 2).length
  const shield = 100 + (def.energy ? 0 : h.mana * 0.045)
  h.gearCd[3121] = 8
  sim.shield(h, shield * (count >= 2 ? 1.8 : 1), 3, h)
}

export function hurt(sim, src, h, dealt, ctx) {
  if (src.kind !== 'hero' || src.team === h.team || !h.hp) return
  if (h.items.includes(1054)) {
    const p = progress(h)
    p.recoverUntil = sim.time + 8
    const reduced = heroes[h.type].projectileSpeed || ctx.kind === 'item' || ctx.kind === 'summoner' || ctx.area || ctx.dot
    p.recovery = reduced ? 3.75 : 5
  }
  if (eternity(h) && !heroes[h.type].energy) h.mana = Math.min(h.maxMana, h.mana + ctx.raw * 0.1)
}

// Called once for each on-hit instance, including additional attack effects.
export function onHit(sim, h, t) {
  if (!mobile(t)) return
  if (h.items.includes(1083)) sim.heal(h, h, 3)
  if (t.kind === 'minion' && h.items.some(i => i === 1054 || i === 1056 || i === 1120 || i === 3070))
    sim.itemDamage(h, t, 5)
  if (t.kind === 'hero' && h.items.includes(3042)) sim.itemDamage(h, t, h.maxMana * 0.012)
  charge(sim, h, t)
}

export function hit(sim, h, t, dealt, ctx) {
  if (t.kind === 'hero' && h.items.includes(1056)) progress(h).drainUntil = sim.time + 5
  // Innate damage has no cast slot. A targeted shot does, but items that
  // already proc on basic attacks must not charge twice from the same shot.
  if (ctx.slot == null || !mobile(t) || heroes[h.type].energy) return
  const p = progress(h)
  const spell = p.casts?.[ctx.slot]
  if (!spell) return
  if (ctx.kind === 'attack' && h.items.some(id => manaItems[id]?.attacks)) return
  if (ctx.kind !== 'spell' && ctx.kind !== 'attack') return
  if (ctx.kind === 'spell' && t.kind === 'hero' && h.items.includes(3042)) {
    spell.targets ??= {}
    if (!(spell.targets[t.id] > sim.time)) {
      spell.targets[t.id] = sim.time + 6.5
      sim.itemDamage(h, t, h.maxMana * (heroes[h.type].projectileSpeed ? 0.03 : 0.04))
    }
  }
  charge(sim, h, t, spell)
}

export function kill(sim, h, t, assist) {
  const p = progress(h)
  if (t.kind === 'minion' && !assist && h.items.includes(1083)) {
    p.harvest ??= 0
    if (p.harvest < 100) {
      p.harvest++
      h.gold += p.harvest === 100 ? 351 : 1
    }
  }
  if (t.kind !== 'hero') return
  if (h.items.includes(1082)) p.glory = Math.min(10, (p.glory || 0) + (assist ? 1 : 2))
  if (h.items.includes(3041)) p.glory = Math.min(25, (p.glory || 0) + (assist ? 2 : 4))
}

export function death(sim, h) {
  const p = progress(h)
  if (p.glory) p.glory = Math.max(0, p.glory - (h.items.includes(3041) ? 10 : 5))
  p.recoverUntil = p.drainUntil = p.chapter = 0
}
