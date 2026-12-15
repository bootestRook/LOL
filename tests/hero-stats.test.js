import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { advanceAttack, beginAttack } from '../server/attacks.js'
import { resistance, resistMultiplier } from '../server/resistance.js'
import { cooldown, heroes, recommend, skillKeys } from '../shared/data.js'
import { baseStats, intervalFor } from '../shared/hero-stats.js'

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`)

function equip(sim, h, ...ids) {
  h.items = ids
  h.stacks = ids.map(() => 1)
  sim.refresh(h)
}

test('armor reductions are visible to both teams, penetration only to the attacker', () => {
  const sim = new Simulation(Array.from({ length: 6 }, () => ({ hero: 0 })))
  const a = sim.heroes[0], t = sim.heroes[5]
  Object.assign(t, { armor: 100, mr: 50 })
  t.gear.armorShred = 0.2
  t.buffs.fracture = 2
  Object.assign(a.gearStats, { armorPen: 0.25, lethality: 15, magicPenPct: 0.4, magicPen: 10 })
  for (const team of [0, 1]) {
    const shown = sim.snapshot(team).units.find(u => u.id === t.id)
    assert.deepEqual([shown.armor, shown.mr], [60, 50])
  }
  assert.equal(sim.damage(a, t, 130), 100)
  assert.equal(sim.itemDamage(a, t, 120, 'magic'), 100)
  assert.equal(sim.damage(a, t, 100, true), 100)
  assert.equal(sim.damage(sim.heroes[1], t, 160), 100)
})

test('flat and percent penetration stop at zero while native negative resistance amplifies damage', () => {
  const hero = { gearStats: { magicPen: 40, magicPenPct: 0.4 } }
  const soldier = { armor: 90, mr: -25 }
  close(resistMultiplier(soldier, hero, true), 1.2)
  soldier.bonusResists = 30
  assert.equal(resistance(soldier, true), 5)
  assert.equal(resistance(soldier, false), 120)
  assert.equal(resistMultiplier(soldier, hero, true), 1)
})

test('five seconds of in-combat regeneration retain fractional ticks and scale only once with gear', () => {
  const sim = new Simulation([{ hero: 0 }])
  const h = Object.assign(sim.heroes[0], { x: 60, y: 60, hp: 300, mana: 100, _combat: 0 })
  for (let i = 0; i < 100; i++) sim.tick()
  assert.equal(h.hp, 308)
  close(h.mana, 107.5)
  equip(sim, h, 1006, 1004, 1027)
  sim.refresh(h)
  assert.equal(h.maxMana, 625)
  close(h.mana, 407.5)
  h._combat = sim.time
  for (let i = 0; i < 100; i++) sim.tick()
  assert.equal(h.hp, 324)
  close(h.mana, 418.75)
})

test('blue buff scales haste at 6 and 11, only restores mana and expires on both resource types', () => {
  const sim = new Simulation([{ hero: 0 }, { hero: 6 }])
  for (const h of sim.heroes) {
    h.buffs.blue = 0.05
    for (const [level, haste] of [[1, 10], [5, 10], [6, 15], [10, 15], [11, 20], [18, 20]]) {
      h.level = level
      equip(sim, h, 1004, 1027)
      const base = baseStats(h.type, level)
      assert.equal(h.abilityHaste, haste)
      assert.equal(h.maxMana, h.type === 6 ? 200 : base.mana + 300)
      close(h.manaRegen, h.type === 6 ? 10 : base.manaRegen * 1.5 + 6)
    }
  }
  sim.tick()
  for (const h of sim.heroes) {
    assert.equal(h.abilityHaste, 0)
    close(h.manaRegen, h.type === 6 ? 10 : baseStats(0, 18).manaRegen * 1.5)
  }
})

test('basic, immobilizing and ultimate haste use the same slot mapping in battle and on screen', () => {
  const sim = new Simulation([{ hero: 7 }])
  const h = sim.heroes[0]
  equip(sim, h, 4005)
  Object.assign(h, { basicHaste: 10, ultHaste: 30, ranks: [5, 3, 2, 1] })
  for (const state of [h, sim.snapshot(0).units[0]]) {
    for (const [i, haste] of [[0, 45], [1, 25], [2, 45], [3, 25]]) {
      const skill = heroes[7].skills[i]
      close(cooldown(state, i), (skill.cd - (h.ranks[i] - 1) * skill.cdPerRank) * 100 / (100 + haste))
    }
  }
})

test('绫鸢 learns Q and W first, gains one swap per R rank and applies control haste only to R', () => {
  const sim = new Simulation([{ hero: 8, lane: 1 }])
  const [h] = sim.heroes
  sim.input(h.id, { autoLearn: true })
  for (const [level, swaps, opening] of [
    [1, 1, [1, 0, 0, 0]], [2, 1, [1, 0, 0, 1]], [3, 1, [1, 1, 0, 1]],
    [6, 2], [11, 3], [16, 4],
  ]) {
    while (h.level < level) sim.gainXp(h, h.nextXp)
    if (opening) assert.deepEqual(h.ranks, opening)
    assert.equal(h.swaps, swaps)
    assert.equal(sim.snapshot(0).units[0].swaps, swaps)
  }
  equip(sim, h, 4005)
  for (const state of [h, sim.snapshot(0).units[0]]) {
    close(cooldown(state, 1), 10 / 1.15)
    close(cooldown(state, 2), 65 / 1.35)
  }
})

test('绛离 and the puppet apply immobilizing haste to different skills in play and in snapshots', () => {
  const sim = new Simulation([{ hero: 9 }])
  const h = Object.assign(sim.heroes[0], { x: 60, y: 60 })
  sim.input(h.id, { autoLearn: true })
  while (h.level < 11) sim.gainXp(h, h.nextXp)
  equip(sim, h, 4005)
  sim.input(h.id, { cast: { skill: 0, x: 3, y: 0 } })
  sim.tick()
  const p = sim.byId.get(h.puppetId)
  assert.equal(p.owner, h.id)
  for (const roster of [sim.units, sim.snapshot(h.team).units]) {
    const body = roster.find(u => u.id === h.id)
    const puppet = roster.find(u => u.id === p.id)
    // Rank 1 Q, rank 3 E. Item 4005 gives 15 haste plus 20 for hard crowd control.
    close(cooldown(body, 0), 20 / 1.35)
    close(cooldown(body, 1), 10 / 1.15)
    close(cooldown(puppet, 0), 0)
    close(cooldown(puppet, 1), 12 / 1.35)
    close(cooldown(puppet, 3), 9 / 1.15)
  }
})

test('attacks on buildings scale with AD and AP, choose the stronger damage type and cannot crit', () => {
  for (const [items, expected] of [
    [[], 65 * 0.72 / 2],
    [[1036], 75 * 0.72 / 2],
    [[1036, 1052], (75 + 12) * 0.72],
  ]) {
    const sim = new Simulation([{ hero: 0 }])
    const h = sim.heroes[0]
    equip(sim, h, ...items)
    h.crit = 1
    const tower = sim.structures.find(s => s.team === 1 && s.tier === 1)
    Object.assign(tower, { locked: false, armor: 100, mr: 0 })
    Object.assign(h, { x: tower.x + 2.5, y: tower.y })
    beginAttack(sim, h, tower)
    sim.time = h._swing.release
    advanceAttack(sim, h)
    assert.equal(tower.maxHp - tower.hp, Math.round(expected))
  }
})

test('automatic skill points support each lane after the first three unlocks', () => {
  for (const [hero, lane, main, second] of [
    [0, 0, 'Q', 'E'], [1, 3, 'Q', 'W'], [2, 2, 'Q', 'E'],
    [3, 0, 'W', 'E'], [3, 1, 'W', 'E'], [3, 4, 'E', 'W'],
    [4, 4, 'E', 'W'], [4, 2, 'Q', 'E'],
    [5, 0, 'Q', 'E'], [6, 1, 'Q', 'W'], [7, 1, 'Q', 'W'],
    [8, 1, 'Q', 'W'], [8, 2, 'Q', 'W'],
    [9, 0, 'W', 'E'], [9, 2, 'W', 'E'],
  ]) {
    const sim = new Simulation([{ hero, lane }])
    const [h] = sim.heroes
    sim.input(h.id, { autoLearn: true })
    while (h.level < 11) sim.gainXp(h, h.nextXp)
    const rank = key => h.ranks[skillKeys.indexOf(key)]
    assert.deepEqual([rank(main), rank(second), rank('R')], [5, 3, 2], heroes[hero].name)
  }
})

test('growth separates the frontline, carry, protection and late-scaling fighter', () => {
  const [fighter, archer, mage, tank, enchanter, artisan, jungler, assassin] =
    heroes.map((_, type) => baseStats(type, 18))
  const rate = (type, stats) => 1 / intervalFor(type, stats.attackSpeed)
  assert.equal(tank.hp, 2603)
  close(tank.armor, 128.1)
  assert.ok(tank.hp > fighter.hp && tank.armor > fighter.armor)
  assert.ok(baseStats(4, 1).manaRegen > baseStats(2, 1).manaRegen)
  assert.ok(enchanter.hp < mage.hp && enchanter.manaRegen < mage.manaRegen)
  close(rate(1, archer), 1.09758)
  assert.ok(rate(1, archer) > rate(5, artisan))
  assert.ok(artisan.atk > fighter.atk && artisan.atk > jungler.atk)
  assert.ok(assassin.hp < jungler.hp && assassin.armor < jungler.armor)
  const puppeteer = baseStats(9, 18)
  assert.equal(puppeteer.hp, 2256)
  assert.ok(puppeteer.armor < assassin.armor && puppeteer.mr < assassin.mr)
  assert.ok(heroes[7].range < heroes[9].range && heroes[9].range < heroes[1].range)
})

test('two-item assassin trades durability for flat penetration unlike the duelist', () => {
  const sim = new Simulation([{ hero: 0 }, { hero: 7 }])
  for (const h of sim.heroes) {
    while (h.level < 11) sim.gainXp(h, h.nextXp)
    equip(sim, h, ...recommend(h.type).slice(0, 3))
  }
  const [fighter, assassin] = sim.heroes
  assert.equal(assassin.gearStats.lethality, 36)
  assert.ok(assassin.maxHp < fighter.maxHp && assassin.armor < fighter.armor)
  assert.ok(assassin.atk > fighter.atk)
})

test('attack slows affect both starting speed and bonus speed, attacks cap at three per second', () => {
  for (const [i, def] of heroes.entries()) {
    close(1 / intervalFor(i, 0.5, 0.2), (1 / def.interval + 0.5 * def.attackSpeedRatio) * 0.8)
    close(1 / intervalFor(i, 10), 3)
  }
})
