import { heroes } from '../../shared/data.js'
import { distSq, mobile } from '../../shared/aim.js'

const ranged = h => !!heroes[h.type].projectileSpeed
const near = (a, b, range) => distSq(a, b) <= (range / 125) ** 2
const enemy = (h, t) => t.team !== h.team && t.hp > 0 && !t.untargetable && mobile(t)

function woundedAlly(sim, h, center, range) {
  let best
  for (const ally of sim.heroes) {
    if (ally === h || ally === center || !ally.hp || ally.team !== h.team || !near(ally, center, range)) continue
    if (!best || ally.hp / ally.maxHp < best.hp / best.maxHp ||
        (ally.hp / ally.maxHp === best.hp / best.maxHp && distSq(ally, center) < distSq(best, center))) best = ally
  }
  return best
}

export function stats(h, s) {
  const { gear: g, now } = h
  if (h.items.includes(3050)) s.ultHaste += 15
  if (h.items.includes(6621)) {
    s.ap += 15 * s.manaRegen
    s.healPower += 0.02 * s.manaRegen
  }
  if (g.censerUntil > now) s.attackSpeed += 0.25
  if (g.rapidsUntil > now) {
    s.ap += 40
    s.abilityHaste += 15
  }
  if (g.fanfareUntil > now && h.items.includes(2524)) s.move += 20
  if (g.meleeAuraUntil > now) s.attackSpeed += 0.3
  else if (g.rangedAuraUntil > now) s.attackSpeed += 0.2
  if (g.sleighUntil > now) {
    s.movePct += 0.2 * (g.sleighUntil - now) / 2.5
    s.hp += g.sleighHp
  }
}

function fanfare(sim, h) {
  // Multiple overlapping auras grant only the strongest attack speed bonus.
  const key = ranged(h) ? 'rangedAuraUntil' : 'meleeAuraUntil'
  const end = Math.min(sim.time + 1, h.gear.fanfareUntil)
  for (const ally of sim.heroes) {
    if (!ally.hp || ally.team !== h.team || !near(h, ally, 900)) continue
    const old = ally.gear[key] || 0
    ally.gear[key] = Math.max(old, end)
    if (old <= sim.time) sim.refresh(ally)
  }
}

export function control(sim, h, t, immobilized) {
  if (!h.hp || t.kind !== 'hero' || t.team === h.team || !t.hp) return
  const g = h.gear
  if (immobilized && h.items.includes(4005)) {
    t.gear.vulnerable = 0.07
    t.gear.vulnerableUntil = sim.time + 4
  }
  if (h.items.includes(2524)) {
    g.fanfareUntil = sim.time + (ranged(h) ? 4 : 8)
    fanfare(sim, h)
  }
  if (h.items.includes(3876) && !(g.sleighReady > sim.time)) {
    const ally = woundedAlly(sim, h, h, 1500)
    if (!ally) return
    g.sleighReady = sim.time + 30
    for (const unit of [h, ally]) {
      unit.gear.sleighHp = 50 + 15 * Math.max(0, h.level - 6)
      unit.gear.sleighUntil = sim.time + 2.5
      sim.refresh(unit)
    }
  }
}

export function aid(sim, h, t, amount, kind, shieldLayer) {
  if (h === t || t.kind !== 'hero' || h.team !== t.team || !t.hp) return
  const g = h.gear
  const censer = h.items.includes(3504)
  const rapids = h.items.includes(6616)
  if (censer || rapids) {
    if (censer) g.censerUntil = t.gear.censerUntil = sim.time + 6
    if (rapids) g.rapidsUntil = t.gear.rapidsUntil = sim.time + 6
    sim.refresh(h)
    sim.refresh(t)
  }
  if (h.items.includes(3870) && !(g.dreamReady > sim.time) && (kind === 'shield' || amount >= 20)) {
    g.dreamReady = sim.time + 8
    t.gear.dreamUntil = sim.time + 3
    t.gear.dreamDamage = 40 + 10 * Math.max(0, h.level - 6)
    t.gear.dreamGuard = 50 + 12 * Math.max(0, h.level - 6)
  }
  if (h.items.includes(6620) && g.soulCharge && (kind === 'shield' || amount >= 10)) {
    sim.heal(h, t, g.soulCharge, true)
    g.soulCharge = 0
  }
  if (h.items.includes(6617)) {
    const other = woundedAlly(sim, h, t, 800)
    if (kind === 'heal') sim.heal(h, other || t, amount * 0.3, true)
    else if (other) sim.shield(other, amount * 0.35, shieldLayer ? shieldLayer.until - sim.time : t._shieldTime, h, true)
    // The primary shield is already applied. A second normal shield would
    // replace the first one with the larger amount instead of extending it.
    else if (shieldLayer) {
      shieldLayer.amount *= 1.35
      shieldLayer.decay *= 1.35
    } else if (t.shield) t.shield += Math.round(amount * 0.35)
  }
}

