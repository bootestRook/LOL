import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { blocked, clearLine, map } from '../shared/map.js'
import { cast } from '../server/abilities.js'
import { Simulation } from '../server/simulation.js'

function match(rank = 1, equipped = false) {
  const seats = Array(10).fill(null)
  for (const [id, hero] of [[0, 6], [1, 4], [5, 3], [6, 1], [7, 0]]) {
    seats[id] = { hero, bot: false, spells: [0, 7] }
  }
  const sim = new Simulation(seats)
  const [hero, ally, foe, rear, side] = sim.heroes
  while (hero.level < 6 + (rank - 1) * 5) sim.gainXp(hero, hero.nextXp)
  if (equipped) {
    hero.gold = foe.gold = 1500
    sim.buy(hero, 1038) // +40 attack
    sim.gainXp(foe, foe.nextXp) // Level growth must not contribute to the collision bonus.
    sim.buy(foe, 1011) // +350 health
    sim.buy(rear, 1029) // +15 armor
  }
  Object.assign(hero, { x: 60, y: 60 })
  hero.ranks[2] = rank
  Object.assign(foe, { x: 62, y: 60 })
  // Damage events keep a second hit or a tick of regeneration from skewing the result.
  const hits = []
  const advance = (n) => {
    for (let i = 0; i < n; i++) {
      sim.tick()
      for (const e of sim.events) if (e.kind === 'damage' && e.src === hero.id) hits.push(e)
    }
  }
  const assertHit = (target, raw = 155) => {
    const values = hits.filter(e => e.target === target.id).map(e => e.value)
    assert.deepEqual(values, raw ? [Math.round(raw * 100 / (100 + target.armor))] : [])
  }
  const castR = () => {
    sim.input(hero.id, { cast: { skill: 2, target: foe.id, x: foe.x - hero.x, y: foe.y - hero.y } })
    advance(1)
    assert.ok(Math.abs(foe.root - 0.25) < 1e-7)
  }
  return { sim, hero, ally, foe, rear, side, advance, castR, assertHit }
}

test('翻江 hits once per enemy and adds only the kicked champion’s bonus health to collision damage', () => {
  for (const rank of [1, 2, 3]) {
    const { sim, hero, foe, rear, ally, side, castR, advance, assertHit } = match(rank, true)
    assert.ok(Math.abs(hero.atk - hero.baseAtk - 40) < 1e-7)
    assert.equal(foe.maxHp - foe.baseHp, 350)
    Object.assign(rear, { x: 66, y: 60 })
    Object.assign(ally, { x: 64, y: 60 })
    Object.assign(side, { x: 66, y: 62.1 })
    castR()
    advance(4)
    assert.equal(foe.hp, foe.maxHp)
    advance(1)
    const event = sim.events.find(e => e.kind === 'tideHit')
    assert.deepEqual([event.skill, event.x, event.y, event.tx, event.ty], [2, 62, 60, 68.4, 60])
    const initial = [155, 345, 535][rank - 1] + 1.95 * 40
    assertHit(foe, initial)
    assert.equal(foe.airborne, 1)
    assert.equal(rear.hp, rear.maxHp)
    advance(8)
    assert.ok(Math.abs(foe.x - 65.2) < 1e-6)
    assert.ok(rear.airborne > 0)
    advance(8)
    assert.equal(foe.x, 68.4)
    assert.ok(foe.airborne > 0)
    advance(4)
    assert.equal(foe.airborne, 0)
    assert.equal(sim.kicks.length, 0)
    assertHit(foe, initial)
    assertHit(rear, initial + 350 * [0.12, 0.15, 0.18][rank - 1])
    assert.equal(ally.hp, ally.maxHp)
    assert.equal(side.hp, side.maxHp)
  }
})

test('Flash during the five-step windup reverses 翻江 while the target cannot walk or Flash', () => {
  const { sim, hero, foe, rear, castR, advance, assertHit } = match()
  Object.assign(rear, { x: 58, y: 60 })
  castR()
  sim.input(foe.id, { x: 1, y: 0, cast: { skill: 4, x: 0, y: 4 } })
  advance(2)
  sim.input(hero.id, { cast: { skill: 4, x: 4, y: 0 } })
  advance(2)
  assert.deepEqual([foe.x, foe.y, foe.cd[4]], [62, 60, 0])
  assert.equal(hero.x, 64)
  advance(17)
  assert.equal(foe.x, 55.6)
  assertHit(rear)
})

test('R then Flash works on the same input frame and the last windup frame, not after impact', () => {
  for (const delay of [0, 5, 6]) {
    const { sim, hero, foe, advance, assertHit } = match()
    sim.input(hero.id, { cast: { skill: 2, target: foe.id, ground: { x: 62, y: 60 } } })
    advance(delay)
    sim.input(hero.id, { cast: { skill: 4, ground: { x: 64, y: 60 } } })
    advance(22 - delay)
    assert.equal(hero.x, 64)
    assert.equal(foe.x, delay < 6 ? 55.6 : 68.4)
    assertHit(foe)
  }
})

test('an angled F-slot Flash turns the kick toward the new line of enemies', () => {
  const { sim, hero, foe, rear, side, castR, advance, assertHit } = match()
  hero.spells = [7, 0]
  Object.assign(rear, { x: 66, y: 60 })
  Object.assign(side, { x: 62, y: 65 })
  castR()
  advance(4)
  sim.input(hero.id, { cast: { skill: 5, ground: { x: 62, y: 58 } } })
  advance(17)
  assert.deepEqual([foe.x, foe.y], [62, 66.4])
  assert.equal(rear.hp, rear.maxHp)
  assertHit(side)
})

