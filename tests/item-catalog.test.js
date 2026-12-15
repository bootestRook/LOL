import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { catalog } from '../shared/itemCatalog.js'
import { cooldown, heroes, items } from '../shared/data.js'
import { Simulation } from '../server/simulation.js'

test('every item has a unique ID, name, original icon and readable description', () => {
  assert.equal(catalog.length, 213)
  assert.equal(Object.keys(items).length, catalog.length)
  assert.equal(new Set(catalog.map(it => it.name)).size, catalog.length)
  assert.equal(catalog.filter(it => it.hidden).length, 7)
  assert.equal(catalog.filter(it => it.trinket).length, 3)
  const pictures = new Set()
  for (const { id, name, desc, passive, from, into, cost, sell } of Object.values(items)) {
    assert.ok(name && (desc || passive), id)
    assert.doesNotMatch(desc, /undefined|NaN/, name)
    assert.ok(Number.isInteger(cost) && cost >= from.reduce((sum, key) => sum + items[key].cost, 0), name)
    assert.ok(Number.isInteger(sell) && sell >= 0 && sell <= cost, name)
    assert.ok(from.every(key => items[key].into.includes(id)), name)
    assert.equal(new Set(into).size, into.length)
    const picture = readFileSync(new URL('../public/art/i' + id + '.webp', import.meta.url))
    assert.equal(picture.toString('ascii', 8, 12), 'WEBP', name)
    pictures.add(createHash('sha256').update(picture).digest('hex'))
  }
  assert.equal(pictures.size, catalog.length)
})

test('the mage recipe consumes all five parts and grants additional haste only to immobilizing spells', () => {
  const sim = new Simulation([{ hero: 2 }])
  const [h] = sim.heroes
  const base = { manaRegen: h.manaRegen, atk: h.atk, maxHp: h.maxHp }
  h.gold = 2400
  for (const buy of [1052, 1052, 1004, 2022, 1052, 4005]) {
    sim.input(h.id, { buy })
    sim.tick()
  }
  assert.deepEqual(h.items, [4005])
  assert.equal(h.gold, 0)
  assert.equal(h.atk, base.atk)
  assert.equal(h.maxHp, base.maxHp)
  assert.equal(h.ap, 60)
  assert.equal(h.manaRegen, base.manaRegen * 2.5)
  const panel = sim.snapshot(0).units[0]
  for (const actor of [h, panel]) {
    for (const [key, haste] of [15, 35, 35, 15].entries())
      assert.equal(cooldown(actor, key), heroes[2].skills[key].cd * 100 / (100 + haste))
  }
  sim.input(h.id, { undo: true })
  sim.tick()
  assert.deepEqual(h.items, [1052, 1052, 1004, 2022, 1052])
  assert.equal(h.gold, 750)
})

test('all equipment forms yield finite combat stats for a ranged mage and an energy user', () => {
  for (const hero of [2, 6]) {
    for (const it of catalog) {
      if (it.trinket) continue
      const sim = new Simulation([{ hero, lane: 4 }, null, null, null, null, { hero: 0 }])
      const [h, enemy] = sim.heroes
      Object.assign(h, { level: 12, items: [it.id], stacks: [1], x: 75, y: 75 })
      Object.assign(enemy, { x: 76, y: 75 })
      sim.refresh(h)
      sim.tick()
      sim.damage(h, enemy, h.atk, false, 0, { kind: 'attack', type: 'physical', base: h.atk })
      sim.damage(enemy, h, 100, false, 0, { kind: 'spell', type: 'magic', slot: 0 })
      sim.tick()
      for (const value of [h.hp, h.mana, h.interval, h.atk, h.ap, h.speed, enemy.hp, ...Object.values(h.gearStats)])
        assert.ok(Number.isFinite(value), heroes[hero].name + ' ' + it.name)
    }
  }
})
