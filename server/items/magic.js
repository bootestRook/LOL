import { distSq, mobile } from '../../shared/aim.js'
import { heroes } from '../../shared/data.js'

const enemy = (h, t) => t.hp > 0 && h.team !== t.team && mobile(t) && !t.untargetable
const combatSeconds = (h, now) => now - h.fightLast < 5 ? Math.floor(now - h.fightStart + 1e-7) : 0
const longShot = (h, t, ctx) => ctx.kind === 'spell' && distSq(h, t) >= (600 / 125) ** 2

export function stats(h, s) {
  const { gear, items, now } = h
  if (items.includes(3118)) s.ultHaste += 20
  if (items.includes(3161)) s.basicHaste += 25
  if (items.includes(4629) && gear.spellMoveUntil > now) s.move += 20
  if (items.includes(4633)) {
    s.ap += s.hp * 0.02
    if (combatSeconds(h, now) >= 4) s.omnivamp += heroes[h.type].projectileSpeed ? 0.06 : 0.1
  }
  if (gear.skillBurns && items.includes(2503)) {
    for (const [target, burn] of gear.skillBurns) {
      if (!burn.torch || !target.hp || burn.until <= now) continue
      if (target.kind === 'hero' || (target.kind === 'monster' && target.type !== 'small')) s.apPct += 0.04
    }
  }
}

export function outgoing(sim, h, t, amount, ctx) {
  if (!mobile(t) || ctx.kind === 'summoner' || ctx.kind === 'bleed') return amount
  const { items, gear } = h
  if (ctx.type !== 'true') {
    const seconds = combatSeconds(h, sim.time)
    if (seconds > 0) {
      for (const id of items) {
        if (id === 3147 || id === 6653) amount *= 1 + 0.02 * Math.min(3, seconds)
        if (id === 4633) amount *= 1 + 0.02 * Math.min(4, seconds)
      }
    }
    if (ctx.kind === 'spell' && items.includes(3161) && gear.spearUntil > sim.time) amount *= 1 + 0.03 * gear.spearStacks
    if (t.kind === 'hero' && items.includes(4628) &&
      (longShot(h, t, ctx) || t.gear.focusMarks?.[h.id] > sim.time)) amount *= 1.1
  }
  if (items.includes(4645) && ctx.type !== 'physical' && t.hp < 0.4 * t.maxHp) amount *= 1.2
  return amount
}

function focus(sim, h, t) {
  function mark(u, seconds) {
    const marks = u.gear.focusMarks ??= {}
    marks[h.id] = Math.max(marks[h.id] || 0, sim.time + seconds)
    u.gear.focusedUntil = Math.max(u.gear.focusedUntil || 0, marks[h.id])
  }
  mark(t, 6)
  if (h.gearCd[4628]) return
  h.gearCd[4628] = 30
  sim.reveal(h.team, t, 1400 / 125, 2)
  for (const u of sim.heroes) {
    if (u !== t && enemy(h, u) && distSq(u, t) <= (1400 / 125) ** 2) mark(u, 3)
  }
}

// One rolling damage window per enemy, but one shared cooldown per caster.
function chargeStorm(sim, h, t, dealt) {
  const g = h.gear
  if (h.gearCd[4646]) return
  const hits = g.squallHits ??= {}
  const list = hits[t.id] ??= []
  while (list.length && list[0].time < sim.time - 2.5) list.shift()
  list.push({ time: sim.time, dealt })
  if (list.reduce((sum, hit) => sum + hit.dealt, 0) < t.maxHp * 0.25) return
  g.squallHits = {}
  h.gearCd[4646] = 30
  g.squall = { target: t, at: sim.time + 2 }
  if (!t.hp) strikeStorm(sim, h)
}

function strikeStorm(sim, h) {
  const { target } = h.gear.squall
  h.gear.squall = null
  const damage = 125 + h.ap * 0.1
  if (target.hp) return sim.itemDamage(h, target, damage, 'magic')
  for (const u of sim.heroes) {
    if (enemy(h, u) && distSq(u, target) <= (600 / 125) ** 2) sim.itemDamage(h, u, damage, 'magic')
  }
}

