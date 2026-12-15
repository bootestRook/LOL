import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { cast } from '../server/abilities.js'
import { canLearn, cooldown, heroes, kiteCapacity, kiteWeaveCd, manaCost, skillFor } from '../shared/data.js'
import { effectValue, kite } from '../shared/skill-values.js'
import { blocked, map } from '../shared/map.js'
import { skillTip } from '../client/skill-tip.js'

const [q, e, r, w] = heroes[8].skills
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected)
const physical = (raw, u) => Math.round(raw * 100 / (100 + u.armor))

function duel(dummy = false) {
  const sim = new Simulation([{ hero: 8 }, null, null, null, null, { hero: 0, dummy }])
  const [h, foe] = sim.heroes
  while (h.level < 6) sim.gainXp(h, h.nextXp)
  for (const learn of [0, 3, 2]) sim.input(h.id, { learn })
  Object.assign(h, { x: 70, y: 75, angle: 0 })
  Object.assign(foe, { x: 73, y: 75 })
  const run = n => { for (let i = 0; i < n; i++) sim.tick() }
  const use = (slot, dx = 0, dy = 0) => cast(sim, h, slot, dx, dy, false)
  const state = () => sim.snapshot(0).units.find(u => u.id === h.id)
  return { sim, h, foe, run, use, state }
}

test('the first point unlocks a source of paper and the unranked swap can be queued behind it', () => {
  const sim = new Simulation([{ hero: 8 }])
  const [h] = sim.heroes
  assert.equal(canLearn(h, 1), false)
  sim.input(0, { learn: 0 })
  sim.input(0, { cast: { skill: 0, x: 1, y: 0 } })
  sim.input(0, { cast: { skill: 1, x: 0, y: 0 } })
  for (let i = 0; i < 5; i++) sim.tick()
  assert.equal(h.ranks[1], 0)
  assert.equal(h.swaps, 0)
  assert.ok(h.kite && h.swapRecharge)
})

test('either basic skill creates a two-second moving copy; recasts do not extend its life', () => {
  for (const slot of [0, 3]) {
    const { h, foe, use, run } = duel()
    foe.x += 6
    assert.equal(use(1), false)
    assert.ok(use(slot, 2))
    assert.equal(h.kiteTime, 2)
    const start = { ...h.kite }
    h.y += 1
    run(10)
    close(h.kite.y, start.y - 1)
    assert.ok(use(3 - slot, 1))
    close(h.kiteTime, 1.5)
    run(30)
    assert.equal(h.kite, null)
    assert.equal(use(1), false)
    assert.equal(h.swaps, 2)
  }
})

test('Q and W refresh together, cooldown scales by level and the field halves it', () => {
  const { sim, h, foe, use } = duel()
  h.cd[3] = 4
  assert.ok(use(0, 4))
  assert.ok(foe._slow && h.kiteEmpower)
  assert.deepEqual([h.cd[0], h.cd[3]], [0, 0])
  close(h.weaveCd, 5 - 5 / 17)
  assert.ok(use(0, -2))
  assert.equal(h.cd[0], q.cd)
  assert.equal(sim.events.filter(ev => ev.kind === 'weave').length, 1)
  assert.ok(use(2, 2))
  assert.equal(h.weaveCd, 0)
  assert.equal(h.cd[0], q.cd)
  assert.ok(use(3))
  close(h.weaveCd, (5 - 5 / 17) / 2)
  assert.deepEqual([h.cd[0], h.cd[3]], [0, 0])
  assert.equal(kiteWeaveCd({ level: 1 }), 5)
  assert.equal(kiteWeaveCd({ level: 18, kiteField: {} }), 2)
})

test('a previous basic attack and a later paper-only hit on the same life can complete the pair', () => {
  for (const expired of [false, true]) {
    const { h, foe, use, sim, state, run } = duel()
    foe.x = 71.5
    sim.input(0, { target: foe.id, attack: true })
    run(5)
    sim.input(0, { stop: true })
    assert.deepEqual(state().kiteMarks, [{ id: foe.id, sources: 1 }])
    if (expired) run(81)
    Object.assign(foe, { x: h.x, y: h.y + 4 })
    h.angle = 0
    h.cd[0] = 5
    assert.ok(use(3))
    assert.equal(!!h.weaveCd, !expired)
    assert.equal(h.cd[0] === 0, !expired)
    assert.deepEqual(state().kiteMarks, expired ? [{ id: foe.id, sources: 2 }] : [])
  }
})

test('separate enemies never combine marks; a blocked cast cannot add marks, heal or recharge', () => {
  const { sim, h, foe, use, state, run } = duel()
  Object.assign(foe, { x: 70, y: 72 })
  const other = sim.add({ kind: 'minion', team: 1, x: 70, y: 79, hp: 300, armor: 0, r: 0.35 })
  assert.ok(use(3))
  assert.equal(h.weaveCd, 0)
  assert.deepEqual(state().kiteMarks, [{ id: foe.id, sources: 1 }, { id: other.id, sources: 2 }])
  other.hp = 0
  assert.ok(use(2, 0, -4))
  assert.ok(use(1))
  run(8)
  foe.items = [3814]
  foe.stacks = [1]
  sim.refresh(foe)
  const before = foe.hp
  h.cd[3] = 0
  h.hp = 200
  assert.ok(use(3))
  assert.ok(foe.gearCd[3814] > 0)
  assert.deepEqual([foe.hp, h.hp, h.swaps, h.weaveCd, h.kiteShards], [before, 200, 1, 0, 255])
})

