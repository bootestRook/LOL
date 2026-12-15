import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createOfflineGame } from '../client/offline.js'
import { Simulation } from '../server/simulation.js'
import { heroLanes } from '../shared/selection.js'

const solo = { op: 'create', mode: 'solo', name: '旅人' }

function clock(t) {
  const pending = new Map()
  let now = 0, id = 0
  t.mock.method(performance, 'now', () => now)
  globalThis.requestAnimationFrame = (fn) => {
    pending.set(++id, fn)
    return id
  }
  globalThis.cancelAnimationFrame = (id) => pending.delete(id)
  t.after(() => {
    delete globalThis.requestAnimationFrame
    delete globalThis.cancelAnimationFrame
  })
  return {
    pending,
    advance(ms) {
      now += ms
      const frames = [...pending.values()]
      pending.clear()
      for (const fn of frames) fn(now)
    },
  }
}

test('offline lock with random bots cuts the draft to ten seconds, then runs at 20 Hz without a backlog', async (t) => {
  const { pending, advance } = clock(t)
  const messages = []
  const send = createOfflineGame((message) => messages.push(message))
  send(solo)
  assert.equal(messages.length, 0)
  await Promise.resolve()
  assert.equal(messages[0].phase, 'lobby')
  assert.equal(messages[0].seats.filter(Boolean).length, 1)
  send({ op: 'fill' })
  send({ op: 'start' })
  send({ op: 'select', hero: 3 })
  await Promise.resolve()
  assert.equal(messages.at(-1).remainingMs, 90000)
  advance(12000)
  send({ op: 'lock' })
  await Promise.resolve()
  assert.equal(messages.at(-1).remainingMs, 10000)
  advance(2000)
  send({ op: 'lock' })
  send({ op: 'spells', spells: [1, 0] })
  await Promise.resolve()
  const draft = messages.at(-1)
  assert.equal(draft.phase, 'draft')
  assert.equal(draft.seats[0].locked, true)
  assert.equal(draft.remainingMs, 8000)
  assert.equal(pending.size, 1)
  advance(7999)
  assert.equal(messages.at(-1), draft)
  advance(1)
  const [room, opening] = messages.slice(-2)
  assert.equal(room.phase, 'game')
  assert.equal(room.host, room.id)
  assert.equal(room.seats[room.id].hero, 3)
  const heroes = opening.state.units.filter((u) => u.kind === 'hero')
  assert.equal(heroes[0].name, solo.name)
  assert.equal(heroes[0].type, 3)
  assert.equal(heroes[0].bot, false)
  assert.deepEqual(heroes[0].spells, [1, 0])
  assert.equal(heroes.filter((h) => h.bot).length, 9)
  assert.ok(heroes.every((h) => heroLanes[h.type].includes(h.lane)))
  for (const team of [0, 1]) {
    assert.equal(new Set(heroes.filter((h) => h.team === team).map((h) => h.type)).size, 5)
  }

  send({ op: 'input', input: { x: 1, y: 0, learn: 0 } })
  const signal = { op: 'signal', kind: 'attack', x: 61, y: 64 }
  send(signal)
  send(signal)
  await Promise.resolve()
  assert.deepEqual(messages.filter((m) => m.op === 'signal'), [{ ...signal, id: 0 }])
  advance(49)
  assert.equal(messages.at(-1).op, 'signal')
  advance(1)
  const update = messages.at(-1).state
  assert.ok(update.units[0].x > heroes[0].x)
  assert.equal(update.units[0].ranks[0], 1)
  assert.equal(heroes[0].ranks[0], 0)
  for (let i = 0; i < 95; i++) advance(10)
  assert.equal(messages.at(-1).state.time, 1)
  advance(60000)
  assert.equal(messages.at(-1).state.time, 1.1)
  advance(10)
  assert.equal(messages.at(-1).state.time, 1.1)
  send({ op: 'leave' })
  await Promise.resolve()
  assert.equal(pending.size, 0)
  assert.equal(messages.at(-1).op, 'left')
})

test('the offline render sees movement on the frame its simulation step is due', async (t) => {
  const { advance } = clock(t)
  const drawn = []
  let state
  function render() {
    drawn.push(state.units[0].x)
    requestAnimationFrame(render)
  }
  const send = createOfflineGame((msg) => {
    if (msg.op !== 'state') return
    if (!state) requestAnimationFrame(render)
    state = msg.state
  })
  send({ ...solo, preset: 'duel' })
  send({ op: 'start' })
  send({ op: 'select', hero: 6 })
  await Promise.resolve()
  advance(90000)
  const start = state.units[0].x
  send({ op: 'input', input: { x: 1, y: 0 } })
  await Promise.resolve()
  advance(49)
  advance(1)
  advance(50)
  assert.equal(drawn[0], start)
  assert.ok(drawn[1] > start)
  assert.ok(drawn[2] > drawn[1])
  assert.equal(drawn[2], state.units[0].x)
  // A late render must not move the 20 Hz timestamp to the next RAF.
  advance(57)
  assert.equal(state.sampleMs, 90150)
  advance(43)
  assert.equal(state.sampleMs, 90200)
})

