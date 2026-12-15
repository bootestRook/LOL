import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { cast } from '../server/abilities.js'
import { map } from '../shared/map.js'
import { kegLink } from '../shared/data.js'

function match(level = 6) {
  const seats = Array(10).fill(null)
  for (const [id, hero] of [[0, 5], [1, 1], [5, 0], [6, 5]]) seats[id] = { hero, bot: false }
  const sim = new Simulation(seats)
  const [h, ally, foe, rival] = sim.heroes
  Object.assign(h, { x: 60, y: 60, level, points: 4 })
  for (const learn of [1, 0, 3, 2]) sim.input(h.id, { learn })
  const advance = (frames) => {
    const events = []
    for (let i = 0; i < frames; i++) {
      sim.tick()
      events.push(...sim.events)
    }
    return events
  }
  function place(dx = 2) {
    assert.ok(cast(sim, h, 1, dx, 0))
    return sim.units.at(-1)
  }
  return { sim, h, ally, foe, rival, advance, place }
}

test('three pips at placement, level breakpoints, finite lifetime and no passive vision', () => {
  for (const [level, ticks] of [[1, 40], [6, 40], [7, 20], [12, 20], [13, 10], [18, 10]]) {
    const { h, sim, advance, place } = match(level)
    const k = place()
    assert.equal(k.hp, 3)
    assert.equal(sim.snapshot(0).units.find(u => u.id === k.id).owner, h.id)
    Object.assign(h, map.spawns[0])
    assert.equal(sim.inSight(0, k), false)
    advance(ticks - 1)
    assert.equal(k.hp, 3)
    advance(1)
    assert.equal(k.hp, 2)
    advance(ticks)
    assert.equal(k.hp, 1)
    advance(499 - ticks * 2)
    assert.equal(k.hp, 1)
    assert.equal(sim.byId.has(k.id), true)
    advance(1)
    assert.equal(sim.byId.has(k.id), false)
  }
})

test('placement lock and serial recharge are independent and run while dead', () => {
  const { h, sim, foe, advance, place } = match()
  place()
  assert.equal(cast(sim, h, 1, 4, 0), false)
  advance(10)
  place(4)
  advance(10)
  place(6)
  assert.equal(h.charges, 0)
  assert.equal(h.cd[1], h.recharge)
  advance(305)
  sim.damage(foe, h, h.hp)
  advance(15)
  assert.equal(h.hp, 0)
  assert.deepEqual([h.charges, h.cd[1], h.recharge], [1, 0, 17])
  advance(680)
  assert.deepEqual([h.charges, h.recharge], [3, 0])
})

test('Q in flight can pick up a fresh E, then chain into another E placed during the fuse', () => {
  const { h, sim, foe, rival, advance, place } = match(13)
  const first = place(-5)
  advance(20)
  h.burnCd = 8
  Object.assign(foe, { x: 58, y: 60 })
  Object.assign(rival, { x: 68, y: 60 })
  sim.input(h.id, { cast: { skill: 0, x: -5, y: 0 } })
  advance(1)
  sim.input(h.id, { cast: { skill: 1, x: 0.5, y: 0 } })
  const events = advance(11)
  assert.equal(first.hp, 0)
  assert.equal(h.burnCd, 0)
  assert.ok(h.speed > 4.14)
  assert.equal(foe.maxHp - foe.hp, 149)
  assert.equal(foe._slow, 0.4)
  h.burnCd = 8
  advance(1)
  sim.input(h.id, { cast: { skill: 1, x: 6, y: 0 } })
  events.push(...advance(16))
  assert.deepEqual(events.filter(e => e.kind === 'burst').map(e => e.x), [55, 60.5, 66])
  assert.equal(h.burnCd, 0)
  assert.equal(foe.maxHp - foe.hp, 149)
  assert.equal(rival.maxHp - rival.hp, 149)
})

test('an enemy can deny the last pip, but an ally, a blind click and splash cannot', () => {
  const { sim, h, foe, ally, place, advance } = match(13)
  const k = place()
  Object.assign(ally, { x: 63, y: 60 })
  advance(20)
  sim.input(ally.id, { attack: true, target: k.id })
  advance(6)
  assert.equal(ally.target, null)
  assert.equal(sim.damage(foe, k, 500), 0)
  assert.equal(sim.visible(foe.team, k), false)
  sim.input(foe.id, { attack: true, target: k.id })
  advance(1)
  assert.equal(foe._input.target, null)
  Object.assign(foe, { x: 63, y: 60 })
  const gold = foe.gold
  sim.input(foe.id, { attack: true, target: k.id })
  const events = advance(6)
  assert.equal(foe.gold, gold + 10)
  assert.equal(k.hp, 0)
  assert.equal(h.silver, 0)
  assert.equal(events.some(e => e.kind === 'burst'), false)
})

test('buffered Q sticks to the selected unit and a denied lantern never redirects to a bystander', () => {
  const { sim, h, foe, rival, place, advance } = match()
  Object.assign(foe, { x: 63, y: 60 })
  const shot = target => sim.input(h.id, { cast: { skill: 0, x: 3, y: 0, target: target.id } })
  h.cd[0] = 0.15
  shot(foe)
  foe.x = 65
  Object.assign(rival, { x: 63, y: 60 })
  advance(14)
  assert.equal(foe.maxHp - foe.hp, 74)
  assert.equal(rival.hp, rival.maxHp)
  const k = place(3)
  advance(80)
  shot(k)
  sim.input(rival.id, { target: k.id, attack: true })
  advance(6)
  assert.equal(h.cd[0], 0)
  advance(10)
  assert.equal(k.hp, 0)
  assert.equal(rival.hp, rival.maxHp)
})

