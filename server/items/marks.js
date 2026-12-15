import { heroes } from '../../shared/data.js'
import { distSq, inside, mobile } from '../../shared/aim.js'
import { syncKiteButtons } from '../kite.js'
import { onHit as progressHit } from './progression.js'
import { onHit as supportHit } from './support.js'
import { onHit as cleave } from './actives.js'
import { leech } from './defense.js'

const ranged = (h) => !!heroes[h.type].projectileSpeed
const charged = (id) => id === 3087 || id === 3094 || id === 3095 || id === 6699

export function tick(sim, h, dt) {
  const { gear: g, items } = h
  if (g.skyHealth && g.skyExpiry <= sim.time) delete g.skyHealth
  if (!h.hp) return
  const charging = items.some(charged)
  const armored = items.includes(3742)
  if (!charging) g.charge = 0
  if (!armored) g.momentum = g.momentumTime = 0
  if (!charging && !armored) {
    delete g.lastStep
    return
  }
  const distance = g.lastStep ? Math.sqrt(distSq(g.lastStep, h)) : 0
  g.lastStep = { x: h.x, y: h.y }
  if (charging) g.charge = Math.min(100, (g.charge || 0) + distance * 125 / 24)
  if (armored && distance > 0) {
    g.momentumTime = (g.momentumTime || 0) + dt
    if (g.momentumTime >= 0.25) {
      g.momentumTime -= 0.25
      g.momentum = Math.min(100, (g.momentum || 0) + 7)
    }
  }
}

export function death(sim, h) {
  const g = h.gear
  g.charge = g.momentum = g.momentumTime = g.barrage = g.rageUntil = g.krakenUntil = 0
  g.lightUntil = g.darkUntil = g.plateUntil = g.wildUntil = g.lensUntil = 0
  g.phageUntil = g.razorUntil = g.voltaicUntil = 0
  delete g.lastStep
  delete g.skyHealth
}

export function stats(h, s) {
  const { gear: g, items, now } = h
  if (items.includes(2512)) {
    s.ultHaste += 30
    if (g.barrage && g.barrageUntil > now) s.attackSpeed += 0.5
  }
  if (items.includes(3073)) {
    s.ultHaste += 30
    if (g.plateUntil > now) {
      s.attackSpeed += ranged(h) ? 0.25 : 0.5
      s.movePct += ranged(h) ? 0.1 : 0.2
    }
  }
  if (items.includes(3032)) {
    s.crit += (g.wildCrit || 0) / 1000
    if (g.wildUntil > now) s.attackSpeed += 0.3
  }
  if (items.includes(3044) && g.phageUntil > now) s.move += ranged(h) ? 10 : 20
  if (items.includes(2523) && g.lensUntil > now) s.range += 100
  if (items.includes(3094) && g.charge === 100) s.range += Math.min(150, heroes[h.type].range * 125 * 0.35)
  if (items.includes(3095) && g.razorUntil > now) s.movePct += 0.45
  if (items.includes(6699) && g.voltaicUntil > now) s.lethality += ranged(h) ? 12 : 15
  if (items.includes(3124) && g.rageUntil > now) s.attackSpeed += 0.08 * g.rage
  if (items.includes(3302)) {
    if (g.lightUntil > now) {
      const resist = g.light * (h.level < 11 ? 6 : h.level < 14 ? 7 : 8)
      s.armor += resist
      s.mr += resist
    }
    if (g.darkUntil > now) {
      s.armorPen += 0.1 * g.dark
      s.magicPenPct += 0.1 * g.dark
    }
  }
  if (items.includes(3742)) s.move += (g.momentum || 0) / 5
  if (items.includes(6610) && g.skyHealth && g.skyExpiry > now)
    s.hp += g.skyHealth.reduce((total, hp) => total + hp, 0)
}

export function cast(sim, h, slot) {
  if (slot !== 2) return
  const g = h.gear
  if (h.items.includes(2512) && !h.gearCd[2512]) {
    g.barrage = 3
    g.barrageUntil = sim.time + 8
    h.gearCd[2512] = 45
  }
  if (h.items.includes(3073) && !h.gearCd[3073]) {
    g.plateUntil = sim.time + 8
    h.gearCd[3073] = 30
  }
}

export function kill(sim, h, t) {
  if (t.kind === 'hero' && h.items.includes(2523) && t._hitBy.get(h.id) >= sim.time - 3)
    h.gear.lensUntil = sim.time + 8
}

