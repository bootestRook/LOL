import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { waveStats } from '../server/waves.js'
import { blocked } from '../shared/map.js'

const match = () => new Simulation(
  Array.from({ length: 10 }, (_, i) => ({ hero: i % 5, name: String(i), bot: false })),
)
const minions = (sim) => sim.units.filter((u) => u.kind === 'minion')
const normal = ['melee', 'melee', 'melee', 'ranged', 'ranged', 'ranged']
const siege = ['melee', 'melee', 'melee', 'cannon', 'ranged', 'ranged', 'ranged']
const types = (wave, team, lane) =>
  wave.filter((m) => m.team === team && m.lane === lane).map((m) => m.type)

test('heroes start 50% faster while movement gear keeps its original scale', () => {
  const sim = match()
  const speeds = [4.14, 3.9, 3.96, 4.08, 4.02]
  for (const h of sim.heroes) assert.equal(h.speed, speeds[h.type])
  for (const [id, item, bonus] of [[1, 0, 0.2], [2, 8, 0.16]]) {
    const h = sim.heroes[id]
    const base = h.speed
    sim.input(id, { buy: item })
    sim.tick()
    assert.equal(h.speed, base + bonus)
  }
})

test('01:05, 01:35, 02:05, 02:35 spawns are simultaneous across teams and lanes', () => {
  const sim = match()
  for (const at of [65, 95, 125, 155]) {
    while (sim.time < at - 0.05) sim.tick()
    if (at === 65) assert.equal(minions(sim).length, 0)
    assert.equal(sim.nextWave, at)
    const before = new Set(minions(sim))
    sim.tick()
    assert.equal(sim.time, at)
    const wave = minions(sim).filter((m) => !before.has(m))
    const expected = at === 125 ? siege : normal
    assert.equal(wave.length, 6 * expected.length)
    for (const team of [0, 1]) {
      for (const lane of [0, 1, 2]) assert.deepEqual(types(wave, team, lane), expected)
    }
    const hp = at === 155 ? { melee: 499.3, ranged: 302 } : { melee: 477, ranged: 296, cannon: 912 }
    for (const m of wave) {
      assert.equal(m.hp, hp[m.type])
      assert.equal(m.maxHp, m.hp)
      assert.equal(m.speed, 2.6)
      assert.ok(!blocked(m.x, m.y, m.r))
    }
    for (const m of minions(sim)) {
      if (before.has(m)) assert.equal(m.maxHp, { melee: 477, ranged: 296, cannon: 912 }[m.type])
    }
  }
})

test('without heroes, all three opening waves meet near the middle of their route', () => {
  const sim = match()
  const contact = new Map()
  while (sim.time < 100 && contact.size < 3) {
    sim.tick()
    for (const m of minions(sim)) {
      if (m.hp < m.maxHp && !contact.has(m.lane)) contact.set(m.lane, sim.time)
    }
  }
  assert.ok(contact.get(1) > 83 && contact.get(1) < 88)
  for (const lane of [0, 2]) assert.ok(contact.get(lane) > 94 && contact.get(lane) < 99)
})

test('cannon transitions at 15:05 and 25:05 preserve the legacy wave numbering', () => {
  const cannons = Array.from({ length: 52 }, (_, i) => i + 1).filter((i) => waveStats(i).hasCannon)
  assert.deepEqual(cannons, [
    3, 6, 9, 12, 15, 18, 21, 24, 27,
    29, 31, 33, 35, 37, 39, 41, 43, 45, 47,
    49, 50, 51, 52,
  ])
})

test('HP grows every three waves, with separate progression and caps per class', () => {
  const health = (wave) => {
    const stats = waveStats(wave)
    return ['melee', 'ranged', 'cannon', 'super'].map((k) => stats[k].hp)
  }
  assert.deepEqual(health(3), [477, 296, 912, 1600])
  assert.deepEqual(health(13), [568, 320, 1160, 2000])
  assert.deepEqual(health(16), [601.75, 328.25, 1247, 2100])
  assert.deepEqual(health(73), [1300, 485, 2900, 4000])
  assert.deepEqual(health(400), [1300, 485, 10850, 11500])
})

test('destroyed high-ground towers replace cannons only in the attacking team’s breached lanes', () => {
  const sim = match()
  const towers = sim.structures.filter((s) => s.team === 1 && s.tier === 3)
  towers.find((s) => s.lane === 1).hp = 0
  sim.wave = 2
  sim.spawnWave()
  const third = minions(sim)
  assert.deepEqual(types(third, 0, 1), siege.map((t) => t === 'cannon' ? 'super' : t))
  for (const lane of [0, 2]) assert.deepEqual(types(third, 0, lane), siege)
  for (const lane of [0, 1, 2]) assert.deepEqual(types(third, 1, lane), siege)
  for (const t of towers) t.hp = 0
  sim.spawnWave()
  const fourth = minions(sim).slice(third.length)
  for (const lane of [0, 1, 2]) {
    assert.deepEqual(types(fourth, 0, lane), [...normal.slice(0, 3), 'super', 'super', ...normal.slice(3)])
    assert.deepEqual(types(fourth, 1, lane), normal)
  }
  for (const m of fourth) {
    if (m.type === 'super') assert.equal(m.hp, 1700)
    assert.ok(!blocked(m.x, m.y, m.r))
    for (const u of [...fourth, ...sim.structures]) {
      if (m !== u) assert.ok(Math.hypot(m.x - u.x, m.y - u.y) >= m.r + u.r)
    }
  }
})