test('the rooted target cannot escape with a last-frame Flash on either alternating turn order', () => {
  for (const offset of [0, 1]) {
    const { sim, foe, castR, advance } = match()
    advance(offset)
    castR()
    advance(4)
    sim.input(foe.id, { x: -1, y: 0, cast: { skill: 4, x: 0, y: 4 } })
    advance(1)
    assert.deepEqual([foe.x, foe.y, foe.cd[4], foe.airborne], [62, 60, 0, 1])
  }
})

test('death before contact cancels the kick, death on impact or mid-flight preserves collision', () => {
  for (const when of ['before', 'impact', 'mid-flight']) {
    const { sim, hero, foe, rear, castR, advance, assertHit } = match()
    Object.assign(rear, { x: 68, y: 60 })
    if (when === 'impact') foe.hp = 1
    castR()
    if (when === 'before') sim.damage(hero, foe, Math.ceil(foe.hp), true)
    advance(8)
    if (when === 'mid-flight') sim.damage(hero, foe, Math.ceil(foe.hp), true)
    assert.equal(foe.hp, 0)
    advance(16)
    assertHit(rear, when === 'before' ? 0 : 155)
    assert.equal(hero.cd[2] === 0, when === 'before')
  }
})

test('losing brush vision during the windup refunds R and never discloses a hidden target', () => {
  const { sim, hero, foe, castR, advance } = match()
  const { x, y } = map.brush[12]
  Object.assign(hero, { x: x + 3, y: y + 1 })
  Object.assign(foe, { x, y: y + 1 })
  assert.equal(sim.visible(hero.team, foe), false)
  sim.reveal(hero.team, foe, 0.5, 0.1)
  castR()
  advance(5)
  assert.equal(hero.cd[2], 0)
  assert.equal(foe.hp, foe.maxHp)
  const view = sim.snapshot(hero.team)
  assert.equal(view.units.find(u => u.id === foe.id).hidden, true)
  assert.equal(view.events.some(e => e.kind === 'tideHit'), false)
})

test('knockups ignore Cleanse and interrupt attacks, abilities and recall', () => {
  const { sim, foe, rear, hero, castR, advance } = match()
  const mid = map.size / 2
  Object.assign(hero, { x: mid, y: mid })
  Object.assign(foe, { x: mid + 2, y: mid })
  Object.assign(rear, { x: mid + 6, y: mid, recall: 4 })
  rear.buffs.cleanse = 3
  castR()
  advance(3)
  sim.input(foe.id, { attack: true, target: hero.id })
  advance(1)
  assert.ok(foe._swing)
  advance(1)
  assert.equal(foe._swing, null)
  assert.equal(cast(sim, foe, 5), false)
  assert.equal(foe.airborne, 1)
  advance(6)
  assert.equal(rear.recall, 0)
  assert.equal(rear.airborne, 1)
  assert.equal(hero.hp, hero.maxHp)
})

test('collision checks continue during the airborne tail after landing', () => {
  const { rear, castR, advance, assertHit } = match()
  castR()
  advance(21)
  Object.assign(rear, { x: 68, y: 61.5 })
  advance(1)
  assert.equal(rear.airborne, 1)
  assertHit(rear)
})

test('a shield on a secondary target absorbs both collision damage and knockup only for that target', () => {
  const { sim, foe, rear, side, castR, advance, assertHit } = match()
  rear.gold = 2000
  sim.buy(rear, 4632)
  Object.assign(rear, { x: 65, y: 60 })
  Object.assign(side, { x: 67, y: 60 })
  castR()
  advance(16)
  assertHit(foe)
  assertHit(rear, 0)
  assert.equal(rear.airborne, 0)
  assert.ok(rear.gearCd[4632] > 0)
  assertHit(side)
  assert.ok(side.airborne > 0)
})

test('a narrow ridge can be crossed but a thick cliff and the world boundary shorten the flight', () => {
  const edge = map.size - 2.6
  for (const [x, y, maxX] of [[44.5, 91.5, 50.9], [39, 68.75, 40.625], [edge, 17.5, edge]]) {
    const { hero, foe, castR, advance } = match()
    Object.assign(hero, { x: x - 2, y })
    Object.assign(foe, { x, y })
    assert.ok(!clearLine(foe, { x: x + 6.4, y }, foe.r))
    castR()
    advance(22)
    assert.ok(!blocked(foe.x, foe.y, foe.r))
    assert.ok(foe.x <= maxX && foe.x > maxX - 0.13)
    assert.ok(foe.airborne > 0)
  }
})

test('collision hits lane minions and monsters, but epic monsters retain control', () => {
  const { sim, castR, advance, assertHit } = match()
  const minion = sim.add({
    kind: 'minion', type: 'melee', lane: 1, team: 1, r: 0.4, hp: 500, x: 65, y: 60,
    armor: 20, mr: 0, range: 1, speed: 0, attackCd: 10, _path: [], _step: 0,
  })
  for (const kind of ['small', 'dragon']) sim.spawnMonster({ kind, x: 66, y: 60 })
  const [small, dragon] = sim.units.slice(-2)
  for (const u of [small, dragon]) Object.assign(u, { attackCd: 10, speed: 0 })
  castR()
  advance(16)
  assert.ok(minion.airborne > 0 && small.airborne > 0)
  assert.equal(dragon.airborne, 0)
  for (const u of [minion, small, dragon]) assertHit(u)
})
