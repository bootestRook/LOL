import '../tools/testing/guard.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { drinkElixir, hit, stats, tick, useConsumable } from '../server/items/consumables.js'
import { itemWards, trinketState, tickTrinket } from '../server/items/vision.js'
import { map } from '../shared/map.js'
import { ward } from '../shared/vision.js'

function setup(items, stacks) {
  const h = {
    id: 0, team: 0, x: 60, y: 60, level: 9, hp: 100, maxHp: 1000,
    items, stacks, gear: {}, gearCd: {}, now: 0, ...trinketState(0),
  }
  const sim = {
    time: 0, heroes: [h],
    heal(_, t, amount) { t.hp = Math.min(t.maxHp, t.hp + Math.round(amount)) },
    itemDamage(src, t, amount, type) {
      assert.equal(type, 'true')
      t.hp -= amount
      hit(sim, src, t, amount, { kind: 'item', type })
    },
  }
  function advance(dt, fountain = false) {
    h.now = sim.time += dt
    for (const key in h.gearCd) h.gearCd[key] = Math.max(0, h.gearCd[key] - dt)
    tick(sim, h, dt, fountain)
  }
  return { sim, h, advance }
}

test('healing potions queue without stacking their rate and keep neighbouring slots aligned', () => {
  const { sim, h, advance } = setup([2003, 2055], [2, 2])
  assert.ok(useConsumable(sim, h, 0))
  assert.deepEqual(h.stacks, [1, 2])
  assert.equal(useConsumable(sim, h, 0), false)
  advance(0.5)
  assert.equal(h.hp, 104)
  advance(0.5)
  assert.ok(useConsumable(sim, h, 0))
  assert.deepEqual(h.items, [2055])
  assert.deepEqual(h.stacks, [2])
  advance(14)
  assert.equal(h.hp, 220)
  advance(15)
  assert.equal(h.hp, 340)
  assert.equal(h.gear.potions, undefined)
})

test('a refillable dose restores precisely 100, keeps the empty bottle and refills at spawn', () => {
  const { sim, h, advance } = setup([2031], [2])
  h.hp = h.maxHp
  assert.equal(useConsumable(sim, h, 0), false)
  h.hp = 100
  assert.ok(useConsumable(sim, h, 0))
  for (let i = 0; i < 240; i++) advance(0.05)
  assert.equal(h.hp, 200)
  assert.ok(useConsumable(sim, h, 0))
  assert.deepEqual(h.stacks, [0])
  assert.deepEqual(h.items, [2031])
  advance(1)
  assert.equal(useConsumable(sim, h, 0), false)
  Object.assign(h, map.spawns[h.team])
  advance(1, true)
  assert.deepEqual(h.stacks, [2])
  assert.equal(h.gear.potions, undefined)
  assert.equal(useConsumable(sim, h, 0), false)
})

test('only one elixir applies and a dose taken while dead starts counting at respawn', () => {
  const { sim, h, advance } = setup([2138, 2140], [1, 1])
  h.level = 8
  assert.equal(useConsumable(sim, h, 0), false)
  h.level++
  assert.ok(useConsumable(sim, h, 0))
  const ally = { id: 1, x: 60, y: 60, hp: 100, team: 0, gear: {} }
  const enemy = { ...ally, team: 1, gear: {} }
  sim.heroes.push(ally, enemy)
  advance(0.1)
  h.x += 2
  advance(0.1)
  const panel = { hp: 0, sizePct: 0, tenacity: 0 }
  stats(h, panel)
  assert.deepEqual(panel, { hp: 300, sizePct: 0.15, tenacity: 0.25 })
  assert.ok(ally.gear.trailUntil > sim.time)
  assert.equal(enemy.gear.trailUntil, undefined)
  h.hp = 0
  h.respawn = 10
  assert.ok(useConsumable(sim, h, 0))
  advance(10)
  h.hp = 100
  const next = { atk: 0, hp: 0 }
  stats(h, next)
  assert.deepEqual(next, { atk: 30, hp: 0 })
  for (const [kind, type] of [['minion', 'physical'], ['hero', 'magic'], ['hero', 'physical']]) {
    hit(sim, h, { kind }, 100, { kind: 'attack', type })
  }
  assert.equal(h.hp, 112)
  advance(179.9)
  assert.equal(h.gear.elixir, 2140)
  advance(0.2)
  assert.equal(h.gear.elixir, undefined)
})

test('sorcery tracks its cooldown per champion, with no cooldown or proc recursion on towers', () => {
  const { sim, h, advance } = setup([], [])
  assert.ok(drinkElixir(h, 2139))
  const s = { ap: 0, manaFlat: 0 }
  stats(h, s)
  assert.deepEqual(s, { ap: 50, manaFlat: 3 })
  const targets = ['hero', 'hero', 'tower', 'minion'].map((kind, id) => ({ kind, id, hp: 100 }))
  for (const t of targets) {
    hit(sim, h, t, 0, { kind: 'spell' })
    hit(sim, h, t, 100, { kind: 'attack' })
  }
  assert.deepEqual(targets.map(t => t.hp), [75, 75, 50, 100])
  advance(5)
  hit(sim, h, targets[0], 100, { kind: 'attack' })
  assert.equal(targets[0].hp, 50)
})

test('support wards and a single control ward coexist, use real charges and reject invalid points', () => {
  const { sim, h, advance } = setup([3867, 2055], [4, 2])
  const ground = { x: 62, y: 60 }
  assert.equal(useConsumable(sim, h, 1, { x: NaN, y: 60 }), false)
  assert.ok(useConsumable(sim, h, 1, ground))
  assert.equal(h.controlWard.x, 62)
  assert.equal(useConsumable(sim, h, 1, ground), false)
  for (let i = 0; i < 4; i++) {
    assert.ok(useConsumable(sim, h, 0, { x: 61 + i, y: 60 }))
    advance(0.5)
  }
  const wards = itemWards(h).filter(w => w.support)
  assert.equal(wards.length, 3)
  assert.equal(new Set(wards.map(w => w.id)).size, 3)
  assert.ok(wards.every(w => w.remaining === 150 && w.radius === ward.radius))
  assert.equal(useConsumable(sim, h, 0, ground), false)
  assert.ok(useConsumable(sim, h, 1, { x: 61, y: 60 }))
  assert.equal(h.controlWard.x, 61)
  assert.deepEqual(h.items, [3867])
  assert.deepEqual(h.stacks, [0])
  advance(1, true)
  assert.deepEqual(h.stacks, [4])
  tickTrinket(sim, h, 150)
  assert.deepEqual(itemWards(h), [h.controlWard])
})