function echo(sim, h, t) {
  const { maskDamage } = h
  h.gearCd[6655] = 12
  const amount = 75 + h.ap * 0.05
  const extra = sim.units.filter(u => u !== t && enemy(h, u) && distSq(u, t) <= (600 / 125) ** 2)
    .sort((a, b) => distSq(a, t) - distSq(b, t)).slice(0, 5)
  function missile(target, delay, damage) {
    const life = target._life
    sim.after(delay, () => {
      if (target._life === life && enemy(h, target)) sim.itemDamage(h, target, damage, 'magic', maskDamage)
    })
  }
  for (const u of extra) missile(u, 0.528, amount)
  if (!t.hp) return
  for (let i = 1; i <= 5 - extra.length; i++) missile(t, 0.25 * i, amount * 0.2)
  sim.itemDamage(h, t, amount, 'magic')
}

function burnTarget(sim, h, t) {
  const burns = h.gear.skillBurns ??= new Map()
  const burn = burns.get(t) || { next: sim.time + 0.5, carry: 0 }
  burn.until = sim.time + 3
  // A purchase after the caster's death must not upgrade an existing burn.
  burn.ashes = h.items.includes(2508)
  burn.torch = h.items.includes(2503)
  burn.torment = h.items.includes(6653)
  burns.set(t, burn)
}

function tickBurns(sim, h) {
  const { gear } = h
  for (const [t, burn] of gear.skillBurns) {
    // Refresh duration on repeat hits without moving the next half-second pulse.
    while (t.hp && burn.next <= sim.time + 1e-7 && burn.next <= burn.until + 1e-7) {
      burn.next += 0.5
      const monster = t.kind === 'monster'
      if (burn.ashes) burn.carry += monster ? 10 : 2.5
      if (burn.torch) burn.carry += (monster ? 20 : 10) + 0.01 * h.ap
      if (burn.torment) burn.carry += monster ? Math.min(20, 0.01 * t.maxHp) : 0.01 * t.maxHp
      // The simulation rounds each hit to whole HP. Carry the fraction between
      // pulses so a three-second, 5 DPS burn deals 15 rather than 18 damage.
      const amount = Math.round(burn.carry)
      burn.carry -= amount
      if (amount > 0) sim.itemDamage(h, t, amount, 'magic')
    }
    if (!t.hp || sim.time >= burn.until) gear.skillBurns.delete(t)
  }
}

function scorch(sim, h, t, dealt) {
  const zones = h.gear.scorches ??= new Map()
  const existing = zones.get(t)
  if (existing?.until > sim.time) {
    if (distSq(t, existing) <= existing.r2) existing.until = sim.time + 3
    return
  }
  if (t.gear.scorchedBy?.until > sim.time) return
  const radius = Math.min(550, 250 + 2 ** (dealt / 100)) / 125
  const zone = { x: t.x, y: t.y, r2: radius ** 2, next: sim.time, until: sim.time + 3 }
  zones.set(t, zone)
  tickZone(sim, h, zone)
}

function tickZone(sim, h, zone) {
  const pulse = zone.next <= sim.time + 1e-7
  if (pulse) zone.next += 0.25
  for (const u of sim.units) {
    if (!enemy(h, u) || distSq(u, zone) > zone.r2) continue
    if (u.kind === 'hero') {
      u.gear.scorchedBy = zone
      u.gear.mrFlatShred = 10
    }
    if (!pulse || u._scorchReady > sim.time + 1e-7) continue
    u._scorchReady = sim.time + 0.25
    sim.itemDamage(h, u, 15 + 0.0125 * h.ap, 'magic')
  }
}

function spellEffects(sim, h, t) {
  const { items } = h
  if (t.hp && (items.includes(3116) || (items.includes(6694) && t.hp < 0.5 * t.maxHp))) sim.slow(t, 0.3, 1, h)
  if (t.hp && (items.includes(2508) || items.includes(2503) || items.includes(6653))) burnTarget(sim, h, t)
  if (items.includes(6655) && !h.gearCd[6655]) echo(sim, h, t)
}

