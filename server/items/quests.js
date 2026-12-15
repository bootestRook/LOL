import { effectValue, smiteValue } from '../../shared/skill-values.js'
import { contact, distSq, mobile } from '../../shared/aim.js'
import { heroes, items } from '../../shared/data.js'
import { brushAt, map } from '../../shared/map.js'
import { upgradedBoots } from '../../shared/shop.js'
import { barrier } from './defense.js'

const companion = id => id >= 1101 && id <= 1103
const epic = t => t.type === 'titan' || t.type === 'dragon'
const ranged = h => !!heroes[h.type].projectileSpeed

function onLane(h, index) {
  const path = map.lanes[index]
  for (let i = 1; i < path.length; i++) {
    if (contact(h, path[i - 1], path[i], map.laneWidths[index] / 2) !== Infinity) return true
  }
  return false
}

function inBase(h) {
  return map.cores.some(c => distSq(c, h) <= 26 ** 2)
}

// Mid role is draft index 2, while the diagonal road has map index 1.
function midPoints(h, amount, lane = 1) {
  const points = h.midPoints ?? 0
  const gain = lane === 1 ? amount : amount * (0.25 + 0.75 * points / 1350)
  h.midPoints = Math.min(1350, points + gain)
  if (h.midPoints < 1350) return
  h.bootsUnlocked = true
  const slot = h.items.findIndex(id => upgradedBoots[id])
  if (slot >= 0) h.items[slot] = upgradedBoots[h.items[slot]]
  h._undo.length = 0
}

function tickMid(sim, h, dt) {
  if (sim.time < 65 || sim.time - h.gear.recalledAt < 12) return
  const mid = h.hp && !inBase(h) && onLane(h, 1)
  const bank = h.gear.roam ?? 0
  const full = mid ? dt : Math.min(bank, dt)
  h.gear.roam = mid && h.level >= 3 ? Math.min(60, bank + dt / 2) : mid ? bank : bank - full
  midPoints(h, full * 1.5 + (dt - full) / 3)
}

function partner(sim, h, range) {
  let best
  let distance = (range / 125) ** 2
  for (const u of sim.heroes) {
    if (u === h || !u.hp || u.team !== h.team) continue
    const d = distSq(h, u)
    if (d <= distance) {
      best = u
      distance = d
    }
  }
  return best
}

function supportIncome(h, gold) {
  h.gold += gold
  h.supportGold = Math.min(800, h.supportGold + gold)
}

function share(h) {
  h.gear.support.charges--
  const gold = h.items.includes(3865) ? 18 : 21
  supportIncome(h, h.level < 5 && !onLane(h, 2) ? Math.round(gold * 0.67) : gold)
}

// Called instead of the normal minion payout. Only one champion receives the
// minion's CS and full bounty, even with several eligible allies nearby.
export function sharedLastHit(sim, h, t) {
  if (!h.gear?.support?.charges) return false
  const ally = partner(sim, h, 1300)
  if (!ally) return false
  share(h)
  ally.cs++
  ally.gold += t.gold
  return true
}

function tickSupport(sim, h, dt) {
  const slot = h.items.findIndex(id => items[id].stats.goldPer10)
  if (slot < 0) {
    delete h.gear.support
    if (!h.supportDone) delete h.supportGold
    return
  }
  const id = h.items[slot]
  const state = h.gear.support ??= { charges: 0, next: Math.max(65, sim.time), gold: 0 }
  h.supportGold ??= id === 3865 ? 0 : id === 3866 ? 400 : 800
  if (sim.time < 65) return
  state.gold += dt * items[id].stats.goldPer10 / 10
  if (state.gold >= 1 - 1e-7) {
    const coins = Math.floor(state.gold + 1e-7)
    supportIncome(h, coins)
    state.gold -= coins
  }
  if (id > 3866) return
  if (sim.time >= state.next) {
    state.charges = Math.min(3, state.charges + 1)
    state.next = sim.time + 20
  }
  if (h.supportGold < (id === 3865 ? 400 : 800) || sim.time - h.fightLast < 5) return
  h.items[slot] = id + 1
  h.stacks[slot] = id === 3865 ? 3 : 4
  if (id === 3866) {
    h.supportDone = true
    state.charges = 0
  }
  h._undo.length = 0
}

