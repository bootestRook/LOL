import { heroes } from '../../shared/data.js'
import { contact, destination, distSq, inside, itemAims, itemTarget, mobile } from '../../shared/aim.js'
import { map } from '../../shared/map.js'
import { syncKiteButtons } from '../kite.js'
import { barrier, blockSpell, leech } from './defense.js'
import { aid as aidProgression } from './progression.js'
import { aid } from './support.js'

const ranged = h => !!heroes[h.type].projectileSpeed
const enemy = (h, u) => u.hp > 0 && u.team !== h.team && !u.untargetable && mobile(u)
const blocked = (sim, h, u) => u.kind === 'hero' && blockSpell(sim, h, u)
const near = (a, b, range) => distSq(a, b) <= (range / 125) ** 2
const byLevel = (h, min, max) => min + (max - min) * (h.level - 1) / 17
const validPoint = p => Number.isFinite(p?.x) && Number.isFinite(p?.y)
const empowerment = (h, s) => 0.15 + (heroes[h.type].energy ? 0 : s.mana * 0.00005)

function releaseVow(sim, h) {
  const target = sim.byId.get(h.gear.vow)
  if (target) delete target.gear.protector
  delete h.gear.vow
}

function protector(sim, target) {
  if (target.gear?.protector == null) return
  const h = sim.byId.get(target.gear.protector)
  if (h.hp && h.items.includes(3109) && distSq(h, target) <= itemAims[3109].range ** 2) return h
}

// Split the raw hit so that each champion uses their own resistances. A
// protector cannot be protected, which also rules out transfer cycles.
export function redirect(sim, src, target, amount, ctx) {
  if (ctx.type === 'true') return amount
  const h = protector(sim, target)
  if (!h || h.hp <= h.maxHp * 0.3 || h.untargetable) return amount
  sim.damage(src, h, amount * 0.14, false, 0, { kind: 'transfer', type: ctx.type })
  return amount * 0.86
}

function cleanse(h) {
  h.stun = h.root = h._slow = h._slowTime = h._fixedSlow = h.tideSlow = 0
}

function resetAttack(h) {
  h._swing = null
  h.attackCd = h._attackOvershoot = 0
}

function stasis(sim, h) {
  h.untargetable = 2.5
  h._input.casts.clear()
  if (h._swing) resetAttack(h)
  for (const s of sim.structures) {
    if (s._focus === h.id) s._focus = null
    if (s.target === h.id) s.target = s._last = null
  }
}

function intervene(sim, h, point) {
  const center = { x: point.x, y: point.y }
  sim.reveal(h.team, center, itemAims[3107].radius, 2.5)
  sim.after(2.5, () => {
    for (const u of sim.units) {
      if (!u.hp || u.untargetable || !mobile(u) || distSq(u, center) > itemAims[3107].radius ** 2) continue
      if (u.team !== h.team && (u.kind !== 'hero' || blocked(sim, h, u))) continue
      const factor = u._interventionUntil > sim.time ? 0.5 : 1
      u._interventionUntil = sim.time + 8
      if (u.team === h.team) sim.heal(h, u, byLevel(u, 150, 350) * factor)
      else sim.itemDamage(h, u, u.maxHp * 0.1 * factor, 'true')
    }
  })
}

function protect(sim, h) {
  for (const u of sim.heroes) {
    if (u.team !== h.team || !u.hp || !near(u, h, 850)) continue
    const shield = (290 + 7 * Math.max(0, u.level - 8)) * (u.gear.locketUntil > sim.time ? 0.25 : 1)
    const layer = barrier(sim, u, 3190, shield, 2.5, undefined, h)
    u.gear.locketUntil = sim.time + 20
    if (layer && u !== h) {
      aid(sim, h, u, layer.amount, 'shield', layer)
      layer.amount = Math.round(layer.amount)
      if (h.items.includes(2530)) aidProgression(sim, h, u)
    }
  }
}

