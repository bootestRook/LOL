import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { brushAt, map } from '../shared/map.js'

const { x, y, r } = map.brush[12]
const edge = r / Math.SQRT2

// One step left crosses the river brush boundary without leaving melee range.
function lane() {
  const sim = new Simulation(Array.from({ length: 10 }, (_, id) => ({ hero: id % 5, bot: false })))
  sim.spawnWave()
  const melee = (team) => sim.units.find((u) =>
    u.kind === 'minion' && u.lane === 1 && u.type === 'melee' && u.team === team)
  const hero = Object.assign(sim.heroes[1], { x: x + edge + 0.1, y: y + edge })
  const guard = Object.assign(melee(1), { x: hero.x + 1.15, y: hero.y, _step: 4 })
  function enter() {
    assert.equal(brushAt(hero.x, hero.y), -1)
    sim.input(hero.id, { attack: false, x: -1 })
    sim.tick()
    sim.input(hero.id, { stop: true })
    assert.notEqual(brushAt(hero.x, hero.y), -1)
    assert.equal(brushAt(guard.x, guard.y), -1)
    assert.ok(Math.hypot(hero.x - guard.x, hero.y - guard.y) < guard.range + hero.r)
  }
  return { sim, hero, guard, enter, melee }
}

test('a melee hit cannot keep its victim visible across a brush edge, and the minion resumes its route', () => {
  const { sim, hero, guard, enter } = lane()
  sim.tick()
  assert.equal(guard.target, hero.id)
  assert.equal(hero.hp, hero.maxHp)
  for (let i = 0; i < 4; i++) sim.tick()
  assert.ok(hero.hp < hero.maxHp)
  const goal = guard._path[guard._step]
  const distance = () => Math.hypot(goal.x - guard.x, goal.y - guard.y)
  const before = distance()
  enter()
  assert.equal(sim.visible(guard.team, hero), false)
  assert.equal(guard.target, null)
  assert.ok(distance() < before)
})

function skirmish() {
  const scene = lane()
  const { sim, hero, guard, melee } = scene
  const defender = Object.assign(sim.heroes[5], { x: hero.x + 3.2, y: hero.y })
  const ally = Object.assign(melee(0), { x: guard.x, y: guard.y + 1.2 })
  sim.tick()
  assert.equal(guard.target, ally.id)
  return { ...scene, defender, ally }
}

for (const warded of [false, true]) {
  test('minion help aggro ends on sight loss and stays cleared after exiting ' +
    (warded ? 'a formerly warded brush' : 'an unwarded brush'), () => {
    const { sim, hero, guard, ally, defender, enter } = skirmish()
    if (warded) sim.input(defender.id, { ward: { x, y } })
    sim.input(hero.id, { attack: true, target: defender.id })
    for (let i = 0; i < 12 && defender.hp === defender.maxHp; i++) sim.tick()
    assert.ok(defender.hp < defender.maxHp)
    assert.equal(guard.target, hero.id)
    enter()
    if (warded) {
      assert.equal(guard.target, hero.id)
      defender.ward.remaining = 0.05
      sim.tick()
    }
    assert.equal(sim.visible(guard.team, hero), false)
    assert.equal(guard.target, ally.id)
    sim.input(hero.id, { x: 1 })
    sim.tick()
    assert.equal(sim.visible(guard.team, hero), true)
    assert.equal(guard.target, ally.id)
  })
}

test('an untargeted spell hitting a champion does not pull minions off the wave', () => {
  const { sim, hero, guard, ally, defender } = skirmish()
  sim.input(hero.id, { learn: 3, cast: { skill: 3, ground: { x: defender.x, y: defender.y } } })
  for (let i = 0; i < 16; i++) {
    sim.tick()
    assert.equal(guard.target, ally.id)
  }
  assert.ok(defender.hp < defender.maxHp)
})

test('a stunned minion forgets the hidden attacker before the stun ends', () => {
  const { sim, hero, guard, ally, defender, enter } = skirmish()
  sim.input(hero.id, { attack: true, target: defender.id })
  for (let i = 0; i < 12 && defender.hp === defender.maxHp; i++) sim.tick()
  assert.equal(guard.target, hero.id)
  sim.stun(guard, 0.15)
  enter()
  assert.notEqual(guard.target, hero.id)
  sim.input(hero.id, { x: 1 })
  sim.tick()
  sim.tick()
  assert.equal(guard.stun, 0)
  assert.equal(guard.target, ally.id)
})
