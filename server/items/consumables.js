import { distSq } from '../../shared/aim.js'
import { map } from '../../shared/map.js'
import { isElixir, supportCharges } from '../../shared/shop.js'
import { ward, wardLocation } from '../../shared/vision.js'
import { itemWards, placeWard } from './vision.js'

export function drinkElixir(h, id) {
  if (h.level < 9 || !isElixir(id)) return false
  h.gear.elixir = id
  // A dose taken while dead starts at respawn. Later deaths don't stop the clock.
  h.gear.elixirUntil = h.now + 180 + (h.hp ? 0 : h.respawn)
  return true
}

export function useConsumable(sim, h, slot, point) {
  const id = h.items[slot]
  if (!h.stacks[slot] || h.gearCd[id] || h.airborne || h.stun || h.untargetable) return false
  if (id === 2003 || id === 2031) {
    if (!h.hp || h.hp >= h.maxHp) return false
    if (id === 2031 && distSq(h, map.spawns[h.team]) <= map.fountainRadius ** 2) return false
    // Consecutive doses extend the duration without multiplying the healing rate.
    const potion = h.gear.potions ??= {}
    const dose = potion[id] ??= { next: sim.time + 0.5, pulses: 0 }
    dose.pulses += id === 2003 ? 30 : 24
    h.gearCd[id] = 1
  } else if (id === 2055 || supportCharges[id]) {
    if (!h.hp || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return false
    const spot = wardLocation(h, point)
    if (id === 2055) {
      placeWard(h, { ...spot, id: 10 + h.id, control: true, radius: ward.radius, remaining: 86400 })
    } else {
      // Four IDs per seat suffice because placing a fourth replaces the oldest.
      const eyes = itemWards(h)
      let key = 20 + 4 * h.id
      while (eyes.some(eye => eye.id === key)) key++
      placeWard(h, { ...spot, id: key, support: true, radius: ward.radius, remaining: 150 })
    }
    h.gearCd[id] = 0.5
  } else if (!drinkElixir(h, id)) return false

  h.stacks[slot]--
  if (!h.stacks[slot] && id !== 2031 && !supportCharges[id]) {
    h.items.splice(slot, 1)
    h.stacks.splice(slot, 1)
  }
  return true
}

export function stats(h, s) {
  if (h.gear.elixir === 2138) {
    s.hp += 300
    s.tenacity += (1 - s.tenacity) * 0.25
    s.sizePct += 0.15
  } else if (h.gear.elixir === 2139) {
    s.ap += 50
    s.manaFlat += 3 // 15 mana per five seconds.
  } else if (h.gear.elixir === 2140) s.atk += 30
  if (h.gear.trailUntil > h.now) s.movePct += 0.15
}

export function hit(sim, h, t, dealt, ctx) {
  if (h.gear.elixir === 2140 && t.kind === 'hero' && ctx.type === 'physical') {
    sim.heal(h, h, dealt * 0.12)
  }
  if (h.gear.elixir !== 2139 || !t.hp) return
  if (t.kind === 'hero') {
    const ready = h.gear.sorceryReady ??= {}
    if (ready[t.id] > sim.time) return
    ready[t.id] = sim.time + 5
  } else if (t.kind !== 'tower' || (ctx.kind !== 'attack' && ctx.kind !== 'spell')) return
  sim.itemDamage(h, t, 25, 'true')
}

function leaveTrail(sim, h) {
  const path = h.gear.ironTrail ??= []
  const last = h.gear.trailStart ??= { x: h.x, y: h.y }
  if (distSq(last, h) >= 0.25) {
    path.push({ ...last, until: sim.time + 3 })
    last.x = h.x
    last.y = h.y
  }
  while (path.length && path[0].until <= sim.time) path.shift()
  for (const ally of sim.heroes) {
    if (ally !== h && ally.hp && ally.team === h.team && path.some(p => distSq(p, ally) <= 1)) {
      ally.gear.trailUntil = sim.time + 0.1
    }
  }
}

function restore(sim, h, id) {
  const potion = h.gear.potions[id]
  if (!potion) return
  while (potion.next <= sim.time && potion.pulses) {
    // Spread the remaining four points of the 100 HP dose over its 24 pulses.
    sim.heal(h, h, id === 2031 && potion.pulses % 6 === 1 ? 5 : 4)
    potion.next += 0.5
    potion.pulses--
  }
  if (!potion.pulses) delete h.gear.potions[id]
}

export function tick(sim, h, dt, inFountain) {
  const g = h.gear
  if (inFountain) {
    for (const [slot, id] of h.items.entries()) {
      if (id === 2031) h.stacks[slot] = 2
      if (supportCharges[id]) h.stacks[slot] = supportCharges[id]
    }
  }
  if (g.potions) {
    if (inFountain || !h.items.includes(2031)) delete g.potions[2031]
    if (h.hp) {
      restore(sim, h, 2003)
      restore(sim, h, 2031)
    }
    if (!h.hp || (!g.potions[2003] && !g.potions[2031])) delete g.potions
  }
  if (g.elixirUntil <= sim.time) {
    delete g.elixir
    delete g.elixirUntil
    delete g.sorceryReady
  }
  if (h.hp && g.elixir === 2138) leaveTrail(sim, h)
  else if (g.ironTrail) {
    delete g.ironTrail
    delete g.trailStart
  }
}
