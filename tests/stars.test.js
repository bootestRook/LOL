import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { cast, passive } from '../server/abilities.js'
import { canAttack, canTargetSpell } from '../shared/aim.js'
import { blocked, clearLine, map } from '../shared/map.js'
import { heroes, manaCost, skillFor } from '../shared/data.js'

function duel(foeType = 0) {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 7, bot: false }
  seats[5] = { hero: foeType, bot: false }
  const sim = new Simulation(seats)
  const [h, foe] = sim.heroes
  for (const u of [h, foe]) {
    while (u.level < 6) sim.gainXp(u, u.nextXp)
    for (const learn of [0, 1, 2, 3]) sim.input(u.id, { learn })
  }
  // Open bank south of the brush, where both duelists have sight.
  Object.assign(h, { x: 60, y: 63, angle: 0 })
  Object.assign(foe, { x: h.x + 2, y: h.y })
  const advance = n => { for (let i = 0; i < n; i++) sim.tick() }
  const fill = () => { for (let i = 0; i < 6; i++) passive(sim, h, foe) }
  return { sim, h, foe, advance, fill }
}

test('stars exclude structures, refresh on contact and unlock R without stacking attack power twice', () => {
  const { sim, h, foe, advance, fill } = duel()
  const { atk, mana } = h
  passive(sim, h, sim.cores[1])
  assert.equal(h.stars, 0)
  passive(sim, h, sim.units.find(u => u.kind === 'monster'))
  assert.equal(h.stars, 1)
  advance(60)
  assert.equal(h.stars, 0)
  for (let i = 0; i < 5; i++) passive(sim, h, foe)
  assert.ok(!cast(sim, h, 2, 4, 0))
  assert.deepEqual([h.cd[2], h.mana, h.atk], [0, mana, atk])
  advance(59)
  passive(sim, h, foe)
  assert.deepEqual([h.stars, h.starTime, h.atk], [6, 5, atk + 17])
  advance(99)
  fill()
  assert.equal(h.atk, atk + 17)
  sim.haste(h, 0.2, 1)
  assert.equal(h.atk, atk + 17)
  advance(100)
  assert.deepEqual([h.stars, h.atk], [0, atk])
})

test('Q awards one star per enemy hit, never on return, and charges only once', () => {
  const { sim, h, foe, advance } = duel()
  const { x, y } = h
  const extra = sim.add({ kind: 'minion', type: 'melee', hp: 400, team: 1, x: x + 3.7, y, r: 0.4 })
  h.mana = 50
  assert.ok(cast(sim, h, 0, 9, 0))
  assert.deepEqual([h.x, h.mana, h.stars, h.recast[0]], [64.4, 0, 2, 5])
  assert.deepEqual([foe.stun, extra.stun, extra.hp], [0.5, 0.5, 345])
  assert.equal(manaCost(h, 0), 0)
  assert.equal(skillFor(h, 0), heroes[7].skills[0])
  assert.ok(cast(sim, h, 0, -3, 0))
  assert.ok(skillFor(h, 0).second)
  const hp = foe.hp
  assert.ok(cast(sim, h, 0))
  assert.deepEqual([h.x, h.y, h.mana, h.stars, h.cd[0], foe.hp], [x, y, 0, 4, 11, hp])
  assert.ok(!h.returning && !h.anchor)
  assert.equal(manaCost(h, 0), 50)
  assert.ok(!cast(sim, h, 0))
  advance(1)
  assert.ok(h.cd[0] < 11)
})

test('Q crosses thin walls, starts cooldown on either timeout and drops a stale Q2 order', () => {
  for (const second of [false, true]) {
    const { sim, h, advance } = duel()
    Object.assign(h, { x: 45.5, y: 92.75, cdr: 0.25 })
    const landing = { x: h.x + 4, y: h.y }
    assert.ok(!blocked(h.x, h.y, h.r))
    assert.ok(!clearLine(h, landing))
    assert.ok(cast(sim, h, 0, 4, 0))
    assert.equal(h.x, landing.x)
    assert.ok(!blocked(h.x, h.y, h.r))
    assert.equal(h.stars, 0)
    advance(99)
    if (second) {
      assert.ok(cast(sim, h, 0, 0, -3))
      assert.equal(h.recast[0], 5)
      advance(99)
    }
    sim.input(h.id, { cast: { skill: 0, x: 2, y: 0 } })
    advance(1)
    assert.equal(h.cd[0], 8.25)
    assert.ok(!h.returning && !h.anchor && !h._input.casts.size)
  }
})

