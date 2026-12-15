import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { map, blocked, brushAt, clearLine, move, pathfind } from '../shared/map.js'
import { contact } from '../shared/aim.js'
import { troops } from '../server/minions.js'
import { Simulation } from '../server/simulation.js'
import { gates } from '../client/environment/paving.js'

test('each lane connects the two cores with room for waves and ordered towers', () => {
  assert.equal(map.lanes.length, 3)
  map.lanes.forEach((path, lane) => {
    assert.deepEqual(path[0], map.cores[0])
    assert.deepEqual(path.at(-1), map.cores[1])
    const towers = []
    const row = map.towers.filter(t => t.lane === lane)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i]
      assert.ok(clearLine(a, b, 4))
      for (const t of row) {
        if (Math.hypot(t.x - b.x, t.y - b.y) < map.laneWidths[lane] / 2) {
          assert.ok(!blocked(t.x, t.y, 2.18))
          towers.push(t)
        }
      }
    }
    assert.deepEqual(
      towers.map((t) => [t.team, t.tier]),
      [
        [0, 3],
        [0, 2],
        [0, 1],
        [1, 1],
        [1, 2],
        [1, 3],
      ],
    )
  })
})

test('the river and every painted jungle trail stay open around bends', () => {
  for (const line of [map.river, ...map.trails]) {
    const radius = line === map.river ? 3 : 1
    for (let i = 1; i < line.length; i++) {
      assert.ok(clearLine(line[i - 1], line[i], radius), JSON.stringify(line.slice(i - 1, i + 1)))
    }
  }
})

test('both teams can reach every camp and bush over unobstructed path segments', () => {
  map.brush.forEach(({ x, y }, i) => assert.equal(brushAt(x, y), i))
  for (const spawn of map.spawns) {
    assert.equal(brushAt(spawn.x, spawn.y), -1)
    for (const target of [...map.camps, ...map.brush]) {
      let from = spawn
      for (const to of pathfind(spawn, target)) {
        assert.ok(clearLine(from, to))
        from = to
      }
      assert.deepEqual(from, { x: target.x, y: target.y })
    }
  }
})

test('each grass strip is clear of cliffs and grants shared vision from end to end', () => {
  map.brush.forEach(({ x, y, r, dx, dy }, i) => {
    const a = { x: x - dx, y: y - dy }
    const b = { x: x + dx, y: y + dy }
    assert.ok(clearLine(a, b, r))
    const scale = (r - 0.01) / Math.hypot(dx, dy)
    assert.equal(brushAt(a.x - scale * dx, a.y - scale * dy), i)
    assert.equal(brushAt(b.x + scale * dx, b.y + scale * dy), i)
    assert.equal(brushAt(x - 1.1 * scale * dy, y + 1.1 * scale * dx), -1)
  })
})

test('each jungle holds four regular camps and two buffs away from the main roads', () => {
  for (const team of [0, 1]) {
    const camps = map.camps.filter((p) =>
      ['red', 'blue', 'small'].includes(p.kind) && (p.x < p.y ? 0 : 1) === team,
    )
    assert.deepEqual(camps.map((p) => p.kind).sort(), ['blue', 'red', 'small', 'small', 'small', 'small'])
    for (const camp of camps) {
      assert.ok(!blocked(camp.x, camp.y, 2.7))
      assert.equal(brushAt(camp.x, camp.y), -1)
    }
  }
})

test('both epic dens open to the river and have solid back walls', () => {
  for (const kind of ['dragon', 'titan']) {
    const den = map.camps.find((p) => p.kind === kind)
    const delta = kind === 'dragon' ? 9 : -9
    assert.equal(den.x + den.y < map.size, kind === 'titan')
    const mouth = { x: den.x + delta, y: den.y - delta }
    const back = { x: den.x - delta, y: den.y + delta }
    assert.ok(!blocked(den.x, den.y, 5))
    assert.ok(clearLine(den, mouth, 2.8))
    assert.ok(!clearLine(den, back))
    assert.ok(pathfind(den, back).length > 1)
  }
})

test('fast movement cannot tunnel through a cliff and angled contact slides along it', () => {
  const stop = move({ x: 15, y: 107.5 }, 18, 0)
  assert.ok(!blocked(stop.x, stop.y))
  assert.ok(Math.abs(stop.x - (21.25 - 2.875 - 0.6)) < 0.001)
  const slide = move({ x: 15, y: 108.5 }, 6, 0)
  assert.ok(!blocked(slide.x, slide.y))
  assert.ok(slide.y > 109)
  const detour = pathfind(stop, { x: 27.5, y: 101.25 })
  assert.ok(detour.length > 1)
  assert.ok(clearLine(stop, detour[0]))
})

test('a destination inside a cliff resolves to a nearby walkable point', () => {
  const target = map.walls[0]
  const last = pathfind(map.spawns[0], target).at(-1)
  assert.ok(!blocked(last.x, last.y))
  assert.ok(Math.hypot(last.x - target.x, last.y - target.y) < target.r + 3)
})

