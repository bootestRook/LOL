import '../tools/testing/guard.js'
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
  sim.damage(sim.byId.get(5), first, first.hp, true)
  sim.damage(helper, victim, 20)
  sim.damage(killer, victim, victim.hp, true)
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
    const room = createRoom('solo')
    const host = addPlayer(room, '玩家')
    const send = msg => assert.equal(rosterAction(room, host, msg, 0), undefined)
    send({ op: 'seat', id: 9 })
    send({ op: 'bot', id: 4, hero: 2, lane })
    send({ op: 'start' })
    send({ op: 'select', hero: 4 })
    finishDraft(room)
    const { sim } = room
    while (sim.time < checkAt) sim.tick()
    const h = sim.byId.get(4)
    assert.deepEqual(h.spells, lane === 1 ? [0, 6] : [0, 1])
    const dx = Math.abs(h.x - map.spawns[0].x), dy = Math.abs(h.y - map.spawns[0].y)
    if (lane === 0) assert.ok(dy > dx + 25)
    if (lane === 1) assert.ok(h.cs > 0)
    if (lane === 2) assert.ok(Math.abs(dx - dy) < 8 && dx > 30)
    if (lane >= 3) assert.ok(dx > dy + 25)
  }
})

test('绛离 can be mirrored across teams and reserves a single pick on each side', () => {
  const room = createRoom('solo')
  const host = addPlayer(room, '玩家')
  const send = msg => rosterAction(room, host, msg, 0)
  assert.equal(send({ op: 'bot', id: 7, hero: 9, lane: 2 }), undefined)
  assert.equal(send({ op: 'bot', id: 5, hero: 9, lane: 0 }), '该英雄已被队友选择')
  assert.equal(send({ op: 'start' }), undefined)
  assert.equal(send({ op: 'select', hero: 9 }), undefined)
  assert.equal(send({ op: 'lock' }), undefined)
  finishDraft(room)
  const [player, opponent] = room.sim.heroes
  assert.deepEqual([player.type, player.lane, opponent.type, opponent.lane], [9, 0, 9, 2])
  assert.deepEqual(opponent.ranks, [0, 0, 0, 1])
  room.sim.input(player.id, { learn: 0 })
  assert.deepEqual(player.ranks, [1, 0, 0, 0])
  assert.equal(opponent.ranks[0], 0)
})

test('a reconnect keeps the current puppet and discards movement from before the takeover', () => {
  const sim = new Simulation([{ hero: 9 }, null, null, null, null, { hero: 1 }])
  const body = Object.assign(sim.byId.get(0), { x: 70, y: 75 })
  sim.input(body.id, { learn: 0, cast: { skill: 0, x: 4, y: 0 } })
  sim.tick()
  const id = body.puppetId
  const puppet = sim.byId.get(id)
  assert.equal(puppet.owner, body.id)
  sim.input(body.id, { x: 1 })
  for (let i = 0; i < 5; i++) sim.tick()
  const at = puppet.x
  assert.ok(at > 74)
  sim.setBot(body.id, true)
  sim.setBot(body.id, false)
  sim.tick()
  const resumed = sim.snapshot(body.team).units
  assert.equal(resumed.find(u => u.id === body.id).puppetId, id)
  assert.equal(resumed.find(u => u.id === id).owner, body.id)
  assert.equal(puppet.x, at)
  sim.input(body.id, { x: -1 })
  sim.tick()
  assert.ok(puppet.x < at)
  assert.equal(body.x, 70)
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