test('the same last-frame blink moves a shot origin but preserves a confirmed rain location', () => {
  for (const skill of [0, 2]) {
    const { sim, h, foe, advance } = match()
    Object.assign(foe, { x: 64, y: 60 })
    sim.input(h.id, { cast: { skill, ground: { x: 64, y: 60 } } })
    advance(5)
    sim.input(h.id, { cast: { skill: 4, ground: { x: 62, y: 60 } } })
    const events = advance(1)
    const release = events.find(e => e.kind === (skill ? 'rain' : 'shot'))
    assert.equal(h.x, 62)
    assert.equal(release.x, skill ? 64 : 62)
    if (!skill) assert.equal(release.target, foe.id)
  }
})

test('a minion killed with Q grants bonus gold and star dust in addition to its normal bounty', () => {
  const { sim, h, advance } = match()
  const minion = sim.add({ team: 1, kind: 'minion', type: 'ranged', lane: 1, hp: 60,
    x: 64, y: 60, r: 0.4, range: 5.5, attackCd: 10, _path: [], _step: 0 })
  const gold = h.gold
  assert.ok(cast(sim, h, 0, 4, 0))
  advance(10)
  assert.equal(minion.hp, 0)
  assert.deepEqual([h.gold - gold, h.silver, h.cs], [42 + 3, 4, 1])
})

test('each Q chain victim pays once, enemy lanterns stay separate, melee earns no star dust', () => {
  for (const shoot of [true, false]) {
    const { sim, h, foe, rival, place, advance } = match(13)
    const first = place()
    advance(20)
    place(2 + kegLink)
    Object.assign(foe, { x: 64.75, y: 60, hp: 1 })
    Object.assign(rival, { x: 68, y: 60, hp: 1 })
    sim.input(rival.id, { learn: 1 })
    assert.ok(cast(sim, rival, 1, -2, 0))
    const enemyLamp = sim.units.at(-1)
    if (shoot) assert.ok(cast(sim, h, 0, 2, 0))
    else sim.input(h.id, { attack: true, target: first.id })
    const events = advance(16)
    assert.equal(events.filter(e => e.kind === 'burst').length, 2)
    assert.equal(enemyLamp.hp, 3)
    assert.equal(h.k, 2)
    assert.equal(h.silver, shoot ? 8 : 0)
  }
})

test('a stored Spellblade proc and armor penetration apply once, after the triggering critical strike', () => {
  const { sim, h, foe, place, advance } = match(13)
  Object.assign(h, map.spawns[0], { gold: 1250 })
  sim.buy(h, 10)
  assert.deepEqual([h.crit, h.ap], [0.25, 40])
  Object.assign(h, { x: 60, y: 60, crit: 1 })
  const k = place()
  sim.input(h.id, { attack: true, target: k.id })
  advance(6)
  sim.input(h.id, { stop: true })
  assert.equal(k.hp, 2)
  assert.equal(h.burnCd, 0)
  advance(5)
  Object.assign(foe, { x: 64, y: 60, armor: 0.25 })
  assert.ok(cast(sim, h, 0, 2, 0))
  advance(10)
  const raw = 2 * (h.atk + 10) + h.baseAtk + 75
  assert.equal(foe.maxHp - foe.hp, Math.round(raw * 0.85))
})

test('W can be issued while stunned, clears movement effects and leaves ignite intact', () => {
  const { sim, h, foe, advance } = match()
  sim.damage(foe, h, 600)
  h.buffs.ignite = 3
  sim.stun(h, 1.5)
  sim.slow(h, 0.6, 2)
  sim.input(h.id, { cast: { skill: 3, x: 0, y: 0 } })
  advance(6)
  assert.deepEqual([h.stun, h._slow], [0, 0])
  assert.ok(h.buffs.ignite > 0)
  assert.equal(h.hp, h.maxHp - 600 + Math.round((45 + 0.13 * 600) * 0.6))
})

test('each upgrade costs 500 at base, no duplicate purchase or equipment slot', () => {
  const { sim, h } = match()
  h.silver = 1500
  sim.input(h.id, { upgrade: 1 })
  assert.equal(h.silver, 1500)
  Object.assign(h, map.spawns[h.team])
  for (const upgrade of [1, 1, -1, '2', 6, 1.5]) sim.input(h.id, { upgrade })
  assert.equal(h.silver, 1000)
  for (const upgrade of [0, 2]) sim.input(h.id, { upgrade })
  const view = sim.snapshot(0).units.find(u => u.id === h.id)
  assert.deepEqual(view.upgrades, [true, true, true])
  assert.equal(view.silver, 0)
  assert.deepEqual(view.items, [])
})

test('global cast hides distant caster, reveals brush, adds 6 waves, central true damage and ally haste', () => {
  const { sim, h, ally, foe, advance } = match()
  h.upgrades.fill(true)
  const { x, y } = map.brush[12]
  Object.assign(foe, { x, y, armor: 0.5 })
  Object.assign(ally, { x: x + 3, y: y + 3 })
  Object.assign(h, map.spawns[0])
  assert.equal(sim.visible(0, foe), false)
  const speed = ally.speed
  sim.input(h.id, { cast: { skill: 2, ground: { x: foe.x, y: foe.y } } })
  advance(1)
  const event = sim.snapshot(1).events.find(e => e.kind === 'cast')
  assert.deepEqual([event.x, event.y], [x, y])
  const events = advance(5)
  assert.equal(sim.visible(0, foe), true)
  assert.equal(ally.speed, speed * 1.4)
  events.push(...advance(160))
  assert.equal(events.filter(e => e.kind === 'rain').length, 6)
  assert.equal(foe.maxHp - foe.hp, 18 * 20 + 120)
  assert.equal(sim.visible(0, foe), false)
  advance(41)
  assert.equal(ally.speed, speed)
})
