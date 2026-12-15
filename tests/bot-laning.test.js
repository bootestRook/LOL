import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { think } from '../server/bots.js'
import { map } from '../shared/map.js'

test('both teams leave all three gates without colliding with the tower or inhibitor', () => {
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  for (const [lane, role] of [0, 2, 3].entries()) {
    const seats = Array(10).fill(null)
    for (const id of [0, 5]) seats[id] = { hero: 2, lane: role, bot: true }
    const sim = new Simulation(seats)
    const gates = sim.structures.filter(t => t.lane === lane && (t.kind === 'inhibitor' || t.tier === 3))
    const opening = sim.nextWave
    while (sim.time < opening) {
      sim.tick()
      for (const t of gates) {
        const hero = sim.heroes[t.team]
        assert.ok(distance(hero, t) > hero.r + t.r)
      }
    }
    for (const t of gates) {
      const home = map.spawns[t.team]
      assert.ok(distance(sim.heroes[t.team], home) > distance(t, home))
    }
  }
})

test('a mid laner farms their wave before rotating to a distant epic', () => {
  const sim = new Simulation([{ hero: 2, lane: 2, bot: true }])
  const center = map.size / 2
  const mage = Object.assign(sim.heroes[0], { x: center, y: center, level: 4 })
  sim.time = 300
  sim.spawnWave()
  const mid = sim.units.find(u => u.kind === 'minion' && u.lane === 1 && u.team === 0)
  Object.assign(mid, { x: mage.x - 2, y: mage.y + 2 })
  const lane = think(sim, mage)
  assert.ok(lane.x > 0 && lane.y < 0)
  mid.hp = 0
  const pit = think(sim, mage)
  assert.ok(pit.x < 0 && pit.y < 0)
})

test('the jungler finishes clearing nearby camps before committing to an epic', () => {
  const sim = new Simulation([{ hero: 2, lane: 1, bot: true }])
  const blue = map.camps.find(p => p.kind === 'blue')
  const jungler = Object.assign(sim.heroes[0], { x: blue.x, y: blue.y + 4, level: 3 })
  sim.time = 200
  const camp = sim.units.find(u => u.home === blue)
  assert.equal(think(sim, jungler).target, camp.id)
  jungler.level = 5
  assert.equal(think(sim, jungler).target, camp.id)
  jungler.level = 6
  const rotate = think(sim, jungler)
  assert.equal(rotate.attack, false)
  assert.ok(rotate.y < 0)
})
