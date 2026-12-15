import { cooldown, heroes } from '../../shared/data.js'
import { brushAt } from '../../shared/map.js'
import { sees as wardSees } from './vision.js'

const ranged = h => !!heroes[h.type].projectileSpeed
const epic = t => t.kind === 'monster' && (t.type === 'dragon' || t.type === 'titan')

export function stats(h, s) {
  const { gear, items, now } = h
  if (items.includes(3071) && gear.cleaveSpeedUntil > now) s.move += ranged(h) ? 10 : 20
  if (items.includes(6697) && gear.hubrisUntil > now)
    s.atk += ranged(h) ? 10 + 2 * gear.hubris : 15 + 3 * gear.hubris
  if (items.includes(2501)) {
    s.atk += 0.025 * s.hp
    if (h.maxHp) s.atkPct += 0.1 * Math.min(1, (1 - h.hp / h.maxHp) / 0.7)
  }
  if (items.includes(2517)) {
    const bonus = s.atk + (h.baseAtk + s.atk) * s.atkPct
    s.abilityHaste += 5 + bonus * (ranged(h) ? 0.1 : 0.13)
    if (gear.feastUntil > now) s.omnivamp += 0.15
  }
}

function spottedByWard(sim, h) {
  const brush = brushAt(h.x, h.y)
  return sim.heroes.some(owner => owner.team !== h.team &&
    (wardSees(owner.ward, h, brush) || owner.olderWards.some(eye => wardSees(eye, h, brush))))
}

export function tick(sim, h) {
  const g = h.gear, now = sim.time
  if (g.armorShred && now >= g.armorShredUntil) g.armorShred = 0
  if (g.shieldCut && now >= g.shieldCutUntil) g.shieldCut = 0
  if (g.sabotage && !h.items.includes(2520)) g.sabotage = false
  if (g.eclipseHits && !h.items.includes(6692)) g.eclipseHits = null
  if (!h.hp || !h.items.includes(3179)) {
    if (g.unseenSince != null || g.nightUntil || g.blackoutUntil) {
      g.unseenSince = null
      g.nightUntil = g.blackoutUntil = 0
    }
    return
  }
  if (sim.visible(1 - h.team, h)) g.unseenSince = null
  else {
    g.unseenSince ??= now
    if (now >= g.unseenSince + 1) g.nightUntil = now + 4
  }
  if (!h.sweep && !h.gearCd[3179] && spottedByWard(sim, h)) {
    g.blackoutUntil = now + 8
    h.gearCd[3179] = 90
  }
}

function shred(g, now) {
  const prior = g.armorShredUntil > now ? g.armorShred : 0
  g.armorShred = Math.min(0.3, prior + 0.06)
  g.armorShredUntil = now + 6
}

export function outgoing(sim, h, t, amount, ctx) {
  if (t.kind !== 'hero' || h.team === t.team) return amount
  // Spells and procs share a one-frame limit and benefit from their own stack.
  // Basic attacks apply theirs after the hit instead.
  if (h.items.includes(3071) && ctx.type === 'physical' && ctx.kind !== 'attack' && !(t.gear.cleaveReady > sim.time)) {
    shred(t.gear, sim.time)
    t.gear.cleaveReady = sim.time + 0.01
  }
  if (h.items.includes(3036)) amount *= 1 + Math.min(0.15, Math.max(0, t.maxHp - t.baseHp) / 10000)
  // Cut existing shields before the first hit. The next hits neither cut again nor refresh the timer.
  if (h.items.includes(6695) && !(t.gear.shieldCutUntil > sim.time)) {
    t.gear.shieldCutUntil = sim.time + 3
    t.gear.shieldCut = ranged(h) ? 0.35 : 0.5
    const kept = 1 - t.gear.shieldCut
    t.shield = Math.round(t.shield * kept)
    for (const shield of t.gear.barriers || []) {
      if (shield.type === 'magic') continue
      shield.amount = Math.round(shield.amount * kept)
      if (shield.decay) shield.decay *= kept
    }
  }
  return amount
}

// Resolve as one lethal hit so death, takedown and revival are processed only once.
export function execute(h, t, value) {
  return value > 0 && t.kind === 'hero' && h.team !== t.team && !t.dummy &&
    t.hp - value < 0.05 * t.maxHp && h.items.includes(6676) ? t.hp : value
}

