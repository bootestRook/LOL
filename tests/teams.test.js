import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { addPlayer, createRoom, finishDraft, rosterAction } from '../server/roster.js'
import { waveStats } from '../server/waves.js'
import { map } from '../shared/map.js'

test('empty seats stay empty and noncontiguous players retain control through takeovers', () => {
  const seats = Array(10).fill(null)
  seats[3] = { hero: 2, lane: 0, bot: false, name: '沧岚' }
  seats[9] = { hero: 2, lane: 3, bot: false, name: '赤霄' }
  const sim = new Simulation(seats)
  for (const team of [0, 1]) {
    const roster = sim.snapshot(team).units.filter((u) => u.kind === 'hero')
    assert.deepEqual(roster.map((u) => [u.id, u.team, u.lane, u.type, u.bot]), [
      [3, 0, 0, 2, false], [9, 1, 3, 2, false],
    ])
  }
  assert.ok(sim.structures.every((u) => u.id >= 10))
  const blue = sim.byId.get(3), red = sim.byId.get(9)
  const blueStart = blue.x, redStart = red.x
  sim.input(0, { x: 1 })
  sim.input(9, { x: -1 })
  sim.tick()
  assert.equal(blue.x, blueStart)
  assert.ok(red.x < redStart)
  sim.setBot(9, true)
  assert.ok(red.bot && !blue.bot)
  sim.setBot(9, false)
  assert.ok(!red.bot)
  sim.input(9, { x: 1 })
  sim.tick()
  assert.equal(red.x, redStart)
})

test('assists, ace and core victory use occupied seat IDs on uneven teams', () => {
  const seats = Array(10).fill(null)
  seats[1] = { hero: 1, bot: false }
  seats[4] = { hero: 0, bot: false }
  seats[5] = { hero: 3, bot: false }
  seats[6] = { hero: 1, bot: false }
  seats[9] = { hero: 2, bot: false }
  const sim = new Simulation(seats)
  const victim = sim.byId.get(4), helper = sim.byId.get(6), killer = sim.byId.get(9)
  const first = sim.byId.get(1)
  sim.damage(sim.byId.get(5), first, first.hp)
  sim.damage(helper, victim, 20)
  sim.damage(killer, victim, victim.hp)
  const [opening, kill] = sim.snapshot(1).events.filter((e) => e.kind === 'kill')
  assert.equal(opening.ace, false)
  assert.equal(kill.src, 9)
  assert.ok(kill.ace)
  assert.deepEqual([killer.k, helper.a, victim.d], [1, 1, 1])
  assert.deepEqual(sim.kills, [0, 2])
  const core = sim.cores[0]
  core.locked = false
  sim.damage(killer, core, core.hp)
  assert.equal(sim.snapshot(0).winner, 1)
})

test('one champion follows all five draft roles regardless of seat position', () => {
  // Check the opening routes as the first mid wave passes the inner tower, before lane combat.
  const { at, speed } = waveStats(1)
  const inner = map.towers.find(t => t.team === 0 && t.lane === 1 && t.tier === 2)
  const checkAt = at + Math.hypot(inner.x - map.cores[0].x, inner.y - map.cores[0].y) / speed
  for (let lane = 0; lane < 5; lane++) {
    const seats = Array(10).fill(null)
    seats[4] = { hero: 2, lane, bot: true }
    seats[9] = { hero: 4, bot: false }
    const sim = new Simulation(seats)
    while (sim.time < checkAt) sim.tick()
    const h = sim.byId.get(4)
    const dx = Math.abs(h.x - map.spawns[0].x), dy = Math.abs(h.y - map.spawns[0].y)
    if (lane === 0) assert.ok(dy > dx + 25)
    if (lane === 1) assert.ok(h.cs > 0)
    if (lane === 2) assert.ok(Math.abs(dx - dy) < 8 && dx > 30)
    if (lane >= 3) assert.ok(dx > dy + 25)
  }
})

test('mixed bot difficulties survive filling the lobby, drafting and a rematch', () => {
  const room = createRoom('solo')
  const host = addPlayer(room, '玩家')
  const send = (msg) => assert.equal(rosterAction(room, host, msg, 0), undefined)
  send({ op: 'bot', id: 5, difficulty: 0 })
  send({ op: 'bot', id: 7, difficulty: 2 })
  send({ op: 'fill' })
  for (let game = 0; game < 2; game++) {
    send({ op: 'start' })
    finishDraft(room)
    assert.deepEqual(room.sim.heroes.slice(5).map(h => h.difficulty), [0, 1, 2, 1, 1])
    room.phase = 'end'
    send({ op: 'again' })
  }
})

test('bot difficulty controls reaction time without modifying base stats', () => {
  const turns = []
  for (let difficulty = 0; difficulty < 3; difficulty++) {
    const seats = Array(10).fill(null)
    seats[0] = { hero: 2, lane: 2, difficulty, bot: true }
    seats[9] = { hero: 2, bot: false }
    const sim = new Simulation(seats)
    const h = sim.byId.get(0), foe = sim.byId.get(9)
    for (const stat of ['speed', 'atk', 'maxHp']) assert.equal(h[stat], foe[stat])
    h.gold = 0
    const { x, y } = h
    while (sim.frame < 10 && h.x === x && h.y === y) sim.tick()
    turns.push(sim.frame)
  }
  assert.deepEqual(turns, [8, 4, 2])
})