// A bolt or lightning jump delivers on-hit damage without firing a new attack.
// In particular it cannot start another chain or consume the primary target's charges.
export function onHit(sim, h, t, before, secondary = false) {
  const { gear: g, items } = h
  if (!mobile(t)) return cleave(sim, h, t, secondary)
  let physical = 0, magic = 0
  if (items.includes(1043)) physical += 15
  if (items.includes(3091)) magic += 45
  if (items.includes(3115)) magic += 15 + h.ap * 0.15
  if (items.includes(3124)) magic += 30
  if (items.includes(3153)) {
    const damage = before * (ranged(h) ? 0.06 : 0.09)
    physical += Math.max(15, t.kind === 'hero' ? damage : Math.min(100, damage))
    if (t.kind === 'hero' && !h.gearCd[3153]) {
      const hits = g.mistHits ??= {}
      const last = hits[t.id]
      const count = last?.until > sim.time ? last.count + 1 : 1
      hits[t.id] = { count, until: sim.time + 6 }
      if (count === 3) {
        h.gearCd[3153] = 15
        delete g.mistHits
        sim.slow(t, 0.3, 1, h)
      }
    }
  }
  if (items.includes(3302)) {
    magic += 30 + (h.atk - h.baseAtk + h.ap) * 0.1
    if (!secondary && t.kind === 'hero') {
      if (!(g.lightUntil > sim.time || g.darkUntil > sim.time)) g.nextDark = false
      const kind = g.nextDark ? 'dark' : 'light'
      g[kind] = g[kind + 'Until'] > sim.time ? Math.min(3, g[kind] + 1) : 1
      g[kind + 'Until'] = sim.time + 5
      g.nextDark = !g.nextDark
    }
  }
  if (items.includes(6672) && !secondary) {
    g.kraken = g.krakenUntil > sim.time ? (g.kraken + 1) % 3 : 1
    g.krakenUntil = sim.time + 4
    if (g.kraken === 0) {
      const base = 150 + 5 * Math.max(0, h.level - 8)
      physical += base * (ranged(h) ? 0.8 : 1) * (1 + 0.75 * (1 - before / t.maxHp))
    }
  }
  let dealt = 0
  if (physical) dealt += sim.itemDamage(h, t, physical, 'physical')
  if (magic) dealt += sim.itemDamage(h, t, magic, 'magic')
  if (dealt && h.lifesteal) leech(sim, h, dealt * h.lifesteal)
  progressHit(sim, h, t)
  supportHit(sim, h, t)
  cleave(sim, h, t, secondary)
}

function bolts(sim, h, t, crit) {
  const { maskDamage, items } = h
  const dx = t.x - h.x, dy = t.y - h.y
  const targets = sim.units.filter(u => u !== t && u.team !== h.team && mobile(u) && !u.untargetable &&
    (u.x - h.x) * dx + (u.y - h.y) * dy >= 0 && inside(u, h, h.range + 65 / 125) && sim.visible(h.team, u))
  targets.sort((a, b) => distSq(h, a) - distSq(h, b))
  const damage = h.atk * 0.6 * (crit ? 2 + h.gearStats.critDamage : 1)
  for (const u of targets.slice(0, 2)) {
    const life = u._life
    const flight = Math.sqrt(distSq(h, u)) / (2000 / 125)
    sim.emitAttack(h, u, flight)
    sim.after(flight, () => {
      if (!u.hp || u.untargetable || life !== u._life) return
      const before = u.hp
      const dealt = sim.itemDamage(h, u, damage, 'physical', maskDamage)
      if (h.items !== items) return
      if (h.lifesteal) leech(sim, h, dealt * h.lifesteal)
      onHit(sim, h, u, before, true)
    })
  }
}

// The phantom impact is scheduled from release. It can precede the main projectile.
export function launch(sim, h, t, ctx) {
  const { gear: g, items } = h
  if (items.includes(3044)) g.phageUntil = sim.time + 2
  if (items.includes(6675)) {
    for (const slot of [0, 1, 3]) {
      if (h.type === 8 && slot === 1) {
        h.swapRecharge *= 0.85
        syncKiteButtons(h)
        continue
      }
      h.cd[slot] *= 0.85
      if (h._tideCd) h._tideCd[slot] *= 0.85
    }
    if (h.recharge) h.recharge *= 0.85
  }
  if (items.includes(3032)) {
    g.wildCrit = Math.min(250, (g.wildCrit || 0) + (ranged(h) ? 2 : 4))
    if (t.kind === 'hero' && !h.gearCd[3032]) {
      h.gearCd[3032] = 30
      g.wildUntil = sim.time + 6
    }
  }
  if (items.includes(2512) && g.barrage && g.barrageUntil > sim.time && mobile(t)) {
    ctx.barrage = true
    g.barrage--
  }
  if (items.includes(3085) && ranged(h)) bolts(sim, h, t, ctx.crit)
  if (items.includes(3124)) {
    if (!(g.rageUntil > sim.time)) g.phantom = g.rage = 0
    g.rageUntil = sim.time + 4
    if (g.rage < 4) g.rage++
    else if (mobile(t) && ++g.phantom === 3) {
      g.phantom = 0
      const life = t._life
      sim.after(0.15, () => {
        if (h.items === items && t.hp && !t.untargetable && t._life === life) onHit(sim, h, t, t.hp)
      })
    }
  }
}