export function smiteDamage(h) {
  return effectValue(h, smiteValue(h))
}

function petShield(sim, h) {
  barrier(sim, h, 1103, 200 + 20 * Math.max(0, h.level - 10), Infinity)
}

function gust(pet, time) {
  return pet.speed * Math.max(0, pet.until - time) / 1.5
}

function feed(sim, h, pet) {
  const used = Math.min(pet.bonus, h.jungleDone ? 2 : 1)
  pet.bonus -= used
  h.gold += used * 20
  if (h.jungleDone) {
    h.gold += 10
    sim.gainXp(h, 10)
  } else {
    h.jungleTreats = Math.min(35, h.jungleTreats + 1 + used)
    if (h.jungleTreats < 35) return
    h.jungleDone = true
    const slot = h.items.indexOf(pet.id)
    h.items.splice(slot, 1)
    h.stacks.splice(slot, 1)
    h._undo.length = 0
    pet.nextBonus = sim.time + 90
  }
  if (pet.id === 1101) pet.embers = 100
  if (pet.id === 1102) {
    pet.speed = 0.45
    pet.until = sim.time + 1.5
    pet.inBrush = brushAt(h.x, h.y) !== -1
  }
  if (pet.id === 1103) petShield(sim, h)
}

function restore(sim, h) {
  const level = sim.heroes.reduce((sum, u) => sum + u.level, 0) / sim.heroes.length
  const life = h._life
  sim.after(0.3, () => {
    if (!h.hp || h._life !== life) return
    sim.heal(h, h, (90 + 160 * (level - 1) / 17) * (1 - h.hp / h.maxHp))
    const mana = heroes[h.type].energy ? 15 : (19 + 4 * (level - 1)) * (1 + 1.25 * (1 - h.mana / h.maxMana))
    h.mana = Math.min(h.maxMana, h.mana + mana)
  })
}

// Each monster on this map represents a whole camp. The pet follows the
// currently engaged camp and never pulls another camp into combat.
function tickPet(sim, h, pet) {
  if (sim.time >= pet.nextBonus) {
    pet.bonus++
    pet.nextBonus += h.jungleDone ? 90 : 60
  }
  if (!h.hp) {
    pet.target = null
    return
  }
  if (h.jungleDone) {
    if (pet.id === 1101 && sim.time >= pet.nextEmber) {
      pet.embers = Math.min(100, pet.embers + 3)
      pet.nextEmber = sim.time + 0.5
    }
    if (pet.id === 1102) {
      const inside = brushAt(h.x, h.y) !== -1
      if (inside && !pet.inBrush) pet.speed = Math.max(0.3, gust(pet, sim.time))
      if (inside || pet.inBrush) pet.until = sim.time + 1.5
      pet.inBrush = inside
    }
    if (pet.id === 1103 && sim.time - h._combat >= 10 && sim.time >= pet.nextShield) {
      petShield(sim, h)
      pet.nextShield = sim.time + 10
    }
  }
  const t = pet.target
  if (!t?.hp || sim.time > pet.attackUntil || sim.time < pet.attackAt || distSq(t, h) > (650 / 125 + t.r) ** 2) return
  pet.attackAt = sim.time + 1
  const { armor, mr } = h.gearStats
  const damage = 20 + 130 * (h.level - 1) / 17 + 0.1 * (h.atk - h.baseAtk) + 0.16 * h.ap +
    0.25 * (armor + mr) + 0.04 * (h.maxHp - h.baseHp)
  sim.damage(h, t, epic(t) ? Math.min(damage, t.hp - 1) : damage, true, 0, { kind: 'pet', type: 'true' })
  sim.heal(h, h, 6 + 30 * (h.level - 1) / 17)
}

