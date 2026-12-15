import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { cast } from '../server/abilities.js'
import { heroes } from '../shared/data.js'
import { baseStats } from '../shared/hero-stats.js'
import * as growth from '../server/items/progression.js'

function match(...items) {
  const h = {
    id: 0, kind: 'hero', team: 0, type: 0, x: 0, y: 0,
    hp: 250, maxHp: 1000, mana: 800, maxMana: 1000,
    level: 1, nextXp: 280, gold: 0, items, gear: {}, gearCd: {}, _undo: [1], now: 0,
  }
  const foe = { ...h, id: 1, team: 1 }
  const sim = {
    time: 0,
    heroes: [h, foe],
    refresh() {},
    gainXp(u, amount) { assert.equal(amount, u.nextXp); u.level++ },
    heal(src, t, amount) { t.hp += amount },
    shield(t, amount, duration) { t.shield = amount; t.duration = duration },
    itemDamage(src, t, amount) { t.hp -= amount },
  }
  function advance(dt) {
    sim.time += dt
    h.now = sim.time
    growth.tick(sim, h, dt)
  }
  advance(0)
  function bonuses(mana = 0) {
    const s = { hp: 0, ap: 0, atk: 0, mana, movePct: 0, regenFlat: 0, manaFlat: 0, healPower: 0 }
    growth.stats(h, s)
    return s
  }
  return { sim, h, foe, advance, bonuses }
}

const spell = { kind: 'spell', slot: 1 }

test('a real spell cast updates the inventory counter without changing the slot quantity', () => {
  const sim = new Simulation([{ hero: 0 }, null, null, null, null, { hero: 1 }])
  const [h, foe] = sim.heroes
  h.ranks[1] = 1
  sim.input(h.id, { buy: 3070 })
  for (let i = 0; i <= 160; i++) sim.tick()
  Object.assign(h, { x: 60, y: 60 })
  Object.assign(foe, { x: 61, y: 60 })
  assert.equal(cast(sim, h, 1), true)
  const view = sim.snapshot(h.team).units.find(u => u.id === h.id)
  assert.deepEqual(view.progress, [6])
  assert.deepEqual(view.stacks, [1])
  assert.equal(h.maxMana, heroes[h.type].mana + 240 + 6)
})

test('starter regen and resource conversion respect duration, damage source and energy', () => {
  const { sim, h, foe, advance, bonuses } = match(1054)
  assert.equal(bonuses().regenFlat, 0.8)
  growth.hurt(sim, foe, h, 50, { kind: 'attack' })
  assert.equal(bonuses().regenFlat, 5.8)
  advance(8)
  assert.equal(bonuses().regenFlat, 0.8)
  h.type = 1
  growth.hurt(sim, foe, h, 50, { kind: 'attack' })
  assert.equal(bonuses().regenFlat, 4.55)
  h.items = [1056]
  assert.equal(bonuses().manaFlat, 1)
  growth.hit(sim, h, foe, 20, spell)
  assert.equal(bonuses().manaFlat, 2)
  h.type = 6
  assert.equal(bonuses().regenFlat, 0.9)
  advance(5)
  assert.equal(bonuses().regenFlat, 0.45)
})

test('farming pays once on the 100th minion, glory transfers through the recipe', () => {
  const { sim, h, foe, bonuses } = match(1083, 1082, 1120)
  const minion = { kind: 'minion', hp: 20 }
  assert.equal(growth.counter(h, 1083), 100)
  growth.onHit(sim, h, minion)
  assert.deepEqual([minion.hp, h.hp], [15, 253])
  for (let i = 0; i < 105; i++) growth.kill(sim, h, minion, false)
  assert.equal(h.gold, 450)
  assert.equal(growth.counter(h, 1083), null)
  growth.kill(sim, h, foe, true)
  growth.kill(sim, h, foe, false)
  assert.equal(bonuses().ap, 12)
  h.items[1] = 3041
  assert.equal(bonuses().ap, 15)
  assert.equal(growth.counter(h, 3041), 3)
  for (let i = 0; i < 10; i++) growth.kill(sim, h, foe, false)
  assert.equal(bonuses().ap, 125)
  assert.equal(bonuses().movePct, 0.1)
  growth.death(sim, h)
  assert.equal(bonuses().ap, 75)
  growth.death(sim, h)
  assert.equal(bonuses().movePct, 0)
})