// A dash collides with the terrain. Each of the seven rays can explode
// separately, but the dash and all explosions share one hit per enemy.
function rush(sim, h, point) {
  const origin = { x: h.x, y: h.y }
  const end = destination(h, itemAims[3152], point.x - h.x, point.y - h.y)
  const damage = 135 + 0.15 * h.ap
  const hit = new Set()
  function strike(u) {
    if (hit.has(u.id)) return
    hit.add(u.id)
    if (!blocked(sim, h, u)) sim.itemDamage(h, u, damage, 'magic')
  }
  h.angle = Math.atan2(point.y - h.y, point.x - h.x)
  Object.assign(h, end)
  resetAttack(h)
  for (const u of sim.units) {
    if (enemy(h, u) && contact(u, origin, end, 85 / 125) !== Infinity) strike(u)
  }
  for (let i = -3; i <= 3; i++) {
    const angle = h.angle + i * Math.PI / 18
    const dx = Math.cos(angle), dy = Math.sin(angle)
    const at = d => ({ x: end.x + dx * d, y: end.y + dy * d })
    const limit = at(1050 / 125)
    let stop = Infinity
    for (const wall of map.walls) stop = Math.min(stop, contact(wall, end, limit, 0))
    const fly = (d, speed) => {
      const next = Math.min(1050 / 125, d + speed * 0.05 / 125)
      const start = at(d), finish = at(next)
      let impact = stop <= next ? stop : Infinity
      for (const u of sim.units) {
        if (enemy(h, u)) impact = Math.min(impact, d + contact(u, start, finish, 75 / 125))
      }
      if (impact !== Infinity) {
        const center = at(impact)
        for (const u of sim.units) if (enemy(h, u) && inside(u, center, 185 / 125)) strike(u)
      } else if (next < 1050 / 125) sim.after(0.05, () => fly(next, Math.min(2000, speed + 500)))
    }
    sim.after(0.05, () => fly(0, 250))
  }
}

function sweep(sim, h, id) {
  const center = { x: h.x + 0.8 * Math.cos(h.angle), y: h.y + 0.8 * Math.sin(h.angle) }
  const amount = (id === 3077 ? 0.75 : 0.8) * h.atk
  let hits = 0, dealt = 0
  for (const u of sim.units) {
    if (!enemy(h, u) || !near(u, center, 450) || blocked(sim, h, u)) continue
    dealt += sim.itemDamage(h, u, amount)
    if (u.kind === 'hero') hits++
    if (id === 6631) sim.slow(u, 0.35, 3, h)
  }
  if (id === 3074) leech(sim, h, dealt * h.lifesteal)
  if (id === 6631 && hits) {
    h.buffs.stride = 3
    h.gear.stride = 0.35 * hits
    sim.refresh(h)
  }
}

// Item cooldowns are indexed by item ID, so a sale cannot reset them.
const cooldown = {
  2065: 75, 2420: 0, 2522: 60, 3074: 10, 3077: 10, 3107: 90, 3109: 60,
  3139: 90, 3140: 90, 3142: 45, 3143: 90, 3146: 60, 3152: 50, 3157: 120,
  3190: 90, 3222: 120, 3748: 10, 6631: 15, 6698: 10,
}

export function useActive(sim, h, slot, point) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= h.items.length) return false
  const id = h.items[slot]
  if (cooldown[id] == null || h.gearCd[id] || h.airborne || h.untargetable || (!h.hp && id !== 3107)) return false
  if ((h.stun || h._windup || h._dash || h._castLock) && id !== 3139 && id !== 3140) return false
  switch (id) {
    case 2065:
      for (const u of sim.heroes) if (u.team === h.team && u.hp && near(u, h, 1000)) sim.haste(u, 0.3, 4)
      break
    case 2420:
    case 3157:
      if (id === 2420) {
        if (h.brokenArmguard) return false
        h.items[slot] = 2421
        h.brokenArmguard = true
      }
      stasis(sim, h)
      break
    case 2522:
      h.buffs.actualizer = 8
      sim.refresh(h)
      break
    case 3107:
      if (!validPoint(point) || distSq(h, point) > itemAims[3107].range ** 2 || point.x < 0 || point.y < 0 ||
          point.x > map.size || point.y > map.size) return false
      intervene(sim, h, point)
      break
    case 3109:
    case 3146:
    case 3222: {
      if (!validPoint(point)) return false
      const t = itemTarget(sim.heroes, h, id, point, u => sim.visible(h.team, u))
      if (!t) return false
      if (id === 3109) {
        if (h.gear.protector != null || t.gear.protector != null || t.gear.vow != null) return false
        releaseVow(sim, h)
        h.gear.vow = t.id
        t.gear.protector = h.id
      } else if (id === 3146) {
        if (!blocked(sim, h, t)) {
          sim.itemDamage(h, t, byLevel(h, 175, 253) + 0.3 * h.ap, 'magic')
          sim.slow(t, 0.25, 1.5, h)
        }
      } else {
        cleanse(t)
        sim.heal(h, t, byLevel(t, 100, 250))
      }
      break
    }
    case 3139:
    case 3140:
      cleanse(h)
      if (id === 3139) sim.haste(h, 0.5, 2)
      break
    case 3142: {
      const duration = ranged(h) ? 4 : 6
      h.buffs.ghost = Math.max(h.buffs.ghost || 0, duration)
      sim.haste(h, ranged(h) ? 0.15 : 0.2, duration)
      break
    }
    case 3143:
      for (const u of sim.units) {
        if (enemy(h, u) && near(h, u, 500) && !blocked(sim, h, u)) sim.slow(u, 0.7, 2, h)
      }
      break
    case 3152:
      if (h.root || !validPoint(point) || distSq(h, point) < 1e-8 || !Number.isFinite(distSq(h, point))) return false
      rush(sim, h, point)
      break
    case 3190:
      protect(sim, h)
      break
    case 3748:
      if (h.buffs.titanic) return false
      h.buffs.titanic = 10
      resetAttack(h)
      break
    case 3074:
    case 3077:
    case 6631:
    case 6698: {
      const def = heroes[h.type], life = h._life
      h._castLock = Math.round(20 * def.windup * h.interval / def.interval) / 20
      sim.after(h._castLock, () => {
        if (h.hp && h._life === life) sweep(sim, h, id)
      })
      break
    }
  }
  if (id !== 3748 && cooldown[id]) h.gearCd[id] = cooldown[id]
  h.recall = 0
  h._undo.length = 0
  return true
}