function burn(sim, h, center) {
  for (const u of sim.units) {
    if (!u.hp || u.team === h.team || !mobile(u) || distSq(center, u) > (250 / 125) ** 2) continue
    const life = u._life, perSecond = u.maxHp * 0.0125
    sim.slow(u, 0.3, 3, h)
    for (let i = 1; i <= 4; i++) {
      const amount = Math.round(perSecond * i) - Math.round(perSecond * (i - 1))
      sim.after(i, () => {
        if (u.hp && u._life === life) sim.itemDamage(h, u, amount, 'true')
      })
    }
  }
}

export function tick(sim, h, dt) {
  if (h.lane === 2 && !h.bootsUnlocked) tickMid(sim, h, dt)
  if (h.lane === 4 || h.gear.support) tickSupport(sim, h, dt)
  const id = h.jungleDone ? h.gear.jungle.id : h.items.find(companion)
  if (!id) {
    if (h.gear.jungle) {
      delete h.gear.jungle
      delete h.jungleTreats
    }
    return
  }
  if (h.gear.jungle?.id !== id) {
    h.gear.jungle = { id, bonus: 0, nextBonus: 150, nextEmber: 0, nextShield: 0, speed: 0, until: 0, attackAt: 0 }
    h.jungleTreats = 0
  }
  tickPet(sim, h, h.gear.jungle)
}

export function stats(h, s) {
  if (h.bootsUnlocked) {
    s.atk *= 1.08
    s.ap *= 1.08
  }
  const pet = h.gear.jungle
  if (!pet) return
  if (!inBase(h) && !onLane(h, 1) && !onLane(h, 0) && !onLane(h, 2)) {
    if (!heroes[h.type].energy) s.manaFlat += (h.maxMana - h.mana) * (8 + h.level * 0.615) / 500
    if (h.jungleDone) s.movePct += h.now - h._combat > 5 ? 0.08 : 0.04
  }
  if (pet.until > h.now) s.movePct += gust(pet, h.now)
}

export function outgoing(sim, h, t, amount, ctx) {
  if (h.gear.jungle && t.kind === 'monster' && !epic(t) && ctx.type !== 'true') return amount * 1.1
  return amount
}

export function incoming(sim, src, h, amount) {
  return h.gear.jungle && src.kind === 'monster' && !epic(src) ? amount * 0.5 : amount
}

export function hit(sim, h, t, dealt, ctx) {
  if (t.kind === 'hero' && h.lane === 2 && !h.bootsUnlocked && sim.time >= 65)
    midPoints(h, dealt * (ranged(h) ? 0.015 : 0.03))
  const pet = h.gear.jungle
  if (t.kind === 'monster' && t.hp && pet && ctx.kind !== 'pet') {
    pet.target = t
    pet.attackUntil = sim.time + 2
  }
  if (ctx.kind !== 'attack' && ctx.kind !== 'spell') return
  const support = h.gear.support
  if (support?.charges && ctx.kind === 'attack' && t.kind === 'minion' && t.hp &&
      t.hp <= t.maxHp * (ranged(h) ? 0.333 : 0.5) && partner(sim, h, 1300)) {
    // Test health after the triggering attack has resolved against armor.
    sim.itemDamage(h, t, t.hp + t.shield, 'true')
  }
  if (support?.charges && (t.kind === 'hero' || t.kind === 'tower') && partner(sim, h, 2000)) {
    if (ctx.kind === 'spell' && support.lastSpell === sim.time) return
    if (ctx.kind === 'spell') support.lastSpell = sim.time
    share(h)
  }
  if (pet?.embers === 100 && t.kind === 'hero' && dealt) {
    pet.embers = 0
    pet.nextEmber = sim.time + 0.5
    burn(sim, h, t)
  }
}

export function kill(sim, h, t, assist) {
  if (h.lane === 2 && !h.bootsUnlocked && sim.time >= 65) {
    if (t.kind === 'hero') midPoints(h, 25)
    if (t.kind === 'minion') midPoints(h, 2, t.lane)
    if (t.kind === 'tower') midPoints(h, 50, t.lane)
    if (epic(t)) midPoints(h, 30)
  }
  if (t.kind === 'monster' && h.gear.jungle && (!assist || epic(t))) {
    restore(sim, h)
    feed(sim, h, h.gear.jungle)
  }
}
