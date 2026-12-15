import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createOrders } from '../client/orders.js'
import { Simulation } from '../server/simulation.js'
import { map } from '../shared/map.js'

for (const id of [0, 5]) {
  test(`one ground order from fountain seat ${id} reaches each lane crossing past live buildings`, t => {
    // The order timeout has to see the same elapsed time as the simulation.
    let now = 0
    t.mock.method(performance, 'now', () => now)
    for (const [lane, road] of map.lanes.entries()) {
      const seats = Array(10).fill(null)
      seats[id] = { hero: 0 }
      const sim = new Simulation(seats)
      const hero = sim.byId.get(id)
      const goal = road.find(p => p.x === p.y)
      const remaining = () => Math.hypot(hero.x - goal.x, hero.y - goal.y)
      const deadline = remaining() / hero.speed + 3
      let { units } = sim.snapshot(hero.team)
      const orders = createOrders(
        cmd => sim.input(id, cmd),
        () => units.find(u => u.id === id),
        () => units,
      )
      orders.issue(goal, null, false)
      while (orders.destination() && sim.time < deadline) {
        sim.tick()
        now += 50
        units = sim.snapshot(hero.team).units
        orders.update()
      }
      assert.ok(remaining() < 0.02, `lane ${lane} stopped ${remaining()} m short`)
      assert.equal(orders.destination(), null)
    }
  })
}