test('mana charges replenish every 8s, respect the cap and count each spell once', () => {
  const { sim, h, foe, advance, bonuses } = match(3070)
  advance(40)
  growth.onHit(sim, h, foe)
  assert.equal(bonuses().mana, 0)
  for (let i = 0; i < 6; i++) {
    growth.cast(sim, h, 1, 20)
    growth.hit(sim, h, foe, 60, spell)
    growth.hit(sim, h, foe, 60, spell)
  }
  assert.equal(bonuses().mana, 24)
  advance(8)
  h.items = [3003]
  growth.cast(sim, h, 1, 10)
  growth.aid(sim, h, { kind: 'hero', id: 3, team: 0 })
  growth.hit(sim, h, foe, 20, spell)
  assert.equal(bonuses().mana, 34)
  assert.equal(growth.counter(h, 3003), 34)
  h.gear.progression.pool = 356
  advance(8)
  growth.cast(sim, h, 1, 20)
  growth.hit(sim, h, foe, 60, spell)
  assert.deepEqual(h.items, [3040])
  assert.equal(growth.counter(h, 3040), null)
  assert.equal(bonuses(1000).ap, 20)
  assert.equal(bonuses(1000).mana, 1000)
  assert.equal(h._undo.length, 0)
})

test('each completed mana recipe transforms, including a fully stacked component', () => {
  for (const [base, upgraded] of [[3004, 3042], [3119, 3121], [2526, 2530], [3003, 3040]]) {
    const { sim, h, foe, advance } = match(1001, 3070)
    h.gear.progression.pool = 360
    h.items[1] = base
    advance(0.05)
    assert.deepEqual(h.items, [1001, upgraded])
    h.items.push(3070)
    advance(0.05)
    advance(8)
    growth.cast(sim, h, 1, 20)
    growth.hit(sim, h, foe, 10, spell)
    assert.equal(h.gear.progression.pool, 6)
  }
})

test('attack mana, shock lockout, control shield and ally healing use distinct targets', () => {
  const { sim, h, foe, advance, bonuses } = match(3004)
  h.level = 12
  advance(8)
  growth.onHit(sim, h, foe)
  assert.equal(bonuses().mana, 6)
  assert.equal(bonuses(500).atk, (baseStats(h.type, h.level).mana + 506) * 0.02)
  h.items = [3042, 3121, 2530]
  assert.equal(bonuses(3000).atk, (baseStats(h.type, h.level).mana + 3000) * 0.02)
  assert.equal(bonuses(3000).hp, 450)
  assert.equal(bonuses(3000).healPower, 0.15)
  growth.cast(sim, h, 1, 10)
  growth.hit(sim, h, foe, 10, spell)
  growth.hit(sim, h, foe, 10, spell)
  growth.onHit(sim, h, foe)
  assert.equal(foe.hp, 198)
  h.type = 1
  growth.control(sim, h, foe, false)
  assert.equal(h.shield, undefined)
  sim.heroes.push({ ...foe, id: 2 })
  growth.control(sim, h, foe, true)
  assert.deepEqual([h.shield, h.duration, h.gearCd[3121]], [136 * 1.8, 3, 8])
  const ally = { ...h, id: 3, fightLast: sim.time }
  sim.heroes.push(ally, { ...ally, id: 4, hp: 500 })
  growth.aid(sim, h, ally)
  advance(0.05)
  advance(0.05)
  assert.equal(ally.hp, 258)
  advance(1)
  assert.equal(ally.hp, 266)
  advance(2)
  assert.equal(ally.hp, 266)
})

test('time-based growth levels once, the chapter restores mana gradually, conversion uses raw damage', () => {
  const { sim, h, foe, advance, bonuses } = match(6657, 3802)
  growth.level(sim, h)
  advance(1.5)
  assert.equal(h.mana, 900)
  advance(1.5)
  assert.equal(h.mana, 1000)
  h.mana = 500
  growth.hurt(sim, foe, h, 50, { raw: 100 })
  assert.equal(h.mana, 510)
  growth.cast(sim, h, 2, 120)
  assert.equal(h.hp, 270)
  advance(597)
  advance(60)
  assert.deepEqual([bonuses().hp, bonuses().mana, bonuses().ap, h.level], [100, 300, 30, 2])
  h.items = []
  advance(0.05)
  assert.deepEqual([bonuses().hp, bonuses().mana, bonuses().ap], [0, 0, 0])
})
