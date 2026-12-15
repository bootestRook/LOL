import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { heroes, items, recommend } from '../shared/data.js'
import { canSell, nextPurchase, quote, upgradedBoots } from '../shared/shop.js'
import { buyComponents, buyItem, sellItem, undoItem } from '../server/shop.js'

function buyer(owned = [], gold = 20000) {
  return {
    type: 0, lane: 0, level: 1, hp: 500, spells: [0, 1], trinket: 'ward',
    items: owned.slice(), stacks: owned.map(() => 1), gold, _undo: [], buffs: {}, gear: {}, now: 0,
  }
}

test('every available recipe buys at its exact combine price and reverses to its ingredients', () => {
  for (const item of Object.values(items)) {
    if (item.hidden || item.trinket) continue
    const h = buyer(item.from, item.cost - item.from.reduce((gold, id) => gold + items[id].cost, 0))
    Object.assign(h, { level: 18, lane: 4, type: 1, bootsUnlocked: Object.values(upgradedBoots).includes(item.id) })
    if ([1101, 1102, 1103].includes(item.id)) h.spells[1] = 6
    assert.ok(buyItem(h, item.id), item.name)
    assert.equal(h.gold, 0, item.name)
    assert.deepEqual(h.items, [item.id], item.name)
    assert.ok(undoItem(h))
    assert.deepEqual(h.items, item.from)
  }
})

test('an unfinished recipe only buys affordable missing parts and skips a completed branch', () => {
  const h = buyer([2021], 335)
  assert.equal(quote(h, 6610).price, 1950)
  assert.deepEqual(buyComponents(h, 6610), [2022])
  assert.deepEqual(h.items, [2021, 2022])
  assert.equal(h.gold, 85)
  assert.equal(quote(h, 6610).price, 1700)
  h.gold += 250
  assert.deepEqual(buyComponents(h, 6610), [])
  assert.equal(h._undo.length, 1)
  assert.ok(undoItem(h))
  assert.deepEqual(h.items, [2021])
  assert.equal(h.gold, 585)
})

test('every component order credits the full amount spent toward its target', () => {
  for (const item of Object.values(items)) {
    if (!item.from.length || item.hidden || !item.cost) continue
    for (const gold of [Math.floor(item.cost / 2), item.cost - 1]) {
      const h = buyer([], gold)
      h.type = 1
      h.bootsUnlocked = Object.values(upgradedBoots).includes(item.id)
      const before = quote(h, item.id)
      if (before.reason !== '金币不足') continue
      const bought = buyComponents(h, item.id)
      const missing = new Set()
      const after = quote(h, item.id, missing)
      assert.equal(before.price - after.price, gold - h.gold, item.name)
      assert.ok(h.gold >= 0 && h.items.length <= 6, item.name)
      assert.ok([...missing].every(id => quote(h, id).reason), item.name)
      assert.equal(undoItem(h), bought.length > 0, item.name)
      assert.deepEqual(h.items, [], item.name)
      assert.equal(h.gold, gold, item.name)
    }
  }
})

test('component combinations maximize recipe credit, matching duplicates and undoing in one step', () => {
  const h = buyer([], 600)
  assert.deepEqual(buyComponents(h, 6610), [1036, 2022])
  assert.equal(h.gold, 0)
  assert.ok(undoItem(h))
  assert.deepEqual(h.items, [])
  assert.equal(h.gold, 600)
  const repeat = buyer([2021], 950)
  assert.deepEqual(buyComponents(repeat, 6610).sort(), [1036, 1036, 2022])
  assert.deepEqual(repeat.stacks, [1, 1, 1, 1])
  assert.equal(repeat.gold, 0)
  assert.equal(quote(repeat, 6610).price, 1000)
  assert.ok(undoItem(repeat))
  assert.deepEqual(repeat.items, [2021])
  assert.equal(repeat.gold, 950)
  assert.equal(undoItem(repeat), false)
  assert.deepEqual(buyComponents(buyer([], 1050), 6610), [3133])
})

