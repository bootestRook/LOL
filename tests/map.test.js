import test from 'node:test'
import assert from 'node:assert/strict'
import { map, blocked, brushAt, clearLine, move, pathfind } from '../shared/map.js'

test('each lane connects the two cores with room for waves and ordered towers', () => {
  assert.equal(map.lanes.length, 3)
  map.lanes.forEach((path, lane) => {
    assert.deepEqual(path[0], map.cores[0])
    assert.deepEqual(path.at(-1), map.cores[1])
    for (let i = 1; i < path.length; i++) assert.ok(clearLine(path[i - 1], path[i], 3.5))
    const towers = path.flatMap((p) =>
      map.towers.filter((t) => t.lane === lane && t.x === p.x && t.y === p.y),
    )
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
  const stop = move({ x: 12, y: 89 }, 14, 0)
  assert.ok(!blocked(stop.x, stop.y))
  assert.ok(stop.x > 14 && stop.x < 15)
  const slide = move({ x: 12, y: 89.8 }, 6, 0)
  assert.ok(!blocked(slide.x, slide.y))
  assert.ok(slide.y > 90)
  const detour = pathfind(stop, { x: 23, y: 74 })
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
  const start = { x: 72.00000000000001, y: 28.5 }
  assert.ok(clearLine(start, { x: 72, y: 30 }))
  const [next] = pathfind(start, map.cores[0])
  assert.ok(Math.hypot(next.x - start.x, next.y - start.y) > 0.1)
  assert.ok(clearLine(start, next))
})
