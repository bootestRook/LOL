import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'

const match = () => new Simulation(Array.from({ length: 10 }, (_, i) => ({ hero: i % 5, bot: false })))

function kill(sim, source, target) {
  assert.ok(sim.damage(source, target, target.hp, true) > 0)
  const e = sim.events.at(-1)
  assert.equal(e.kind, 'kill')
  return e
}

test('an execution leaves first blood available and a tower finish credits the last hero', () => {
  const sim = match()
  const h = sim.heroes
  const monster = sim.units.find((u) => u.kind === 'monster')
  const tower = sim.structures.find((u) => u.team === 0 && u.kind === 'tower')
  const death = kill(sim, monster, h[5])
  assert.deepEqual(
    [death.sourceKind, death.firstBlood, death.multiKill, death.streak, death.gold],
    ['monster', false, 0, 0, 0],
  )
  sim.damage(h[0], h[6], 10)
  const first = kill(sim, tower, h[6])
  assert.deepEqual([first.sourceKind, first.src, first.team, first.firstBlood], ['hero', 0, 0, true])
  assert.equal(kill(sim, tower, h[7]).firstBlood, false)
  assert.deepEqual(sim.kills, [1, 0])
})

test('both teams see one first blood and one ace in a single tick, and the sixth kill restarts the chain', () => {
  const sim = match()
  const h = sim.heroes
  for (const target of h.slice(5)) kill(sim, h[0], target)
  for (const team of [0, 1]) {
    const events = sim.snapshot(team).events.filter((e) => e.kind === 'kill')
    assert.deepEqual(events.map((e) => e.firstBlood), [true, false, false, false, false])
    assert.deepEqual(events.map((e) => e.multiKill), [1, 2, 3, 4, 5])
    assert.deepEqual(events.map((e) => e.ace), [false, false, false, false, true])
  }
  const ticks = h[5].respawn * 20
  for (let i = 0; i < ticks; i++) sim.tick()
  const next = kill(sim, h[0], h[5])
  assert.deepEqual([next.multiKill, next.streak, next.ace], [1, 6, false])
})

test('each kill refreshes the ten-second window independently of the bounty streak', () => {
  const sim = match()
  const h = sim.heroes
  for (const [i, time] of [0, 10, 20, 30.05].entries()) {
    sim.time = time
    const e = kill(sim, h[0], h[5 + i])
    assert.equal(e.multiKill, [1, 2, 3, 1][i])
    assert.equal(e.streak, i + 1)
  }
  assert.equal(kill(sim, h[9], h[0]).bounty, 150)
})

test('a projectile that lands after the shooter dies still scores, starting a new chain', () => {
  const sim = match()
  const archer = Object.assign(sim.heroes[1], { x: 60, y: 60 })
  const foe = Object.assign(sim.heroes[5], { x: 65, y: 60, hp: 1 })
  kill(sim, archer, sim.heroes[6])
  sim.input(archer.id, { attack: true, target: foe.id })
  for (let i = 0; i < 20; i++) {
    sim.tick()
    if (sim.events.some((e) => e.kind === 'attack' && e.src === archer.id)) kill(sim, foe, archer)
    if (!foe.hp) break
  }
  assert.equal(archer.hp, 0)
  const e = sim.events.find((e) => e.kind === 'kill' && e.target === foe.id)
  assert.deepEqual([e.src, e.multiKill, e.streak, archer.k], [archer.id, 1, 1, 2])
})

test('a duel awards first blood without calling a team wipe for one death', () => {
  const seats = Array(10).fill(null)
  seats[3] = { hero: 1, bot: false }
  seats[9] = { hero: 2, bot: false }
  const sim = new Simulation(seats)
  const e = kill(sim, sim.byId.get(9), sim.byId.get(3))
  assert.deepEqual([e.src, e.target, e.firstBlood, e.ace], [9, 3, true, false])
})
