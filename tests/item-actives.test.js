import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { items, manaCost } from '../shared/data.js'
import { Simulation } from '../server/simulation.js'
import { hit, onHit, outgoing, redirect, stats, tick, useActive } from '../server/items/actives.js'
import { shields, tick as tickDefense } from '../server/items/defense.js'

test('each equipment active is purchasable and usable through match inputs and the slot snapshot', () => {
  const ids = [2065, 2420, 2522, 3074, 3077, 3107, 3109, 3139, 3140, 3142, 3143,
    3146, 3152, 3157, 3190, 3222, 3748, 6631, 6698]
  for (const id of ids) {
    const seats = Array(10).fill(null)
    for (const n of [0, 1, 5]) seats[n] = { hero: 0, bot: false, name: String(n) }
    const sim = new Simulation(seats)
    const [h, ally, enemy] = sim.heroes
    h.gold = 5000
    sim.input(0, { buy: id })
    sim.tick()
    assert.equal(h.gold, 5000 - items[id].cost)
    Object.assign(h, { x: 75, y: 75, angle: 0 })
    Object.assign(ally, { x: 73, y: 75, hp: 500 })
    Object.assign(enemy, { x: 77, y: 75 })
    if (id === 3140 || id === 3139) h.stun = 2
    const { x, y } = id === 3109 || id === 3222 ? ally : enemy
    sim.input(0, { useItem: { slot: 0, x, y } })
    sim.tick()
    const view = sim.snapshot(0).units.find(u => u.id === 0)
    assert.equal(view.items[0], id === 2420 ? 2421 : id)
    if (id === 2420) assert.equal(view.untargetable, 2.5)
    else if (id === 3748) {
      sim.input(0, { attack: true, target: 5 })
      for (let i = 0; i < 6; i++) sim.tick()
      assert.ok(h.gearCd[id] > 0)
    } else assert.ok(view.gearCd[id] > 0, items[id].name)
    if (id === 3109) {
      enemy.buffs.exhaust = 3
      const taken = sim.damage(enemy, ally, 500)
      const transferred = h.maxHp - h.hp
      // Check each split against an independent hit. Each target uses its
      // own resistance, and source-side reductions apply exactly once.
      delete ally.gear.protector
      ally.hp = ally.maxHp
      assert.equal(taken, sim.damage(enemy, ally, 430))
      assert.equal(transferred, sim.damage(enemy, h, 70))
    }
  }
})

function arena(...items) {
  function hero(id, x) {
    return {
      id, team: id < 5 ? 0 : 1, kind: 'hero', type: 0, x, y: 75, r: 0.6, angle: 0, level: 1,
      hp: 1000, maxHp: 1000, items: [], gear: {}, gearCd: {}, buffs: {}, _undo: [{}], _input: { casts: new Map() },
      now: 0, fightLast: -100, atk: 100, ap: 100, lifesteal: 0.1, interval: 0.89, ranks: [1, 1, 1, 1],
    }
  }
  const h = hero(0, 75), ally = hero(1, 72), a = hero(5, 77), b = hero(6, 79)
  h.items = items
  const queue = []
  const units = [h, ally, a, b]
  const sim = {
    time: 0, heroes: units, units, structures: [], byId: new Map(units.map(u => [u.id, u])),
    visible: (team, u) => !u.hidden,
    after(delay, run) { queue.push({ at: sim.time + delay, run }) },
    refresh(u) {
      u.gearStats = { mana: 300, healPower: 0, movePct: 0, move: 0 }
      stats(u, u.gearStats)
    },
    haste(u, amount, duration) { u.haste = [amount, duration] },
    slow(u, amount, duration) { u.slow = [amount, duration] },
    reveal(team, center, radius, duration) { sim.sight = [team, center, radius, duration] },
    shieldAmount: (src, u, amount) => amount,
    heal(src, u, amount) { u.hp = Math.min(u.maxHp, u.hp + Math.round(amount)) },
    damage(src, u, amount, trueDamage, penetration, ctx) {
      assert.equal(ctx.kind, 'transfer')
      u.hp -= Math.round(amount)
    },
    itemDamage(src, u, amount, type = 'physical') {
      const value = Math.round(redirect(sim, src, u, amount, { type }))
      u.hp -= value
      hit(sim, src, u, value)
      return value
    },
  }
  function advance(seconds) {
    const end = sim.time + seconds
    while (queue.length && queue.sort((a, b) => a.at - b.at)[0].at <= end) {
      const event = queue.shift()
      sim.time = event.at
      event.run()
    }
    sim.time = h.now = end
  }
  return { sim, h, ally, a, b, advance }
}