export function hit(sim, h, t, dealt, ctx) {
  const { gear: g, items, gearCd } = h
  if (ctx.kind === 'attack' && gearCd[3144] && items.includes(3144)) gearCd[3144] = Math.max(0, gearCd[3144] - 1)
  if (!mobile(t) || h.team === t.team || ctx.kind === 'bleed') return
  const spell = ctx.kind === 'spell'
  if (t.kind === 'hero') {
    if (ctx.type === 'magic' && t.hp && (items.includes(3916) || items.includes(3165))) t.buffs.grievous = 3
    if (items.includes(4629) && ctx.type !== 'physical') g.spellMoveUntil = sim.time + 4
    if (items.includes(4646) && dealt > 0) chargeStorm(sim, h, t, dealt)
    if (spell && ctx.type === 'magic' && items.includes(8010) && t.hp) {
      const locks = t.gear.shredLocks ??= {}
      const key = h.id + '/' + ctx.slot
      if (!(locks[key] > sim.time + 1e-7)) {
        locks[key] = sim.time + 0.3
        const previous = t.gear.mrShredUntil > sim.time ? t.gear.mrShred : 0
        t.gear.mrShred = Math.min(0.3, previous + 0.075)
        t.gear.mrShredUntil = sim.time + 6
      }
    }
    if (spell && items.includes(4628) && longShot(h, t, ctx)) focus(sim, h, t)
    if (spell && ctx.slot === 2 && items.includes(3118)) scorch(sim, h, t, dealt)
    if (ctx.kind !== 'item' && t.hp) {
      if (items.includes(3144) && !gearCd[3144]) {
        gearCd[3144] = 40
        sim.itemDamage(h, t, 40, 'magic')
        // Slingshot is spell damage, but does not count as casting a hero skill.
        if (!spell) spellEffects(sim, h, t)
      }
      if (items.includes(3145) && !gearCd[3145]) {
        gearCd[3145] = 40
        sim.itemDamage(h, t, 65, 'magic')
      }
    }
  }
  if (!spell) return
  if (items.includes(3161)) {
    const locks = g.spearLocks ??= {}
    if (!(locks[ctx.slot] > sim.time)) {
      locks[ctx.slot] = sim.time + 1
      g.spearStacks = g.spearUntil > sim.time ? Math.min(4, g.spearStacks + 1) : 1
      g.spearUntil = sim.time + 6
    }
  }
  spellEffects(sim, h, t)
}

export function tick(sim, h) {
  const g = h.gear
  if (g.spearUntil && !h.items.includes(3161)) g.spearUntil = 0
  if (g.squallHits && !h.items.includes(4646)) g.squallHits = null
  if (g.mrShred && g.mrShredUntil <= sim.time) g.mrShred = 0
  if (g.scorchedBy && (g.scorchedBy.until <= sim.time || distSq(h, g.scorchedBy) > g.scorchedBy.r2)) {
    g.mrFlatShred = 0
    g.scorchedBy = null
  }
  if (g.squall && g.squall.at <= sim.time) strikeStorm(sim, h)
  if (g.skillBurns?.size) tickBurns(sim, h)
  if (g.scorches?.size) {
    for (const [t, zone] of g.scorches) {
      if (zone.until <= sim.time) g.scorches.delete(t)
      else tickZone(sim, h, zone)
    }
  }
}

export function death(sim, h) {
  const g = h.gear
  g.focusedUntil = g.spearUntil = g.spellMoveUntil = g.mrShred = g.mrFlatShred = 0
  g.scorchedBy = g.focusMarks = null
  for (const caster of sim.heroes) {
    const gear = caster.gear
    gear.skillBurns?.delete(h)
    if (gear.squallHits) delete gear.squallHits[h.id]
    if (gear.squall?.target === h) strikeStorm(sim, caster)
  }
}