test('W removes slows and roots, avoids a projectile and blocks one capped hit before ordinary shields', () => {
  const { sim, h, foe, advance } = duel(1)
  foe.x = 66
  sim.input(foe.id, { target: h.id, attack: true })
  advance(4)
  assert.ok(sim.events.some(e => e.kind === 'attack' && e.flight > 0))
  sim.input(foe.id, { stop: true })
  sim.slow(h, 0.6, 2)
  h.root = 1
  assert.ok(cast(sim, h, 3))
  assert.equal(h.stars, 0, 'casting W with no target in the circle gives no stars')
  assert.ok(!h.root && !h._slow && !canAttack(foe, h))
  assert.ok(!canTargetSpell(foe, { target: 'hero' }, h))
  sim.stun(h, 2)
  sim.slow(h, 0.4, 1)
  advance(6)
  assert.ok(!h.stun && !h._slow && h.untargetable && h.hp === h.maxHp)
  advance(1)
  assert.equal(h.untargetable, 0)
  assert.equal(h.field.guard, 95)
  sim.shield(h, 30, 2)
  assert.equal(sim.damage(foe, h, 140, true), 15)
  assert.equal(h.shield, 0)
  assert.equal(sim.damage(foe, h, 40), 40)
})

test('W edge hits once per enemy, weakens damage reduction for three seconds and protects only inside', () => {
  const { sim, h, foe, advance } = duel()
  foe.armor = 0.2
  assert.ok(cast(sim, h, 3))
  assert.equal(foe.maxHp - foe.hp, 36)
  assert.equal(h.stars, 1)
  advance(7)
  h.x = 55
  assert.equal(sim.damage(foe, h, 40), 40)
  h.x = 60
  assert.equal(sim.damage(foe, h, 40), 0)
  assert.equal(sim.damage(foe, h, 40), 40)
  foe.x = 63.2
  advance(1)
  assert.equal(foe._slow, 0.9)
  assert.equal(h.stars, 2)
  assert.equal(sim.damage(h, foe, 100), 88)
  const hp = foe.hp
  foe.x = 61.5
  advance(1)
  foe.x = 63.2
  advance(10)
  assert.equal(foe.hp, hp)
  assert.equal(h.stars, 2)
  advance(50)
  assert.ok(!foe.buffs.fracture && !foe._slow && !h.field)
})

test('E resets the attack interval, survives a cancelled swing and gives one normal star on release', () => {
  const { sim, h, foe, advance } = duel()
  h.attackCd = 0.8
  foe.x = 64
  sim.input(0, { cast: { skill: 1, x: 0, y: 0 } })
  advance(1)
  assert.deepEqual([h.attackCd, h.empower, h.range, h.stars], [0, 3, 4.2, 0])
  sim.input(0, { attack: true, target: 5 })
  advance(1)
  sim.input(0, { stop: true })
  assert.ok(h.empower && !h._swing)
  sim.input(0, { attack: true, target: 5 })
  advance(4)
  assert.ok(sim.events.some(e => e.kind === 'attack' && e.empowered))
  assert.deepEqual([h.empower, h.range, h.stars, foe.maxHp - foe.hp], [0, 2.1, 1, h.atk + 20])
  h.cd[1] = 0
  sim.input(0, { stop: true })
  assert.ok(cast(sim, h, 1))
  advance(60)
  assert.deepEqual([h.empower, h.range], [0, 2.1])
})

test('R spends six stars, counts its own hits and applies per-cut hero falloff in a fixed direction', () => {
  const { sim, h, foe, advance, fill } = duel()
  const creep = sim.units.find(u => u.kind === 'monster')
  Object.assign(creep, { x: h.x + 3, y: h.y, stun: 2 })
  const extra = [1, 2, 3].map(i => sim.add({
    kind: 'hero', team: 1, hp: 1000, r: 0.6, x: 58, y: h.y - 1 + i, buffs: {}, _hitBy: new Map(),
  }))
  const { atk } = h
  fill()
  assert.ok(cast(sim, h, 2, 4, 0))
  assert.deepEqual([h.stars, h.atk, h.untargetable], [2, atk, 0.9])
  assert.ok(!cast(sim, h, 4, 0, 4))
  assert.equal(sim.damage(foe, h, 1000), 0)
  const hit = 40 + 0.38 * 17
  assert.equal(foe.maxHp - foe.hp, Math.round(hit))
  assert.equal(creep.maxHp - creep.hp, Math.round(hit))
  assert.equal(extra[0].hp, 1000)
  sim.input(0, { x: -1, y: 0 })
  for (const [i, scale] of [0.85, 0.7, 0.7, 1].entries()) {
    if (i < 3) extra[i].x = 64
    else for (const u of extra) u.x = 58
    const hp = foe.hp
    advance(4)
    assert.equal(hp - foe.hp, Math.round(hit * scale))
    assert.equal(h.x, 60)
  }
  const hp = foe.hp
  advance(2)
  assert.ok(!h.untargetable && h.x < 60 && h.cd[2] > 35)
  assert.equal(h.stars, 6)
  assert.ok(!cast(sim, h, 2), 'reaching six again cannot bypass cooldown')
  assert.equal(foe.hp, hp)
})

