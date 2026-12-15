import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { addPlayer, createRoom, finishDraft, rosterAction } from '../server/roster.js'
import { dummyDifficulty } from '../shared/selection.js'
import { map } from '../shared/map.js'

function training(ids = [5]) {
  const room = createRoom('solo')
  const player = addPlayer(room, '练习')
  const send = msg => assert.equal(rosterAction(room, player, msg, 0), undefined)
  for (const id of ids) send({ op: 'bot', id, difficulty: dummyDifficulty, hero: id - 5 })
  send({ op: 'start' })
  send({ op: 'select', hero: 6 })
  finishDraft(room)
  const sim = room.sim
  const place = (x, y) => sim.input(player.id, { dummy: { x, y } })
  const advance = n => { for (let i = 0; i < n; i++) sim.tick() }
  return { sim, place, advance }
}

test('only an opposing solo bot can be turned into a dummy', () => {
  const room = createRoom('solo')
  const player = addPlayer(room, '练习')
  const send = msg => rosterAction(room, player, msg, 0)
  assert.match(send({ op: 'bot', id: 1, difficulty: dummyDifficulty }), /敌方/)
  assert.equal(send({ op: 'bot', id: 5, difficulty: dummyDifficulty }), undefined)
  assert.match(send({ op: 'seat', id: 6 }), /假人/)
  assert.equal(send({ op: 'bot', id: 5, difficulty: 1 }), undefined)
  assert.equal(send({ op: 'seat', id: 6 }), undefined)
  assert.equal(send({ op: 'bot', id: 2, difficulty: dummyDifficulty }), undefined)
  assert.equal(send({ op: 'start' }), undefined)
  finishDraft(room)
  const state = room.sim.snapshot(1).units
  assert.equal(state.find(u => u.id === 6).canPlaceDummy, true)
  assert.equal(state.find(u => u.id === 5).canPlaceDummy, undefined)
  room.sim.input(6, { dummy: { x: 62, y: 60 } })
  assert.equal(room.sim.byId.get(2).x, 62)
})

test('LAN players and disconnected substitutes cannot be moved by a placement packet', () => {
  const room = createRoom('lan')
  const host = addPlayer(room, '蓝')
  const guest = addPlayer(room, '红')
  assert.ok(rosterAction(room, host, { op: 'bot', id: 7, difficulty: dummyDifficulty }, 0))
  assert.equal(rosterAction(room, host, { op: 'start' }, 0), undefined)
  finishDraft(room)
  const foe = room.sim.byId.get(guest.id)
  const { x, y } = foe
  for (const bot of [false, true]) {
    room.sim.setBot(guest.id, bot)
    room.sim.input(host.id, { dummy: { id: guest.id, x: 60, y: 60 } })
    room.sim.input(host.id, { refill: true })
    assert.equal(room.sim.heroes[0].level, 1)
    assert.deepEqual([foe.x, foe.y], [x, y])
    assert.equal(room.sim.snapshot(0).units[0].canPlaceDummy, undefined)
  }
})

test('a pure practice room can unlock and refresh a combo without bypassing a dash or windup', () => {
  const { sim, advance } = training()
  const [hero] = sim.heroes
  const send = data => sim.input(hero.id, data)
  send({ refill: true })
  assert.deepEqual([hero.level, hero.points], [9, 9])
  for (const learn of [0, 1, 2, 3]) send({ learn })
  send({ ward: { x: hero.x + 4, y: hero.y } })
  send({ cast: { skill: 3, x: 4, y: 0, target: -1 - hero.id } })
  advance(1)
  assert.ok(hero._dash && hero.wardCd)
  send({ refill: true })
  assert.ok(hero._dash && hero.wardCd)
  advance(8)
  assert.ok(hero.recast[3] && hero.mana < 200)
  send({ refill: true })
  assert.deepEqual([hero.level, hero.points, hero.wardCd, hero.mana, hero.recast[3]], [9, 5, 0, 200, 0])
  assert.ok(hero.cd.every(cd => !cd))
  send({ cast: { skill: 0, x: 4, y: 0 } })
  advance(1)
  send({ refill: true })
  assert.ok(hero._windup && hero.cd[0])
})