export function incoming(sim, src, h, amount, ctx) {
  const g = h.gear
  if (src.kind === 'hero' && src.team !== h.team && h.items.includes(3869)) {
    if (!(g.blessingReady > sim.time) && !g.blessingEnd) g.blessingEnd = sim.time + 2
    if (g.blessingEnd > sim.time && ctx.type !== 'true') amount *= ranged(h) ? 0.75 : 0.65
    g.blessingReady = sim.time + 18
  }
  if (g.dreamGuard && g.dreamUntil > sim.time && src.kind !== 'minion' && ctx.type !== 'true' &&
      (ctx.kind === 'attack' || ctx.kind === 'spell' || ctx.kind === 'other')) {
    amount = Math.max(0, amount - g.dreamGuard)
    g.dreamGuard = 0
  }
  return amount
}

export function hit(sim, h, t, dealt, ctx) {
  if (!mobile(t) || h.team === t.team) return
  const g = h.gear
  if (t.kind === 'hero') {
    if (h.items.includes(6620)) g.soulCharge = Math.min(70 + 10 * h.level, (g.soulCharge || 0) + 0.3 * ctx.raw)
    if (ctx.kind === 'spell' && h.items.includes(3871) && !(g.spikeReady > sim.time)) {
      g.spikeReady = sim.time + 10
      const center = { x: t.x, y: t.y }
      const base = 10 + 0.15 * h.ap
      const { maskDamage } = h
      sim.after(0.5, () => {
        for (const u of sim.units) {
          if (!enemy(h, u) || !near(u, center, 250)) continue
          const damage = base + 0.03 * u.maxHp
          sim.itemDamage(h, u, u.kind === 'monster' ? Math.min(300, damage) : damage, 'magic', maskDamage)
        }
      })
    }
  }
  if (ctx.kind === 'spell') dreamHit(sim, h, t, ctx.area ?? !heroes[h.type].skills[ctx.slot]?.target)
}

function dreamHit(sim, h, t, area) {
  const g = h.gear
  if (!g.dreamDamage || !(g.dreamUntil > sim.time)) return
  const damage = g.dreamDamage * (area && t.kind !== 'hero' ? 1 / 3 : 1)
  g.dreamDamage = 0
  if (t.hp) sim.itemDamage(h, t, damage, 'magic')
}

export function onHit(sim, h, t) {
  if (!mobile(t) || h.team === t.team) return
  dreamHit(sim, h, t, false)
  if (t.hp && h.gear.censerUntil > sim.time) sim.itemDamage(h, t, 20, 'magic')
}

export function cast(sim, h, slot) {
  if (slot !== 2 || !h.items.includes(3050) || h.gear.stormReady > sim.time) return
  h.gear.stormReady = sim.time + 45
  h.gear.storm = { waitUntil: sim.time + 5, pulses: 0 }
}

function stormTick(sim, h, storm) {
  if (!storm.pulses) {
    if (sim.time < storm.waitUntil && !sim.heroes.some(t => enemy(h, t) && near(h, t, 350))) return
    storm.next = sim.time
  }
  if (storm.next > sim.time + 1e-7) return
  storm.next += 0.25
  // The simulation rounds each damage packet to whole points.
  const amount = storm.pulses++ % 2 ? 7 : 8
  for (const t of sim.units) {
    if (t.kind === 'minion' || !enemy(h, t) || !near(h, t, 350)) continue
    sim.itemDamage(h, t, amount, 'magic')
    if (t.hp) sim.slow(t, 0.3, 0.25, h)
  }
  if (storm.pulses === 20) h.gear.storm = null
}

export function kill(sim, h, t) {
  if (!h.hp || t.kind !== 'hero' || !h.items.includes(3137) || h.gear.novaReady > sim.time) return
  if (!(t._hitBy.get(h.id) >= sim.time - 3)) return
  h.gear.novaReady = sim.time + 60
  h.gear.nova = { x: t.x, y: t.y, start: sim.time, heal: 100 + 0.2 * h.ap, healed: new Set() }
}

export function tick(sim, h) {
  const g = h.gear
  if (g.nova) {
    const wave = g.nova
    const elapsed = sim.time - wave.start
    for (const ally of sim.heroes) {
      if (ally.team !== h.team || !ally.hp || wave.healed.has(ally.id) || !near(ally, wave, Math.min(1.75, elapsed) * 700)) continue
      wave.healed.add(ally.id)
      sim.heal(h, ally, wave.heal)
    }
    if (elapsed >= 1.75 - 1e-7) g.nova = null
  }
  if (g.soulCharge && !h.items.includes(6620)) g.soulCharge = 0
  if (!h.hp) return
  if (g.fanfareUntil > sim.time && h.items.includes(2524)) fanfare(sim, h)
  if (g.storm) {
    if (h.items.includes(3050)) stormTick(sim, h, g.storm)
    else g.storm = null
  }
  if (g.blessingEnd && g.blessingEnd <= sim.time + 1e-7) {
    g.blessingEnd = 0
    g.blessingReady = sim.time + 18
    if (h.items.includes(3869)) {
      for (const t of sim.units) if (enemy(h, t) && near(h, t, 500)) sim.slow(t, 0.5, 1.5, h)
    }
  }
}

export function death(sim, h) {
  const g = h.gear
  g.storm = null
  g.censerUntil = g.rapidsUntil = g.dreamUntil = g.sleighUntil = g.blessingEnd = 0
  g.meleeAuraUntil = g.rangedAuraUntil = g.fanfareUntil = g.vulnerableUntil = 0
}