test('W grants its sixth star only on contact and a single-target R builds exactly five new stars', () => {
  const { sim, h, foe, advance } = duel()
  for (let i = 0; i < 4; i++) passive(sim, h, foe)
  assert.ok(cast(sim, h, 3))
  advance(8)
  assert.equal(h.stars, 5)
  assert.ok(!cast(sim, h, 2, 1, 0))
  foe.x = 63.2
  advance(1)
  assert.equal(h.stars, 6)
  assert.ok(cast(sim, h, 2, 1, 0))
  assert.equal(h.stars, 1)
  advance(18)
  assert.equal(h.stars, 5)
})

test('a tapped R favours a reachable enemy over a low-health hero beyond its flat end', () => {
  const { sim, h, foe, fill } = duel()
  Object.assign(foe, { x: h.x + 6, hp: 15 })
  const near = sim.add({
    kind: 'hero', team: 1, hp: 1000, r: 0.6, x: h.x, y: h.y + 4.6, buffs: {}, _hitBy: new Map(),
  })
  fill()
  assert.ok(cast(sim, h, 2))
  assert.ok(near.hp < 1000)
  assert.equal(foe.hp, 15)
})

test('W can evade a pending kick but cannot be started while stunned', () => {
  const { sim, h, foe, advance } = duel(6)
  sim.stun(h, 0.1)
  assert.ok(!cast(sim, h, 3))
  advance(2)
  assert.ok(cast(sim, foe, 2, -2, 0))
  assert.ok(h.root)
  assert.ok(cast(sim, h, 3))
  advance(6)
  assert.ok(!h.airborne && !h.root && h.hp === h.maxHp)
})

test('an empty W avoids an incoming wave without earning a star or revealing the caster with a mark', () => {
  const { sim, h, foe, advance } = duel(6)
  foe.x = 66
  assert.ok(cast(sim, foe, 0, -6, 0))
  advance(6)
  assert.ok(foe._wave)
  assert.ok(cast(sim, h, 3))
  advance(7)
  assert.equal(h.hp, h.maxHp)
  assert.equal(h.stars, 0)
  assert.equal(foe.qTarget, null)
  assert.equal(foe.recast[0], 0)
})

test('Q never reveals a landing in brush, but visible ground markers outlast sight of their owner', () => {
  const { sim, h, foe, advance } = duel()
  const { x, y } = map.brush[12]
  const start = { x: x + 3, y: y + 3 }
  Object.assign(h, start)
  Object.assign(foe, { x: x + 7, y: y + 6 })
  assert.ok(sim.visible(1, h))
  assert.ok(cast(sim, h, 3))
  advance(8)
  assert.ok(cast(sim, h, 0, -3, -3))
  const { units, events } = sim.snapshot(1)
  assert.ok(units[0].hidden)
  assert.deepEqual([units[0].x, units[0].y], [-1, -1])
  assert.deepEqual(units[0].anchor, start)
  assert.deepEqual([units[0].field.x, units[0].field.y], [start.x, start.y])
  assert.ok(!events.some(e => e.kind === 'cast' && e.skill === 0))
  foe.x = start.x + 17
  const hidden = sim.snapshot(1).units[0]
  assert.equal(hidden.field, null)
  assert.equal(hidden.anchor, null)
})

test('death ends star buffs and the two-step window, and fog hides the return address', () => {
  const { sim, h, foe, advance, fill } = duel()
  const { x, y } = map.brush[12]
  Object.assign(h, { x, y })
  Object.assign(foe, { x: x + 7, y: y + 6 })
  assert.ok(!sim.visible(1, h))
  assert.ok(cast(sim, h, 0, 4, 4))
  assert.ok(cast(sim, h, 0, 3, 3))
  assert.ok(sim.visible(1, h))
  assert.equal(sim.snapshot(1).units[0].anchor, null)
  assert.ok(sim.snapshot(0).units[0].anchor)
  assert.ok(cast(sim, h, 0))
  assert.ok(!sim.snapshot(1).events.some(e => e.kind === 'cast' && e.second))
  h.cd[0] = 0
  assert.ok(cast(sim, h, 0, 2, 2))
  assert.ok(cast(sim, h, 1))
  fill()
  sim.damage(foe, h, 9999)
  assert.ok(h.cd[0] && !h.stars && !h.anchor && !h.empower)
  advance(230)
  assert.ok(h.hp && !h.stars && h.atk === h.baseAtk && h.range === 2.1)
})