export function outgoing(sim, h, t, amount, ctx) {
  if (ctx.kind !== 'attack') return amount
  const { gear: g, items } = h
  if (t.kind === 'hero' && ctx.slot == null && items.includes(6610)) {
    const ready = g.skyReady ??= {}
    if (!(ready[t.id] > sim.time)) {
      ctx.sunder = true
      ready[t.id] = sim.time + 10
    }
  }
  if (ctx.sunder || ctx.barrage) {
    if (ctx.crit && ctx.barrage) ctx.barrageTrue = amount * 0.15
    if (!ctx.crit) {
      amount += (ctx.base ?? h.atk) * (0.8 * (2 + h.gearStats.critDamage) - 1)
      ctx.crit = true
    }
  }
  if (items.includes(2523)) amount *= 1 + 0.1 * Math.min(1, Math.sqrt(distSq(h, t)) / (500 / 125))
  return amount
}

function chain(sim, h, t) {
  const limit = h.level < 6 ? 4 : h.level < 10 ? 5 : h.level < 14 ? 6 : 7
  const struck = new Set()
  while (t && struck.size < limit) {
    const before = t.hp
    sim.itemDamage(h, t, t.kind === 'hero' ? 60 : 90, 'magic')
    if (struck.size) onHit(sim, h, t, before, true)
    struck.add(t)
    let nearest, best = (500 / 125) ** 2
    for (const u of sim.units) {
      if (!u.hp || u.untargetable || !mobile(u) || u.team === h.team || struck.has(u)) continue
      const d = distSq(u, t)
      if (d <= best) {
        nearest = u
        best = d
      }
    }
    t = nearest
  }
}

function discharge(sim, h, t, before) {
  const { gear: g, items } = h
  g.charge = 0
  if (items.includes(6699)) {
    g.voltaicUntil = sim.time + 4
    const damage = before * (ranged(h) ? 0.06 : 0.08)
    sim.itemDamage(h, t, t.kind === 'hero' ? damage : Math.min(200, damage), 'physical')
  }
  if (items.includes(3094)) sim.itemDamage(h, t, 40, 'magic')
  if (items.includes(3095)) {
    sim.itemDamage(h, t, 100, 'magic')
    g.razorUntil = sim.time + 1.5
  }
  if (items.includes(3087)) chain(sim, h, t)
}

export function hit(sim, h, t, dealt, ctx) {
  const { gear: g, items } = h
  if (ctx.kind === 'spell' && items.includes(6699) && t.kind === 'hero' && g.charge === 100)
    discharge(sim, h, t, ctx.before)
  if (ctx.kind !== 'attack') return
  if (items.includes(3032) && h.gearCd[3032])
    h.gearCd[3032] = Math.max(0, h.gearCd[3032] - (ctx.crit ? 2 : 1))
  if (ctx.sunder && h.hp) {
    const missing = h.maxHp - h.hp
    const heal = h.baseAtk * (ranged(h) ? 0.45 : 0.9) + missing * 0.04
    const overflow = sim.healAmount(h, h, heal) - missing
    sim.heal(h, h, heal)
    if (overflow > 0) {
      const stacks = g.skyHealth ??= []
      if (stacks.length === 5) stacks.shift()
      stacks.push(overflow)
      g.skyExpiry = sim.time + 8
      sim.refresh(h)
    }
  }
  if (ctx.barrageTrue) sim.itemDamage(h, t, ctx.barrageTrue, 'true')
  if (items.includes(3742) && g.momentum) {
    sim.itemDamage(h, t, g.momentum * (40 + h.baseAtk) / 100, 'physical')
    g.momentum = g.momentumTime = 0
  }
  if (items.some(charged)) {
    if (g.charge === 100) discharge(sim, h, t, ctx.before)
    else g.charge = Math.min(100, (g.charge || 0) + (items.includes(3087) ? 15 : 6))
  }
  onHit(sim, h, t, ctx.before)
  if (ctx.doubleHit && t.hp) onHit(sim, h, t, t.hp)
}