test('a full bag may combine a missing component but cannot bypass shop or item restrictions', () => {
  const h = buyer([2021, 1036, 1036, 2022, 2003, 1004], 100)
  h.stacks[4] = 3
  assert.deepEqual(buyComponents(h, 6610), [3133])
  assert.deepEqual(h.items, [2021, 3133, 2003, 1004])
  assert.deepEqual(h.stacks, [1, 1, 3, 1])
  assert.equal(h.gold, 0)
  assert.ok(undoItem(h))
  assert.equal(h.stacks[4], 3)
  const away = buyer([], 500)
  away.canShop = false
  for (const [player, id] of [[away, 6610], [buyer([], 500), 3085], [buyer([6610], 500), 6610],
    [buyer([2021, 3133], 500), 6610], [buyer([2021, 1004, 1004, 1004, 1004, 1004], 500), 6610]]) {
    assert.deepEqual(buyComponents(player, id), [])
    assert.equal(player._undo.length, 0)
    assert.equal(player.gold, 500)
  }
})

test('full inventory combines duplicate parts once each and keeps unrelated slots and income on undo', () => {
  const owned = [1036, 1052, 4642, 1052, 1052, 1004]
  const h = buyer(owned, 699)
  assert.equal(quote(h, 4005).price, 700)
  assert.equal(buyItem(h, 4005), false)
  assert.equal(buyItem(h, 1042), false)
  assert.deepEqual(h.items, owned)
  assert.equal(h._undo.length, 0)
  h.gold++
  assert.ok(buyItem(h, 4005))
  assert.equal(h.gold, 0)
  assert.deepEqual(h.items, [1036, 4005, 1052, 1004])
  assert.deepEqual(h.stacks, [1, 1, 1, 1])
  h.gold += 18
  assert.ok(undoItem(h))
  assert.equal(h.gold, 718)
  assert.deepEqual(h.items, owned)
  assert.equal(undoItem(h), false)
})

test('credits nested ingredients, including the spent armguard, without reusing a single slot', () => {
  const h = buyer([1052, 1004, 2022])
  assert.equal(quote(h, 4005).price, 1550)
  assert.ok(buyItem(h, 1052))
  assert.ok(buyItem(h, 1052))
  assert.equal(quote(h, 4005).price, 750)
  assert.ok(buyItem(h, 4005))
  assert.deepEqual(h.items, [4005])
  assert.equal(buyItem(h, 4005), false)
  assert.equal(buyItem(h, 2421), false)
  h.brokenArmguard = true
  assert.ok(buyItem(h, 2420))
  assert.deepEqual(h.items, [4005, 2421])
  assert.equal(quote(h, 3157).price, 1650)
  assert.ok(buyItem(h, 3157))
  assert.deepEqual(h.items, [4005, 3157])
})

test('sale values come from the item, and multi-step undo retains item progression', () => {
  const h = buyer([1037, 1082], 0)
  h.gear.progression = { glory: 8 }
  assert.ok(sellItem(h, 1037))
  assert.ok(sellItem(h, 1082))
  h.gear.progression.glory = 0
  assert.equal(h.gold, 613 + 140)
  assert.equal(sellItem(h, 1082), false)
  assert.ok(undoItem(h))
  assert.equal(h.gear.progression.glory, 8)
  assert.ok(undoItem(h))
  assert.deepEqual(h.items, [1037, 1082])
  assert.equal(h.gold, 0)
})

test('potion and ward quantities stack in a full inventory, unlike refill charges', () => {
  const h = buyer([1028, 1028, 1028, 1028], 400)
  assert.ok(buyItem(h, 2055))
  for (let i = 0; i < 5; i++) assert.ok(buyItem(h, 2003))
  assert.ok(buyItem(h, 2055))
  assert.equal(h.gold, 0)
  assert.deepEqual(h.stacks, [1, 1, 1, 1, 2, 5])
  h.gold = 500
  assert.equal(buyItem(h, 2003), false)
  assert.equal(buyItem(h, 2055), false)
  assert.ok(sellItem(h, 2003))
  assert.equal(h.gold, 520)
  assert.equal(h.stacks[5], 4)
  assert.ok(undoItem(h))
  assert.equal(h.stacks[5], 5)
  const refill = buyer([], 200)
  assert.ok(buyItem(refill, 2031))
  assert.equal(buyItem(refill, 2003), false)
  assert.deepEqual(refill.stacks, [2])
  assert.ok(sellItem(refill, 2031))
  assert.deepEqual(refill.items, [])
  assert.equal(refill.gold, 110)
})

