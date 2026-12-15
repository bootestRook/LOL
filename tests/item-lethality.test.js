import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cooldown } from '../shared/data.js'
import { cast, death, execute, hit, kill, outgoing, stats, tick } from '../server/items/lethality.js'
import { hitWard, placeWard, scanWards, trinketState } from '../server/items/vision.js'

const attack = { kind: 'attack', type: 'physical' }
const spell = { kind: 'spell', type: 'magic', slot: 1 }

function hero(id, ...items) {
  return {
    id, team: id ? 1 : 0, type: 0, kind: 'hero', x: 60, y: 60, items,
    hp: 1000, maxHp: 1000, baseHp: 1000, atk: 160, baseAtk: 60, shield: 0,
    ranks: [1, 1, 1, 1], cd: [0, 0, 10, 0], gold: 0, abilityHaste: 0, now: 0,
    buffs: {}, gear: {}, gearCd: {}, gearStats: { lethality: 20 },
    _hitBy: new Map([[0, 0]]), ...trinketState(id),
  }
}

function bonuses(h, initial = {}) {
  const s = { atk: 0, hp: 0, atkPct: 0, move: 0, abilityHaste: 0, omnivamp: 0, ...initial }
  stats(h, s)
  return s
}

test('bonus HP converts into attack, missing health scales up to 70%, and haste uses bonus attack', () => {
  const h = hero(0, 2501, 2517)
  h.hp = 650
  let s = bonuses(h, { hp: 1000, atk: 75 })
  assert.equal(s.atk, 100)
  assert.equal(s.atkPct, 0.05)
  assert.equal(s.abilityHaste, 5 + 0.13 * 108)
  h.hp = 1
  h.type = 1
  s = bonuses(h, { hp: 1000, atk: 75 })
  assert.equal(s.atkPct, 0.1)
  assert.equal(s.abilityHaste, 5 + 0.1 * 116)
})

test('physical wounds, armor reduction and move speed obey damage type, stack limit and timers', () => {
  const h = hero(0, 3071), t = hero(1), sim = { time: 0 }
  for (const item of [3033, 3123, 6609]) {
    h.items[1] = item
    delete t.buffs.grievous
    hit(sim, h, t, 20, spell)
    assert.equal(t.buffs.grievous, undefined)
    hit(sim, h, t, 20, attack)
    assert.equal(t.buffs.grievous, 3)
    sim.time++
  }
  assert.equal(t.gear.armorShred, 0.18)
  outgoing(sim, h, t, 10, { kind: 'spell', type: 'physical' })
  outgoing(sim, h, t, 10, { kind: 'item', type: 'physical' })
  outgoing(sim, h, t, 10, attack)
  assert.equal(t.gear.armorShred, 0.24)
  assert.equal(bonuses(h).move, 20)
  h.type = 1
  assert.equal(bonuses(h).move, 10)
  for (; sim.time <= 6; sim.time++) hit(sim, h, t, 20, attack)
  assert.equal(t.gear.armorShred, 0.3)
  h.now = 8
  assert.equal(bonuses(h).move, 0)
  tick({ time: 12 }, t)
  assert.equal(t.gear.armorShred, 0)
})

test('bonus damage caps at 1500 bonus HP and venom cuts physical and universal shields once per 3s', () => {
  const h = hero(0, 3036, 6695), t = hero(1)
  t.shield = 200
  t.gear.barriers = [{ type: 'physical', amount: 80, decay: 20 }, { type: 'magic', amount: 80 }]
  t.maxHp += 500
  assert.equal(outgoing({ time: 0 }, h, t, 100, attack), 105)
  assert.equal(t.shield, 100)
  assert.deepEqual(t.gear.barriers, [{ type: 'physical', amount: 40, decay: 10 }, { type: 'magic', amount: 80 }])
  t.maxHp += 2000
  assert.equal(Math.round(outgoing({ time: 2 }, h, t, 100, spell)), 115)
  assert.equal(t.shield, 100)
  tick({ time: 3 }, t)
  assert.equal(t.gear.shieldCut, 0)
  h.type = 1
  outgoing({ time: 3 }, h, t, 10, attack)
  assert.equal(t.shield, 65)
})