test('locking with six seconds left offline never extends the draft', async (t) => {
  const { advance } = clock(t)
  const messages = []
  const send = createOfflineGame((message) => messages.push(message))
  send(solo)
  send({ op: 'bot', id: 5 })
  send({ op: 'start' })
  send({ op: 'select', hero: 5 })
  await Promise.resolve()
  advance(84000)
  send({ op: 'lock' })
  await Promise.resolve()
  const locked = messages.at(-1)
  assert.equal(locked.phase, 'draft')
  assert.equal(locked.remainingMs, 6000)
  advance(5999)
  assert.equal(messages.at(-1), locked)
  advance(1)
  assert.equal(messages.at(-2).phase, 'game')
  assert.equal(messages.at(-1).state.time, 0)
  assert.equal(messages.at(-1).state.units[0].type, 5)
})

test('a switched offline player can time out on the red side, with empty seats still vacant', async (t) => {
  const { pending, advance } = clock(t)
  const messages = []
  const send = createOfflineGame((message) => messages.push(message))
  send(solo)
  send({ op: 'seat', id: 8 })
  send({ op: 'bot', id: 2, hero: 0 })
  send({ op: 'bot', id: 9, hero: 0 })
  send({ op: 'start' })
  send({ op: 'select', hero: 0 })
  await Promise.resolve()
  assert.equal(messages.at(-1).op, 'error')
  advance(91000)
  const [room, opening] = messages.slice(-2)
  assert.equal(room.id, 8)
  assert.equal(room.host, 8)
  const heroes = opening.state.units.filter((u) => u.kind === 'hero')
  assert.deepEqual(heroes.map((u) => u.id), [2, 8, 9])
  assert.equal(heroes[0].hidden, true)
  assert.equal(heroes[1].hidden, false)
  assert.notEqual(heroes[1].type, 0)
  assert.ok(heroLanes[heroes[1].type])
  const signal = { op: 'signal', kind: 'here', x: 5, y: 25 }
  send(signal)
  send({ op: 'input', input: { learn: 0 } })
  await Promise.resolve()
  assert.deepEqual(messages.at(-1), { ...signal, id: 8 })
  advance(50)
  assert.equal(messages.at(-1).state.units.find((u) => u.id === 8).ranks[0], 1)
  send({ op: 'leave' })
  await Promise.resolve()
  assert.equal(pending.size, 0)
})

test('the final state stops the offline clock, rematch returns to lobby and leaving cancels pending frames', async (t) => {
  const { pending, advance } = clock(t)
  t.mock.method(Simulation.prototype, 'tick', function () { this.winner = 0 })
  const messages = []
  let leaveOnStart = false
  const send = createOfflineGame((msg) => {
    messages.push(msg)
    if (leaveOnStart && msg.op === 'state') send({ op: 'leave' })
  })
  send(solo)
  send({ op: 'fill' })
  send({ op: 'start' })
  await Promise.resolve()
  advance(90000)
  advance(50)
  assert.equal(messages.at(-2).phase, 'end')
  assert.equal(messages.at(-1).state.winner, 0)
  assert.equal(pending.size, 0)
  send({ op: 'again' })
  await Promise.resolve()
  assert.equal(messages.at(-1).phase, 'lobby')
  assert.ok(messages.at(-1).seats.every((p) => p.hero === null && !p.locked))
  assert.equal(pending.size, 0)
  send({ op: 'start' })
  await Promise.resolve()
  assert.equal(pending.size, 1)
  send({ op: 'leave' })
  await Promise.resolve()
  assert.equal(pending.size, 0)
  leaveOnStart = true
  send(solo)
  send({ op: 'fill' })
  send({ op: 'start' })
  send({ op: 'select', hero: 1 })
  await Promise.resolve()
  advance(90000)
  assert.equal(messages.at(-2).phase, 'game')
  assert.equal(messages.at(-1).state.winner, null)
  assert.equal(messages.at(-1).state.units[0].type, 1)
  await Promise.resolve()
  assert.equal(messages.at(-1).op, 'left')
  assert.equal(pending.size, 0)
})