test('valid placements rotate through enemy dummy seats and reject walls or invalid coordinates', () => {
  const { sim, place } = training([5, 8])
  const [, first, second] = sim.heroes
  place(62, 60)
  for (const point of [map.walls[0], { x: 0, y: 0 }, { x: NaN, y: 60 }, { x: '60', y: 60 }])
    place(point.x, point.y)
  place(66, 60)
  assert.deepEqual([first.x, first.y, second.x, second.y], [62, 60, 66, 60])
  place(60, 64)
  assert.deepEqual([first.x, first.y, second.x, second.y], [60, 64, 66, 60])
})

test('a dummy keeps taking hits at one life, grants no kills and resets after five quiet seconds', () => {
  const { sim, place, advance } = training()
  const [player, dummy] = sim.heroes
  // Both the hostile fountain and the nearest guard must ignore a dummy.
  const spawn = map.spawns[player.team]
  place(spawn.x + 4, spawn.y - 5)
  advance(30)
  assert.deepEqual([dummy.x, dummy.y, dummy.hp, dummy.target], [spawn.x + 4, spawn.y - 5, dummy.maxHp, null])
  const guard = map.baseTowers.find(t => t.team === player.team)
  place(guard.x - 4, guard.y)
  advance(30)
  assert.deepEqual([dummy.x, dummy.y, dummy.hp, dummy.target], [guard.x - 4, guard.y, dummy.maxHp, null])
  assert.ok(sim.structures.every(s => s.target !== dummy.id))
  const gold = player.gold
  sim.damage(player, dummy, dummy.maxHp + 200, true)
  assert.equal(sim.damage(player, dummy, 99), Math.round(99 * 100 / (100 + dummy.armor)))
  assert.deepEqual([dummy.hp, dummy.d, player.k, player.gold, player.xp], [1, 0, 0, gold, 0])
  assert.deepEqual(sim.kills, [0, 0])
  advance(99)
  assert.equal(dummy.hp, 1)
  advance(1)
  assert.equal(dummy.hp, dummy.maxHp)
})

test('a kicked dummy can hit another dummy and can be repositioned mid-flight', () => {
  const { sim, place, advance } = training([5, 8])
  const [player, first, second] = sim.heroes
  Object.assign(player, { x: 60, y: 60, level: 6 })
  player.ranks[2] = 1
  place(62, 60)
  place(66, 60)
  sim.input(player.id, { cast: { skill: 2, target: first.id, x: 2, y: 0 } })
  advance(14)
  assert.ok(first.x > 62 && first.airborne > 0 && second.airborne > 0)
  assert.ok(second.hp < second.maxHp)
  place(60, 63)
  advance(20)
  assert.deepEqual([first.x, first.y, first.airborne], [60, 63, 0])
})

test('friendly minions can pass a practice target without locking onto it', () => {
  const { sim, place, advance } = training()
  const x = map.cores[0].x + 10
  place(x, map.size - x)
  advance(500)
  const wave = sim.units.filter(u => u.kind === 'minion' && u.team === 0 && u.lane === 1)
  assert.ok(wave.length && wave.every(u => u.x > x))
  assert.equal(sim.heroes[1].hp, sim.heroes[1].maxHp)
})

test('regular allied bots leave the practice target alone on their way out of the fountain', () => {
  const room = createRoom('solo')
  const host = addPlayer(room, '练习')
  rosterAction(room, host, { op: 'bot', id: 2, hero: 1, lane: 2 }, 0)
  rosterAction(room, host, { op: 'bot', id: 5, hero: 0, difficulty: dummyDifficulty }, 0)
  rosterAction(room, host, { op: 'start' }, 0)
  finishDraft(room)
  const sim = room.sim
  const [, ally, dummy] = sim.heroes
  const spawn = map.spawns[ally.team]
  sim.input(host.id, { dummy: { x: spawn.x + 6, y: spawn.y - 6 } })
  sim.input(host.id, { refill: true })
  assert.equal(sim.heroes[0].level, 1)
  let passedInRange = false
  for (let i = 0; i < 120; i++) {
    sim.tick()
    if (Math.hypot(ally.x - dummy.x, ally.y - dummy.y) <= ally.range) passedInRange = true
    assert.equal(dummy.hp, dummy.maxHp)
  }
  assert.ok(passedInRange)
  const core = map.cores[ally.team]
  assert.ok(ally.x > core.x && ally.y < core.y)
})