test('execute requires damage below the threshold, preserves dummies, pays only the killer', () => {
  const h = hero(0, 6676), t = hero(1)
  t.hp = 60
  assert.equal(execute(h, t, 10), 10)
  assert.equal(execute(h, t, 11), 60)
  t.hp = 45
  assert.equal(execute(h, t, 0), 0)
  t.dummy = true
  assert.equal(execute(h, t, 1), 1)
  kill({ time: 1 }, h, t, true)
  assert.equal(h.gold, 0)
  kill({ time: 1 }, h, t, false)
  assert.equal(h.gold, 25)
})

test('recent takedowns refund total ultimate cooldown and grant temporary vamp and stacking AD', () => {
  const h = hero(0, 6696, 6697, 2517), t = hero(1)
  const total = cooldown(h, 2)
  h.cd[2] = total
  kill({ time: 3.05 }, h, t, true)
  assert.equal(h.cd[2], total)
  kill({ time: 3 }, h, t, true)
  assert.ok(Math.abs(h.cd[2] - total * 0.85) < 0.001)
  assert.equal(bonuses(h).atk, 18)
  assert.equal(bonuses(h).omnivamp, 0.15)
  h.now = 11
  assert.equal(bonuses(h).omnivamp, 0)
  death({}, h)
  assert.equal(bonuses(h).atk, 0)
  h.type = 1
  h.cd[2] = 0.1
  t._hitBy.set(0, 15)
  kill({ time: 16 }, h, t, false)
  assert.equal(h.cd[2], 0)
  assert.equal(bonuses(h).atk, 14)
  h.now = 106
  assert.equal(bonuses(h).atk, 0)
})

test('two independent hits against the same hero trigger once, with separate melee/ranged values', () => {
  for (const type of [0, 1]) {
    const h = hero(0, 6692), t = hero(1), other = hero(2)
    h.type = type
    const result = []
    const sim = {
      time: 0,
      shield: (unit, value, seconds) => result.push([value, seconds]),
      itemDamage: (src, target, value) => result.push(value),
    }
    cast(sim, h, spell.slot)
    hit(sim, h, t, 20, spell)
    hit(sim, h, other, 20, attack)
    sim.time = 1
    hit(sim, h, t, 20, spell)
    hit(sim, h, t, 10, { kind: 'item', type: 'magic' })
    assert.deepEqual(result, [])
    if (type) cast(sim, h, spell.slot)
    hit(sim, h, t, 20, type ? spell : attack)
    assert.equal(h.gearCd[6692], 6)
    hit(sim, h, other, 20, attack)
    assert.deepEqual(result, type ? [[95, 2], 50] : [[190, 2], 80])
  }
})

test('siege bonus applies only once, survives an extended wait and conserves its damage over three ticks', () => {
  const h = hero(0, 2520), t = hero(1)
  const events = [], tower = { kind: 'tower', hp: 4000, team: 1 }
  h.gearStats.lethality = 19
  const sim = {
    time: 0, after: (seconds, callback) => { events.push(seconds); callback() },
    itemDamage: (src, target, value, type) => events.push([value, type]),
  }
  hit(sim, h, t, 25, spell)
  hit(sim, h, t, 25, spell)
  assert.equal(h.gearCd[2520], 20)
  assert.deepEqual(events.pop(), [68.5, 'true'])
  kill(sim, h, t, true)
  sim.time = 100
  hit(sim, h, { kind: 'minion', team: 1 }, 25, attack)
  hit(sim, h, tower, 15, attack)
  hit(sim, h, tower, 15, attack)
  assert.deepEqual(events, [1, [258, 'true'], 2, [259, 'true'], 3, [258, 'true']])
})

test('unseen strike fires once after reveal, enemy stealth ward triggers an independent scan', () => {
  const h = hero(0, 3179), t = hero(1), events = []
  const sim = {
    time: 0, heroes: [h, t], visible: () => sim.time > 1, winner: null,
    byId: new Map([[0, h], [1, t]]), emit() {},
    itemDamage: (src, target, amount, type) => events.push([amount, type]),
  }
  tick(sim, h)
  sim.time = 1
  tick(sim, h)
  sim.time = 2
  placeWard(t, { id: 1, x: t.x, y: t.y, remaining: 90 })
  tick(sim, h)
  assert.equal(h.gear.blackoutUntil, 10)
  assert.equal(h.gearCd[3179], 90)
  scanWards(sim)
  assert.equal(t.ward.disabled, true)
  hitWard(sim, h, { owner: t, eye: t.ward })
  assert.equal(t.ward, null)
  hit(sim, h, t, 50, attack)
  hit(sim, h, t, 50, attack)
  assert.deepEqual(events, [[80, 'true']])
})