test('targeted actives reject illegal slots, invalid coordinates, allies, hidden enemies and distant enemies', () => {
  const { sim, h, ally, a, b } = arena(3146, 2421)
  for (const slot of [-1, 0.5, 1, 6]) assert.equal(useActive(sim, h, slot, a), false)
  b.x = 81
  a.hidden = true
  for (const p of [null, { x: NaN, y: 0 }, h, ally, a, b]) assert.equal(useActive(sim, h, 0, p), false)
  assert.equal(h._undo.length, 1)
  a.hidden = false
  assert.ok(useActive(sim, h, 0, a))
  assert.equal(h._undo.length, 0)
  assert.equal(a.hp, 795)
  assert.deepEqual(a.slow, [0.25, 1.5])
  assert.equal(h.gearCd[3146], 60)
  assert.equal(useActive(sim, h, 0, a), false)
})

test('stasis drops tower focus and interrupts a pending attack, the armguard breaks permanently', () => {
  for (const id of [2420, 3157]) {
    const { sim, h } = arena(id)
    sim.structures.push({ target: h.id, _focus: h.id })
    h._swing = {}
    assert.ok(useActive(sim, h, 0))
    assert.equal(sim.structures[0]._focus, null)
    assert.equal(h._swing, null)
    assert.equal(h.untargetable, 2.5)
    if (id === 3157) assert.equal(h.gearCd[id], 120)
    else {
      assert.equal(h.items[0], 2421)
      assert.ok(h.brokenArmguard)
      h.untargetable = 0
      assert.equal(useActive(sim, h, 0), false)
    }
  }
})

test('cleanses preserve airborne and damage debuffs, allied heal uses the recipient level', () => {
  for (const id of [3139, 3140, 3222]) {
    const { sim, h, ally } = arena(id)
    const t = id === 3222 ? ally : h
    Object.assign(t, { stun: 2, root: 1, _slow: 1, airborne: 0.5, level: 18, hp: 100 })
    t.buffs.ignite = 3
    if (h === t) {
      assert.equal(useActive(sim, h, 0, t), false)
      h.airborne = 0
    }
    assert.ok(useActive(sim, h, 0, t))
    assert.deepEqual([t.stun, t.root, t._slow, t.airborne, t.buffs.ignite], [0, 0, 0, id === 3222 ? 0.5 : 0, 3])
    if (id === 3222) assert.equal(t.hp, 350)
    if (id === 3139) assert.deepEqual(h.haste, [0.5, 2])
  }
})

test('damage transfer protects only one partner in range, ignores true damage, and cannot create a cycle', () => {
  const { sim, h, ally, a } = arena(3109)
  ally.items = [3109]
  assert.ok(useActive(sim, h, 0, ally))
  assert.equal(useActive(sim, ally, 0, h), false)
  assert.equal(sim.itemDamage(a, ally, 100, 'magic'), 86)
  assert.equal(h.hp, 986)
  sim.itemDamage(ally, a, 100)
  assert.equal(h.hp, 998)
  assert.equal(sim.itemDamage(a, ally, 100, 'true'), 100)
  h.hp = 300
  assert.equal(sim.itemDamage(a, ally, 100), 100)
  h.hp = 500
  ally.x = 60
  assert.equal(sim.itemDamage(a, ally, 100), 100)
  h.items = []
  tick(sim, h, 0.05)
  assert.equal(ally.gear.protector, undefined)
})

test('ground intervention can be cast while dead and resolves on a fixed area after 2.5 seconds', () => {
  const { sim, h, ally, a, b, advance } = arena(3107)
  h.hp = 0
  ally.hp = 500
  assert.equal(useActive(sim, h, 0, { x: 120, y: 75 }), false)
  assert.ok(useActive(sim, h, 0, h))
  h.x = 45
  b.x = 82
  advance(2.45)
  assert.equal(ally.hp, 500)
  advance(0.05)
  assert.deepEqual([ally.hp, a.hp, b.hp], [650, 900, 1000])
})