test('W applies diminishing healing per body, ignores allies, buildings and untargetable enemies', () => {
  const { h, use, sim } = duel()
  const units = [0, 1, 1].map((team, i) => sim.add({
    kind: 'minion', team, x: 72, y: 75 + i / 2, hp: 300, armor: 0, r: 0.35, untargetable: i === 2,
  }))
  const tower = Object.assign(sim.cores[1], { locked: false, x: 72, y: 75 })
  h.hp = 200
  assert.ok(use(3))
  const echo = 0.4 + 0.4 * 1.1 / (r.radius * 2)
  assert.equal(h.hp, 200 + Math.round(effectValue(h, kite.W.heal) * 1.25 * (1 + echo)))
  assert.equal(h._haste, 0.5)
  assert.equal(units[0].hp, 300)
  assert.ok(units[1].hp < 300)
  assert.equal(units[2].hp, 300)
  assert.equal(tower.hp, tower.maxHp)
  assert.equal(h.cd[3], 0)
  assert.equal(w.haste, h._haste)
})

test('a single field allows more swaps than its capacity, including at zero stock and while weave is cooling', () => {
  const { sim, h, foe, use, run, state } = duel(true)
  assert.ok(use(2, 4))
  assert.deepEqual(h.kiteField, { x: 72, y: 75 })
  assert.equal(foe.x, 72)
  assert.equal(foe.root, 1)
  assert.equal(foe.hp, foe.maxHp)
  assert.equal(h.swaps, 2)
  assert.equal(skillFor(h, 2).name, e.name)
  assert.equal(manaCost(h, 2), 0)
  assert.match(skillTip(state(), 2, true), /牵丝/)
  for (let i = 0; i < 7; i++) {
    const to = h.kite.x
    const mana = h.mana
    assert.ok(use(i % 2 ? 2 : 1))
    assert.equal(h.mana, mana)
    assert.ok(h.cd[2] === h.cd[1] && h.cd[1] > 0)
    assert.equal(use(1), false)
    run(9)
    close(h.x, to)
    assert.equal(h.swaps, i === 0 ? 1 : 0)
    if (i === 0) continue
    assert.equal(use(1), false)
    assert.equal(use(2), false)
    assert.ok(h.kite && h.kiteField && h.recast[2])
    if (i === 1 || i === 2) assert.ok(use(3))
    else {
      sim.input(0, { attack: true, target: foe.id })
      for (let n = 0; n < 40 && !h.swaps; n++) run(1)
      sim.input(0, { stop: true })
      assert.ok(sim.events.some(ev => ev.kind === 'attack' && ev.target === foe.id))
    }
    assert.equal(h.swaps, 1)
    assert.deepEqual([h.cd[1], h.cd[2]], [0, 0])
  }
  assert.equal(sim.events.filter(ev => ev.kind === 'kiteShard').length, 1)
  assert.equal(h.kiteShards.toString(2).split('1').length - 1, 2)
})

test('normal and field stock persist across folds, R does not fill them, natural recharge continues', () => {
  const { h, use, run, foe } = duel()
  foe.x = 89
  assert.equal(h.ranks[1], 0)
  assert.ok(use(3))
  assert.ok(use(1))
  run(9)
  assert.ok(use(1))
  run(31)
  assert.equal(h.kite, null)
  assert.equal(h.swaps, 0)
  assert.ok(use(2, 4))
  assert.equal(h.swaps, 0)
  h.x = h.kiteField.x + r.radius + 0.05
  run(1)
  assert.equal(h.kiteField, null)
  close(h.cd[2], r.cd - 0.05)
  run(158)
  assert.equal(h.swaps, 0)
  run(1)
  assert.equal(h.swaps, 1)
  run(200)
  assert.equal(h.swaps, 2)
  assert.equal(h.swapRecharge, 0)
})

test('a single hit is sufficient to refill without a weave; summons and fragments do not recurse', () => {
  const { sim, h, foe, use, run } = duel(true)
  assert.ok(use(2, 6))
  run(22)
  assert.ok(use(1))
  run(9)
  assert.ok(use(2))
  run(9)
  Object.assign(foe, { x: h.x + 1, y: h.y })
  assert.ok(use(3))
  assert.equal(h.weaveCd, 0)
  assert.equal(h.swaps, 1)
  assert.equal(sim.events.filter(ev => ev.kind === 'kiteShard').length, 1)
  assert.ok(use(4, 0, 1))
  assert.equal(h.swaps, 1)
  assert.equal(sim.events.filter(ev => ev.kind === 'kite').length, 1)
  assert.ok(h.kiteField)
})