export function cast(sim, h, slot) {
  if (slot >= 4 || !h.items.includes(6692)) return
  const casts = h.gear.eclipseCasts ??= []
  casts[slot] = sim.time
}

function eclipse(sim, h, t, ctx) {
  const g = h.gear
  if (h.gearCd[6692] || (ctx.kind !== 'attack' && ctx.kind !== 'spell')) return
  const hits = g.eclipseHits ??= []
  const prior = hits[t.id]
  const castAt = g.eclipseCasts?.[ctx.slot]
  if (!prior || sim.time > prior.time + 2) {
    hits[t.id] = { time: sim.time, kind: ctx.kind, slot: ctx.slot, castAt }
    return
  }
  // One cast can deal several pulses. Recasting the same key is a new action.
  if (ctx.kind === 'spell' && prior.kind === 'spell' && ctx.slot === prior.slot && castAt === prior.castAt) return
  g.eclipseHits = null
  h.gearCd[6692] = 6
  const shield = 150 + 0.4 * (h.atk - h.baseAtk)
  sim.shield(h, ranged(h) ? shield / 2 : shield, 2, h)
  if (t.hp) sim.itemDamage(h, t, t.maxHp * (ranged(h) ? 0.05 : 0.08))
}

function siege(sim, h, t, ctx) {
  const g = h.gear, pen = h.gearStats.lethality
  if (ctx.kind === 'spell' && (t.kind === 'hero' || epic(t)) && !h.gearCd[2520]) {
    h.gearCd[2520] = 20
    if (t.hp) sim.itemDamage(h, t, (40 + 1.5 * pen) * (ranged(h) ? 0.5 : 1), 'true')
  }
  if (ctx.kind !== 'attack' || !g.sabotage || !(t.kind === 'tower' || epic(t))) return
  g.sabotage = false
  const { maskDamage } = h
  const total = Math.round((300 + 25 * pen) * (ranged(h) ? 0.8 : 1))
  for (let i = 1; i <= 3; i++) {
    const damage = Math.round(total * i / 3) - Math.round(total * (i - 1) / 3)
    sim.after(i, () => {
      if (t.hp) sim.itemDamage(h, t, damage, 'true', maskDamage)
    })
  }
}

export function hit(sim, h, t, dealt, ctx) {
  if (h.team === t.team) return
  const { items, gear } = h
  if (ctx.type === 'physical' && items.includes(3071)) {
    gear.cleaveSpeedUntil = sim.time + 2
    if (ctx.kind === 'attack' && t.kind === 'hero' && t.hp) shred(t.gear, sim.time)
  }
  if (items.includes(2520)) siege(sim, h, t, ctx)
  if (t.kind !== 'hero') return
  if (ctx.type === 'physical' && t.hp && (items.includes(3123) || items.includes(3033) || items.includes(6609)))
    t.buffs.grievous = 3
  if (items.includes(6692)) eclipse(sim, h, t, ctx)
  if (ctx.kind === 'attack' && items.includes(3179) && gear.nightUntil > sim.time) {
    gear.nightUntil = 0
    gear.unseenSince = null
    if (t.hp) sim.itemDamage(h, t, 50 + 1.5 * h.gearStats.lethality, 'true')
  }
}

export function kill(sim, h, t, assist) {
  if (t.kind !== 'hero' || t.team === h.team) return
  const { gear, items } = h
  if (items.includes(6676) && !assist) h.gold += 25
  if (!(t._hitBy.get(h.id) >= sim.time - 3)) return
  if (items.includes(6696) && (h.kiteField || h.cd[2] > 0)) {
    const refund = cooldown(h, 2) * (0.1 + 0.0025 * h.gearStats.lethality)
    // While the field is open, R displays the same swap lock as E.
    if (h.kiteField) h._kiteUltCd = Math.max(0, h._kiteUltCd - refund)
    else h.cd[2] = Math.max(0, h.cd[2] - refund)
  }
  if (items.includes(2520)) gear.sabotage = true
  if (items.includes(2517)) gear.feastUntil = sim.time + 8
  if (items.includes(6697)) {
    gear.hubris = (gear.hubris || 0) + 1
    gear.hubrisUntil = sim.time + 90
  }
}

export function death(sim, h) {
  const g = h.gear
  g.armorShred = g.shieldCut = g.shieldCutUntil = 0
  g.hubrisUntil = g.feastUntil = g.cleaveSpeedUntil = 0
  g.eclipseHits = null
  delete h.buffs.grievous
}