test('team shield decays independently and is quartered on receiving it again within 20 seconds', () => {
  const { sim, h, ally, a, advance } = arena(3190)
  ally.level = 18
  assert.ok(useActive(sim, h, 0))
  assert.deepEqual([shields(h), shields(ally), shields(a)], [290, 360, 0])
  advance(1.25)
  tickDefense(sim, ally)
  assert.equal(shields(ally), 180)
  advance(1.25)
  tickDefense(sim, ally)
  assert.equal(shields(ally), 0)
  ally.items = [3190]
  assert.ok(useActive(sim, ally, 0))
  assert.equal(shields(ally), 90)
})

test('a single ally can benefit from a chained, augmented shield while an enemy spell shield blocks an active', () => {
  const { sim, h, ally, a } = arena(3190, 6617, 2530, 3146)
  ally.level = 18
  assert.ok(useActive(sim, h, 0))
  assert.equal(shields(ally), 486)
  assert.equal(h.gear.progression.helped[ally.id], 3)
  a.items = [3102]
  assert.ok(useActive(sim, h, 3, a))
  assert.equal(a.hp, a.maxHp)
  assert.equal(a.slow, undefined)
  assert.equal(a.gearCd[3102], 40)
})

test('empowerment doubles mana costs, boosts spells and accelerates only the basic slots', () => {
  const { sim, h, a } = arena(2522)
  const cost = manaCost(h, 0)
  assert.ok(useActive(sim, h, 0))
  assert.equal(manaCost(h, 0), 2 * cost)
  assert.equal(h.gearStats.healPower, 0.165)
  assert.equal(outgoing(sim, h, a, 200, { kind: 'spell' }), 233)
  assert.equal(outgoing(sim, h, a, 200, { kind: 'attack' }), 200)
  h.cd = Array(6).fill(5)
  tick(sim, h, 1)
  assert.deepEqual(h.cd, [4.7, 4.7, 5, 4.7, 5, 5])
})

test('dash and overlapping missiles hit an enemy at most once, never while rooted', () => {
  const { sim, h, a, b, advance } = arena(3152)
  h.root = 1
  assert.equal(useActive(sim, h, 0, b), false)
  h.root = 0
  assert.ok(useActive(sim, h, 0, b))
  assert.equal(h.x, 77.2)
  assert.equal(a.hp, 850)
  advance(1)
  assert.deepEqual([a.hp, b.hp], [850, 850])
})

test('cleaves separate the primary target from splash and use a windup before active damage', () => {
  for (const id of [3074, 3077, 6631, 6698]) {
    const { sim, h, a, b, advance } = arena(id)
    h.hp = 500
    onHit(sim, h, a)
    assert.deepEqual([a.hp, b.hp], [1000, 960])
    assert.ok(useActive(sim, h, 0))
    assert.equal(a.hp, 1000)
    advance(0.2)
    assert.equal(a.hp, id === 3077 ? 925 : 920)
    if (id === 3074) assert.equal(h.hp, 520)
    if (id === 6631) {
      assert.deepEqual(a.slow, [0.35, 3])
      assert.equal(h.gearStats.movePct, 0.7)
    }
  }
})

test('a secondary bolt preserves empowered cleave for the next primary hit and its directional cone', () => {
  const { sim, h, a, b } = arena(3748)
  h.attackCd = 1
  assert.ok(useActive(sim, h, 0))
  assert.equal(h.attackCd, 0)
  onHit(sim, h, b, true)
  assert.deepEqual([a.hp, b.hp], [1000, 990])
  onHit(sim, h, a)
  assert.deepEqual([a.hp, b.hp], [960, 900])
  assert.equal(h.gearCd[3748], 10)
})

test('team movement, out-of-combat movement and nearby slow respect team, attack type and range', () => {
  const { sim, h, ally, a, b } = arena(2065, 3142, 3143)
  h.type = 1
  b.x = 82
  assert.ok(useActive(sim, h, 0))
  assert.deepEqual(ally.haste, [0.3, 4])
  assert.equal(a.haste, undefined)
  assert.ok(useActive(sim, h, 1))
  assert.deepEqual(h.haste, [0.15, 4])
  sim.refresh(h)
  assert.equal(h.gearStats.move, 10)
  h.fightLast = 0
  sim.refresh(h)
  assert.equal(h.gearStats.move, 0)
  assert.ok(useActive(sim, h, 2))
  assert.deepEqual(a.slow, [0.7, 2])
  assert.equal(b.slow, undefined)
})