test('a paper-only basic attack does not pull the owner into melee, and can recharge before the body marks', () => {
  const { sim, h, foe, use, run, state } = duel()
  assert.ok(use(2, 6))
  assert.ok(use(1))
  run(22)
  Object.assign(foe, { x: 76.5, y: 75 })
  const hp = foe.hp
  assert.equal(h.swaps, 1)
  sim.input(0, { attack: true, target: foe.id })
  run(5)
  close(h.x, 70)
  assert.ok(foe.hp < hp)
  assert.equal(h.swaps, 2)
  assert.equal(h.weaveCd, 0)
  assert.deepEqual(state().kiteMarks, [{ id: foe.id, sources: 2 }])
  assert.ok(use(1))
  run(9)
  assert.ok(use(3))
  assert.ok(h.weaveCd && !h.cd[3])
})

test('R heals every half second and reduces ordinary damage, exit spends the remaining fragments on heroes first', () => {
  const { sim, h, foe, use, run } = duel(true)
  const other = sim.add({ kind: 'minion', type: 'melee', team: 1, x: 73, y: 77, hp: 300, armor: 0, r: 0.35, stun: 15 })
  assert.ok(use(2, 4))
  const before = h.hp
  sim.damage(foe, h, 100)
  assert.equal(before - h.hp, physical(90, h))
  run(9)
  const hp = h.hp
  run(1)
  close(h.hp - hp, effectValue(h, kite.R.heal))
  h.weaveCd = 1
  h.x = 78
  run(1)
  const shards = sim.events.filter(e => e.kind === 'kiteShard')
  assert.equal(shards.length, 8)
  assert.ok(shards.every(s => s.target === foe.id))
  assert.equal(other.hp, 300)
  assert.equal(h.weaveCd, 0)
  assert.equal(h.recast[2], 0)
  assert.equal(skillFor(h, 2), r)
  close(h.cd[2], cooldown(h, 2) - 0.55)
})

test('a field expires at ten seconds and stale swap input never casts a new ultimate', () => {
  const { sim, h, use, run, foe } = duel()
  foe.x = 95
  assert.ok(use(2, 4))
  run(199)
  assert.ok(h.kiteField)
  h._castLock = 0.1
  sim.input(0, { cast: { skill: 2, second: true, x: 0, y: 0 } })
  assert.ok(h._input.casts.has(2))
  run(1)
  assert.equal(h.kite, null)
  assert.equal(h.kiteField, null)
  assert.equal(h._input.casts.size, 0)
  close(h.cd[2], r.cd - 10)
})

test('flight respects roots and resolves walls safely, including interruption by another skill', () => {
  const { h, use, run, foe } = duel()
  foe.x = 90
  Object.assign(h, { x: 45.5, y: 92.75 })
  assert.ok(use(2, 4))
  h.root = 1
  for (const i of [0, 1, 2]) assert.equal(use(i, 1), false)
  h.root = 0
  assert.ok(use(1))
  run(2)
  assert.ok(use(3))
  assert.ok(!blocked(h.x, h.y))
  assert.equal(h._kiteFlight, null)
  assert.equal(h.swaps, 1)
})

test('the paper scout can see in its own brush and retreat without giving away its hidden owner', () => {
  const { h, foe, use, sim } = duel()
  const { x, y, r: radius } = map.brush[12]
  const edge = radius / Math.SQRT2
  Object.assign(h, { x: x + edge + 0.4, y: y + edge, angle: Math.PI / 2 })
  Object.assign(foe, { x: x + edge - 0.3, y: y + edge })
  assert.ok(!sim.visible(0, foe))
  assert.ok(use(3))
  assert.ok(sim.visible(0, foe))
  Object.assign(foe, { x: x + 4, y: y + 1 })
  sim.events = []
  assert.ok(use(1))
  for (let i = 0; i < 4; i++) sim.tick()
  const other = sim.snapshot(1).units.find(u => u.id === h.id)
  assert.ok(other.hidden && other.kite)
  assert.deepEqual([other.x, other.kiteAxis, other.kiteMarks], [-1, undefined, undefined])
  assert.ok(!sim.snapshot(1).events.some(ev => ev.kind === 'cast'))
})

test('training refills and death clean up motion, marks, timers and the field without resetting the ultimate on death', () => {
  for (const refill of [true, false]) {
    const { h, use, sim, foe } = duel(true)
    assert.ok(use(0, 4))
    assert.ok(use(2, -2))
    assert.ok(use(1))
    if (refill) sim.input(0, { refill: true })
    else sim.damage(foe, h, 5000, true)
    assert.deepEqual([h.kite, h.kiteField, h._kiteFlight, h.recast[2], h.weaveCd, h.kiteEmpower], [null, null, null, 0, 0, 0])
    assert.equal(h._kiteMarks.size, 0)
    assert.equal(h.cd[2], refill ? 0 : r.cd)
    if (refill) assert.equal(h.swaps, kiteCapacity(h))
  }
})