export function stats(h, s) {
  if (h.items.includes(3142) && h.now - h.fightLast >= 3) s.move += ranged(h) ? 10 : 20
  if (h.buffs.stride) s.movePct += h.gear.stride * (h.buffs.stride / 3)
  if (h.buffs.actualizer) s.healPower += empowerment(h, s)
}

export function outgoing(sim, h, t, amount, ctx) {
  return h.buffs.actualizer && ctx.kind === 'spell' ? amount * (1 + empowerment(h, h.gearStats)) : amount
}

export function tick(sim, h, dt) {
  if (h.gear.vow != null && !h.items.includes(3109)) releaseVow(sim, h)
  if (h.buffs.titanic && (!h.hp || !h.items.includes(3748))) delete h.buffs.titanic
  if (!h.hp) {
    delete h.buffs.stride
    delete h.buffs.actualizer
  }
  if (h.buffs.actualizer) {
    for (const i of [0, 1, 3]) {
      if (h.type === 8 && i === 1) {
        // Only the background recharge can be accelerated, never the flight.
        if (h.swapRecharge) h.swapRecharge = Math.max(1e-7, h.swapRecharge - 0.3 * dt)
        syncKiteButtons(h)
        continue
      }
      h.cd[i] = Math.max(0, h.cd[i] - 0.3 * dt)
      if (h._tideCd) h._tideCd[i] = Math.max(0, h._tideCd[i] - 0.3 * dt)
    }
    // tickArtisan pays out a charge when the last positive fraction expires.
    if (h.recharge) h.recharge = Math.max(1e-7, h.recharge - 0.3 * dt)
  }
}

function titanic(sim, h, target, secondary) {
  const empowered = !secondary && h.buffs.titanic
  if (empowered) {
    delete h.buffs.titanic
    h.gearCd[3748] = cooldown[3748]
  }
  const hp = h.maxHp * (ranged(h) ? 0.5 : 1)
  const dealt = sim.itemDamage(h, target, hp * (empowered ? 0.04 : 0.01))
  if (!mobile(target)) return
  if (h.lifesteal) leech(sim, h, dealt * h.lifesteal)
  const angle = Math.atan2(target.y - h.y, target.x - h.x)
  const dx = Math.cos(angle), dy = Math.sin(angle)
  for (const u of sim.units) {
    if (u === target || !enemy(h, u) || !inside(u, target, 450 / 125)) continue
    const x = u.x - target.x, y = u.y - target.y
    const along = x * dx + y * dy
    if (along < 0 || Math.abs(x * dy - y * dx) > along * 0.7 + u.r) continue
    sim.itemDamage(h, u, hp * (empowered ? 0.09 : 0.03))
  }
}

export function hit(sim, h, t, dealt) {
  if (t.kind === 'hero' && dealt > 0) {
    const guard = protector(sim, h)
    if (guard) sim.heal(guard, guard, dealt * 0.12)
  }
}

export function onHit(sim, h, t, secondary) {
  if (h.items.includes(3748)) return titanic(sim, h, t, secondary)
  if (!mobile(t) || !(h.items.includes(3077) || h.items.includes(3074) ||
      h.items.includes(6631) || h.items.includes(6698))) return
  const damage = (ranged(h) ? 0.2 : 0.4) * h.atk
  let total = 0
  for (const u of sim.units) {
    if (u !== t && enemy(h, u) && near(u, t, 350)) total += sim.itemDamage(h, u, damage)
  }
  if (total && h.items.includes(3074)) leech(sim, h, total * h.lifesteal)
}