test('roundoff on a tangent waypoint never traps a bot on a zero-length leg', () => {
  // At x = 43.5 the grid edge just grazes the cliff centred at (47.5, 86.25).
  const start = { x: 43.50000000000001, y: 85.5 }
  const end = { x: 43.5, y: 87 }
  const radius = 0.5
  assert.ok(clearLine(start, end, radius))
  assert.ok(!clearLine(start, end, radius + 0.001))
  const [next] = pathfind(start, map.cores[0], radius)
  assert.ok(Math.hypot(next.x - start.x, next.y - start.y) > 0.1)
  assert.ok(clearLine(start, next, radius))
})

test('both courtyards leave open ground between the fountain steps, core and guards', () => {
  // Measure from the edges of the painted steps and plinths in paving.js.
  const steps = map.fountainRadius + 4 * 0.55
  const corePlinth = 3.83, towerPlinth = 2.18
  for (const [team, core] of map.cores.entries()) {
    const gap = (p, radius) => Math.hypot(p.x - core.x, p.y - core.y) - corePlinth - radius
    assert.ok(gap(map.spawns[team], steps) >= 3.8)
    for (const guard of map.baseTowers.filter(t => t.team === team)) {
      assert.ok(gap(guard, towerPlinth) >= 3.4)
    }
  }
})

test('each inhibitor and high-ground tower share a gate axis in siege order', () => {
  assert.equal(map.inhibitors.length, 6)
  for (const p of map.inhibitors) {
    const tower = map.towers.find(t => t.team === p.team && t.lane === p.lane && t.tier === 3)
    const core = map.cores[p.team]
    const court = map.courts[p.team]
    const gate = gates[p.team ? 2 - p.lane : p.lane]
    const side = p.team ? -1 : 1
    const dx = side * Math.cos(gate.angle), dy = side * Math.sin(gate.angle)
    for (const b of [tower, p]) {
      assert.ok(map.lanes[p.lane].some(q => q.x === b.x && q.y === b.y))
      if (p.lane === 1) assert.equal(b.x + b.y, map.size)
      const x = b.x - court.x, y = b.y - court.y
      assert.ok(Math.abs(y * dx - x * dy - gate.offset) < 1e-6)
      assert.ok(x * dx + y * dy + 2.18 < gate.start)
    }
    if (p.lane === 1) {
      for (const guard of map.baseTowers.filter(t => t.team === p.team))
        assert.ok(Math.hypot(guard.x - p.x, guard.y - p.y) > 17)
    }
    assert.ok(Math.hypot(tower.x - p.x, tower.y - p.y) > 7)
    assert.ok(Math.hypot(tower.x - core.x, tower.y - core.y) > Math.hypot(p.x - core.x, p.y - core.y))
  }
})

test('even a super minion clears every building on the way out of either base', () => {
  const buildings = new Simulation([]).structures.filter(t => t.kind !== 'core')
  for (const path of map.wavePaths) {
    assert.deepEqual(path[0], map.cores[0])
    assert.deepEqual(path.at(-1), map.cores[1])
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i]
      assert.ok(clearLine(a, b, troops.super.r))
      for (const t of buildings) assert.equal(contact(t, a, b, troops.super.r), Infinity)
    }
  }
})

test('the two guards mirror each other across the map and leave the fountain clear', () => {
  const sim = new Simulation([])
  const guards = sim.structures.filter(t => t.tier === 4)
  for (const team of [0, 1]) {
    const pair = guards.filter(t => t.team === team)
    assert.equal(pair.length, 2)
    const [a, b] = pair
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r)
    const spawn = map.spawns[team]
    for (const t of pair) {
      assert.ok(guards.some(g => g.team !== team && g.x === map.size - t.x && g.y === map.size - t.y))
      assert.ok(Math.hypot(t.x - spawn.x, t.y - spawn.y) > map.fountainRadius + t.r)
    }
  }
})

test('shopping, healing and hostile fountain damage include the rim and stop just beyond it', () => {
  for (const [team, spawn] of map.spawns.entries()) {
    for (const offset of [0, 0.01]) {
      const sim = new Simulation([{ hero: 0 }, null, null, null, null, { hero: 0 }])
      const d = (team ? -1 : 1) * (map.fountainRadius + offset)
      const ally = Object.assign(sim.heroes[team], { x: spawn.x + d, y: spawn.y, hp: 300 })
      const enemy = Object.assign(sim.heroes[1 - team], { x: spawn.x, y: spawn.y - d, hp: 300 })
      sim.tick()
      assert.ok(offset ? ally.hp === 300 : ally.hp > 300)
      assert.ok(offset ? enemy.hp === 300 : enemy.hp < 300)
      const hp = ally.hp
      sim.buy(ally, 1028)
      sim.buy(enemy, 1028)
      assert.deepEqual(ally.items, offset ? [] : [1028])
      assert.equal(ally.hp, hp + (offset ? 0 : 150))
      assert.deepEqual(enemy.items, [])
    }
  }
})
