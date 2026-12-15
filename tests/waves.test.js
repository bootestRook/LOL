import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { waveAt, waveStats, laneTroops } from '../server/waves.js'
import { blocked } from '../shared/map.js'

const match = () => new Simulation(
  Array.from({ length: 10 }, (_, i) => ({ hero: i % 5, name: String(i), bot: false })),
)
const minions = (sim) => sim.units.filter((u) => u.kind === 'minion')
const normal = ['melee', 'melee', 'melee', 'ranged', 'ranged', 'ranged']
const siege = ['melee', 'melee', 'melee', 'cannon', 'ranged', 'ranged', 'ranged']
const types = (wave, team, lane) =>
  wave.filter((m) => m.team === team && m.lane === lane).map((m) => m.type)
const advanceTo = (sim, at) => {
  while (sim.time < at - 1e-7) sim.tick()
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

test('heroes start 50% faster and movement items use flat or percentage bonuses', () => {
  const sim = match()
  const speeds = [4.14, 3.9, 3.96, 4.02, 3.96]
  for (const h of sim.heroes) assert.equal(h.speed, speeds[h.type])
  for (const [id, item, bonus] of [[1, 1001, 25 / 125], [2, 3009, 55 / 125]]) {
    const h = sim.heroes[id]
    h.gold = 1000
    const base = h.speed
    sim.input(id, { buy: item })
    sim.tick()
    assert.equal(h.speed, base + bonus)
  }
  const fighter = sim.heroes[0]
  fighter.gold = 2900
  sim.input(fighter.id, { buy: 3742 })
  sim.tick()
  assert.equal(fighter.speed, speeds[0] * 1.04)
  assert.equal(fighter.gearStats.slowResist, 0.15)
})

test('waves start at 00:15 and release one soldier per lane every 0.792s on the 20Hz clock', () => {
  const sim = match()
  for (const at of [15, 45, 75, 105]) {
    advanceTo(sim, at - 0.05)
    if (at === 15) assert.equal(minions(sim).length, 0)
    assert.equal(sim.nextWave, at)
    const before = new Set(minions(sim))
    const wave = () => minions(sim).filter((m) => !before.has(m))
    const expected = at === 75 ? siege : normal
    for (let i = 0; i < expected.length; i++) {
      const due = at + Math.ceil(i * 0.792 * 20) / 20
      advanceTo(sim, due - 0.05)
      assert.equal(wave().length, 6 * i)
      sim.tick()
      assert.equal(sim.time, due)
      const spawned = wave()
      for (const team of [0, 1]) {
        for (const lane of [0, 1, 2]) assert.deepEqual(types(spawned, team, lane), expected.slice(0, i + 1))
      }
    }
    const first = { melee: 465, ranged: 285, cannon: 840 }
    const hp = at === 105 ? { melee: 500, ranged: 294 } : first
    for (const m of wave()) {
      assert.equal(m.hp, hp[m.type])
      assert.equal(m.maxHp, m.hp)
      if (at === 15 || m.lane === 1) assert.equal(m.speed, 2.8)
      assert.ok(!blocked(m.x, m.y, m.r))
    }
    for (const m of minions(sim)) {
      if (before.has(m)) assert.equal(m.maxHp, first[m.type])
    }
  }
})

test('the opening columns round allied towers in order and meet in the middle of each lane', () => {
  const sim = match()
  const contact = new Map()
  while (sim.time < 56 && contact.size < 3) {
    sim.tick()
    for (const m of minions(sim)) {
      if (m._wave !== 1) continue
      if (m.hp < m.maxHp && !contact.has(m.lane)) contact.set(m.lane, sim.time)
      if (sim.time > (m.lane === 1 ? 41 : 54)) continue
      assert.ok(!blocked(m.x, m.y, m.r))
      for (const s of sim.structures) assert.ok(distance(m, s) >= m.r + s.r)
      if (m._slot === 0) continue
      const gap = distance(m, sim.byId.get(m._ahead))
      assert.ok(gap > 2 && gap < 2.3, `lane ${m.lane} gap ${gap} at ${sim.time}`)
    }
  }
  assert.ok(contact.get(1) > 41.5 && contact.get(1) < 42.5)
  for (const lane of [0, 2]) assert.ok(contact.get(lane) > 54.5 && contact.get(lane) < 55.5)
})

test('a slowed leader compresses the column without allowing followers to stack or pass', () => {
  const sim = match()
  advanceTo(sim, 20)
  const line = minions(sim).filter((m) => m.lane === 1 && m.team === 0)
  sim.slow(line[0], 0.85, 2)
  advanceTo(sim, 22.5)
  for (let i = 1; i < line.length; i++) {
    const leader = line[i - 1], follower = line[i]
    assert.ok(leader.x > follower.x && leader.y < follower.y)
    assert.ok(distance(leader, follower) > leader.r + follower.r)
  }
  const x = line[1].x
  advanceTo(sim, 23.5)
  assert.ok(line[1].x > x + 1)
})

test('the early side lane bonus decays in four stages per soldier, starting with wave two', () => {
  const sim = match()
  advanceTo(sim, 45)
  const second = minions(sim).filter((m) => m._wave === 2)
  const side = second.find((m) => m.lane === 0)
  const mid = second.find((m) => m.lane === 1)
  for (const [age, bonus] of [[0, 111], [7, 96], [14, 81], [21, 66], [25, 0]]) {
    advanceTo(sim, 45 + age)
    assert.ok(Math.abs(side.speed - (350 + bonus) / 125) < 1e-8)
    assert.equal(mid.speed, 2.8)
    if (age) {
      const follower = minions(sim).find((m) => m._ahead === side.id)
      assert.ok(follower.speed > side.speed)
    }
  }
  assert.equal(waveStats(3).sideBonus, 106.5)
  assert.equal(waveStats(29).sideBonus, 0)
})

test('wave intervals shorten to 25s at 14:15 and 20s at 30:05, thinning the corresponding ranks', () => {
  const typesFor = (wave, breached = false) =>
    laneTroops(waveStats(wave), new Set(breached ? [1] : []), 1)
  assert.deepEqual([28, 29, 30, 31, 32].map(waveAt), [825, 855, 880, 905, 930])
  assert.deepEqual([54, 55, 66, 67, 68].map(waveAt), [1480, 1505, 1780, 1805, 1825])
  assert.deepEqual(typesFor(27), siege)
  assert.deepEqual(typesFor(29), normal)
  assert.deepEqual(typesFor(30), siege.slice(1))
  assert.deepEqual(typesFor(30, true), ['super', ...normal])
  assert.deepEqual(typesFor(66), siege.slice(1))
  assert.deepEqual(typesFor(67), siege.slice(1, -1))
  assert.deepEqual(typesFor(67, true), ['super', ...normal.slice(0, -1)])
})

test('the cannon cadence changes after 15 and 25 minutes without a double cannon at 15:05', () => {
  const cannons = Array.from({ length: 57 }, (_, i) => i + 1).filter((i) => waveStats(i).hasCannon)
  assert.deepEqual(cannons, [
    3, 6, 9, 12, 15, 18, 21, 24, 27, 30,
    32, 34, 36, 38, 40, 42, 44, 46, 48, 50,
    52, 54, 55, 56, 57,
  ])
})

test('HP grows every 90 seconds of match time, with separate progression and caps per class', () => {
  const health = (wave) => {
    const stats = waveStats(wave)
    return ['melee', 'ranged', 'cannon', 'super'].map((k) => stats[k].hp)
  }
  assert.deepEqual(health(3), [465, 285, 840, 1600])
  assert.deepEqual(health(13), [605, 321, 1176, 2000])
  assert.deepEqual(health(16), [640, 330, 1260, 2100])
  assert.deepEqual(health(31), health(30))
  assert.notDeepEqual(health(32), health(31))
  assert.deepEqual(health(86), [1305, 501, 2856, 4000])
  assert.deepEqual(health(600), [1550, 600, 5880, 7600])
})

test('damage accelerates after the first four upgrades and siege bounties stop at 90 minutes', () => {
  const early = waveStats(3)
  assert.deepEqual(early.melee, { hp: 465, atk: 11, armor: 0, mr: 0, gold: 20 })
  assert.deepEqual(early.ranged, { hp: 285, atk: 21, armor: 0, mr: 0, gold: 14 })
  assert.deepEqual(early.cannon, { hp: 840, atk: 39, armor: 0, mr: 0, gold: 50 })
  assert.deepEqual(early.super, { hp: 1600, atk: 180, armor: 90, mr: -25, gold: 50 })
  assert.deepEqual([3, 4, 15, 16, 30].map(wave => waveStats(wave).cannon.atk), [39, 40.5, 45, 49, 65])
  const cap = waveStats(248)
  assert.equal(cap.cannon.gold, 110)
  assert.equal(cap.super.gold, 110)
  assert.equal(cap.melee.armor, 20)
  for (const type of ['melee', 'ranged', 'cannon', 'super']) {
    assert.deepEqual(waveStats(600)[type], cap[type])
  }
})

test('spawned soldiers keep the wave’s defenses and award their own bounty on last hit', () => {
  const sim = match()
  sim.inhibitors.find(t => t.team === 0 && t.lane === 0).hp = 0
  sim.wave = 29
  sim.spawnWave()
  advanceTo(sim, 5)
  const h = sim.heroes[0]
  for (const [type, armor, mr, gold] of [
    ['melee', 2, 0, 20], ['ranged', 0, 0, 14], ['cannon', 5, 2.5, 59], ['super', 90, -25, 59],
  ]) {
    const m = minions(sim).find(u => u.type === type && u.team === 1)
    assert.deepEqual([m.armor, m.mr, m.gold], [armor, mr, gold])
    const before = h.gold
    sim.damage(h, m, m.hp, true)
    assert.equal(h.gold - before, gold)
    assert.equal(sim.events.find(e => e.kind === 'death' && e.target === m.id).gold, gold)
  }
  assert.equal(h.cs, 4)
})

test('only destroyed inhibitors replace cannons in the attacking team’s breached lanes', () => {
  const sim = match()
  for (const s of sim.structures) if (s.team === 1 && s.tier === 3) s.hp = 0
  const inhibitors = sim.inhibitors.filter(s => s.team === 1)
  inhibitors.find(s => s.lane === 1).hp = 0
  sim.wave = 2
  sim.spawnWave()
  advanceTo(sim, 4.8)
  const third = minions(sim)
  assert.deepEqual(types(third, 0, 1), ['super', ...normal])
  for (const lane of [0, 2]) assert.deepEqual(types(third, 0, lane), siege)
  for (const lane of [0, 1, 2]) assert.deepEqual(types(third, 1, lane), siege)
  advanceTo(sim, 30)
  for (const t of inhibitors) t.hp = 0
  sim.spawnWave()
  advanceTo(sim, 35.5)
  assert.equal(types(minions(sim).filter((m) => m._wave === 4), 0, 0).length, 7)
  sim.tick()
  const fourth = minions(sim).filter((m) => m._wave === 4)
  for (const lane of [0, 1, 2]) {
    assert.deepEqual(types(fourth, 0, lane), ['super', 'super', ...normal])
    assert.deepEqual(types(fourth, 1, lane), normal)
  }
  for (const m of fourth) {
    if (m.type === 'super') assert.equal(m.hp, 1700)
    assert.ok(!blocked(m.x, m.y, m.r))
    for (const u of [...fourth, ...sim.structures]) {
      if (m !== u && u.hp) assert.ok(distance(m, u) >= m.r + u.r)
    }
  }
})