test('elixirs require level nine, share a purchase cooldown and are consumed immediately at capacity', () => {
  const h = buyer([1036, 1036, 1036, 1036, 1036], 1000)
  assert.equal(buyItem(h, 2138), false)
  h.level = 9
  assert.ok(buyItem(h, 2138))
  assert.equal(buyItem(h, 2139), false)
  assert.ok(undoItem(h))
  assert.ok(buyItem(h, 2139))
  delete h.buffs.elixirBuy
  assert.ok(buyItem(h, 2140))
  assert.equal(h.gear.elixir, 2140)
  assert.equal(h.gear.elixirUntil, 180)
  assert.equal(h.items.length, 6)
  assert.equal(h.gold, 0)
  assert.equal(undoItem(h), false)
})

test('exclusive groups ignore consumed parts and release the mana stacking group after transformation', () => {
  const h = buyer([3057, 3070])
  assert.ok(buyItem(h, 3078))
  assert.equal(buyItem(h, 3057), false)
  assert.equal(buyItem(h, 3100), false)
  assert.ok(buyItem(h, 3003))
  assert.equal(buyItem(h, 3070), false)
  assert.equal(buyItem(h, 3155), false)
  assert.equal(buyItem(h, 3040), false)
  h.items[1] = 3040
  assert.ok(buyItem(h, 3070))
  assert.equal(buyItem(h, 3003), false)
  assert.ok(buyItem(h, 3004))
  assert.ok(buyItem(h, 3302))
  assert.equal(buyItem(h, 3035), false)
  assert.equal(buyItem(h, 3135), false)
})

test('role gear, boot upgrades, trinkets and ranged-only items enforce their requirements', () => {
  const h = buyer()
  assert.equal(buyItem(h, 1101), false)
  h.spells = [0, 6]
  assert.equal(buyItem(h, 1001), false)
  assert.ok(buyItem(h, nextPurchase(h)))
  assert.equal(sellItem(h, h.items[0]), false)
  assert.equal(buyItem(h, 1056), false)
  assert.ok(buyItem(h, 1001))
  assert.equal(buyItem(h, 3172), false)
  h.bootsUnlocked = true
  assert.ok(buyItem(h, 3006))
  assert.ok(h.items.includes(3172))
  assert.equal(buyItem(h, 1001), false)
  assert.equal(buyItem(h, 3085), false)
  h.type = 1
  assert.ok(buyItem(h, 3085))
  assert.ok(quote(h, 3363).reason)
  h.level = 9
  assert.equal(quote(h, 3363).reason, '')
  assert.equal(buyItem(h, 3363), false)
  const aid = buyer([], 400)
  assert.equal(buyItem(aid, 3865), false)
  aid.lane = 4
  assert.ok(buyItem(aid, 3865))
  assert.equal(canSell(3865), false)
  assert.equal(buyItem(aid, 3867), false)
  assert.equal(buyItem(aid, 3870), false)
  aid.items[0] = 3867
  aid.supportDone = true
  assert.ok(buyItem(aid, 3870))
  assert.deepEqual(aid.stacks, [4])
  assert.equal(quote(aid, 2055).price, 40)
  assert.ok(sellItem(aid, 3870))
  assert.equal(aid.gold, 160)
  assert.equal(quote(aid, 2055).price, 40)
  aid.gold += 240
  assert.equal(buyItem(aid, 3865), false)
  assert.ok(buyItem(aid, 3876))
  assert.equal(aid.gold, 0)
})

test('incremental automated purchases finish every build for its exact total cost', () => {
  for (const type of heroes.keys()) {
    const h = buyer([], 0)
    h.type = type
    const build = recommend(type)
    let budget = build.reduce((sum, id) => sum + items[id].cost, 0)
    while (budget > 0) {
      const income = Math.min(budget, 125)
      h.gold += income
      budget -= income
      const id = nextPurchase(h)
      if (id != null) assert.ok(buyItem(h, id))
    }
    assert.deepEqual(h.items, build, heroes[type].name)
    assert.equal(h.gold, 0)
    assert.equal(nextPurchase(h), undefined)
  }
})
