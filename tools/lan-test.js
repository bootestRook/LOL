import './testing/guard.js'
// npm test -- tools/lan-test.js — real-time 5v5 WebSocket test. No browser or existing server needed.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { createGameServer } from '../server/index.js'
import { brushAt } from '../shared/map.js'
import { advanceDraft } from './draft-test.js'

const server = createGameServer()
const peers = []
const clients = []
const seconds = 36
let origin, failure
const hero = (p, id = p.id) => p.state.units.find((u) => u.id === id)
const send = (p, op, data) => p.ws.send(JSON.stringify({ op, ...data }))
const input = (p, input) => send(p, 'input', { input })

async function until(label, condition, timeout = 4000) {
  const deadline = performance.now() + timeout
  while (!condition()) {
    if (failure) throw failure
    if (performance.now() > deadline) throw Error('等待超时 · ' + label)
    await wait(15)
  }
}

// The two fighters approach opposite sides of a river bush. Others advance along side lanes.
const routes = {
  0: [[27, 88.5], [51, 63], [55, 59]],
  9: [[102, 11], [88.5, 27], [61.5, 52.5], [55, 54]],
}

function drive(p) {
  const me = hero(p)
  const sign = me.team ? -1 : 1
  const route = routes[p.id]
  if (!route) {
    const horizontal = Math.min(p.id, 9 - p.id) > 2
    const x = sign * (horizontal ? 0.6 : 0.05)
    const y = -sign * (horizontal ? 0.05 : 0.6)
    return input(p, { x, y, attack: true, priority: 'minion' })
  }
  if (route.length > 1 && Math.hypot(route[0][0] - me.x, route[0][1] - me.y) < 0.48) route.shift()
  const dx = route[0][0] - me.x, dy = route[0][1] - me.y
  const len = Math.max(0.85, Math.hypot(dx, dy))
  input(p, { x: dx / len, y: dy / len, attack: !!p.duel, target: p.duel ? 9 - p.id : null })
}

function receiveState(p, state, bytes) {
  p.state = state
  if (!p.stats || p.stats.done) return
  const s = p.stats
  const now = performance.now()
  const tick = Math.round(state.time * 20)
  if (tick !== s.frames) s.discontinuities++
  s.frames++
  s.payload += bytes
  if (tick === 0) s.start = now
  if (tick % 20 === 5) send(p, 'ping', { t: now })
  for (const e of state.events) {
    if (e.src === p.id && e.kind === 'cast') s.casts++
    if (e.src === p.id && e.kind === 'damage' && e.target === 9 - p.id) s.hits++
  }
  if (state.time >= seconds) {
    s.done = true
    s.duration = (now - s.start) / 1000
    s.rx = p.tcp.bytesRead - s.rxStart
    s.tx = p.tcp.bytesWritten - s.txStart
  } else if (p.moving) drive(p)
}

async function connect(id) {
  const ws = new WebSocket(origin.replace(/^http/, 'ws') + '/ws', { origin, handshakeTimeout: 3000 })
  clients.push(ws)
  const p = { ws, id, marks: [], rtt: [] }
  ws.on('upgrade', (response) => { p.tcp = response.socket })
  ws.on('error', (error) => { failure = error })
  ws.on('message', (raw) => {
    const msg = JSON.parse(raw)
    if (msg.op === 'error') failure = Error(msg.message)
    if (msg.op === 'welcome') p.ticket = msg
    if (msg.op === 'room') p.room = msg
    if (msg.op === 'signal') p.marks.push(msg)
    if (msg.op === 'pong') p.rtt.push(performance.now() - msg.t)
    if (msg.op === 'state') receiveState(p, msg.state, raw.length)
  })
  await once(ws, 'open')
  return p
}

async function play() {
  server.listen(0, '0.0.0.0')
  await once(server, 'listening')
  const local = 'http://127.0.0.1:' + server.address().port
  const { urls } = await (await fetch(local + '/api/info')).json()
  origin = urls.find((url) => /^http:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url)) || local
  console.log('同机十客户端 · ' + origin)

  for (const id of [0, 5, 1, 6, 2, 7, 3, 8, 4, 9]) {
    const p = peers[id] = await connect(id)
    const name = '测试' + id
    if (id === 0) send(p, 'create', { mode: 'lan', name })
    else send(p, 'join', { code: peers[0].ticket.code, name })
    await until('入座 ' + id, () => p.ticket)
    assert.equal(p.ticket.id, id)
  }
  const host = peers[0]
  await until('全员入座', () => peers.every((p) => p.room?.seats.every((s) => s?.connected)))
  for (const p of peers) {
    assert.equal(p.room.phase, 'lobby')
    assert.ok(p.room.seats.every((s) => !s.bot && s.hero === null))
  }
  send(host, 'start')
  await until('进入选将', () => peers.every((p) => p.room.phase === 'draft'))
  const picks = [0, 1, 2, 3, 4, 4, 3, 2, 1, 0]
  for (const p of peers) {
    send(p, 'select', { hero: picks[p.id] })
    send(p, 'lock')
  }
  await until('全员锁定', () => peers.every((p) => p.room.seats.every((s) => s.locked)))
  for (const p of peers) {
    assert.equal(p.room.phase, 'draft')
    assert.ok(p.room.remainingMs > 0 && p.room.remainingMs <= 10000 && !p.state)
    assert.deepEqual(p.room.seats.map((s) => s.hero), picks)
    p.stats = {
      frames: 0, payload: 0, casts: 0, hits: 0, discontinuities: 0,
      rxStart: p.tcp.bytesRead, txStart: p.tcp.bytesWritten,
    }
  }
  // Skip only the pre-game wait. Frame and throughput measurements use the real monotonic clock.
  advanceDraft()
  await until('开战', () => peers.every((p) => p.state))
  for (const p of peers) {
    assert.equal(p.room.phase, 'game')
    const heroes = p.state.units.filter((u) => u.kind === 'hero')
    assert.equal(heroes.length, 10)
    assert.equal(hero(p).type, picks[p.id])
    assert.ok(heroes.every((u) => !u.bot))
    assert.equal(heroes.filter((u) => u.hidden && u.x === -1 && u.y === -1).length, 5)
    p.skill = routes[p.id] ? 1 : 0
    const sign = p.id < 5 ? 1 : -1
    input(p, { buy: 1001, learn: p.skill, cast: { skill: p.skill, x: 5 * sign, y: -5 * sign } })
  }
  await until('购买、学习和施法', () => peers.every((p) => p.stats.casts > 0))
  for (const p of peers) {
    const me = hero(p)
    assert.deepEqual(me.items, [1001])
    assert.equal(me.ranks[p.skill], 1)
    assert.equal(me.points, 0)
    assert.ok(me.cd[p.skill] > 0)
    p.moving = true
  }
  for (const id of [1, 8]) send(peers[id], 'signal', { kind: 'here', x: 50 + id, y: 53 })
  await until('河道草丛', () => [0, 9].every((id) => {
    const me = hero(peers[id])
    const [x, y] = routes[id].at(-1)
    return Math.hypot(me.x - x, me.y - y) < 0.48
  }), 34000)
  for (const p of peers) {
    const id = p.id < 5 ? 1 : 8
    assert.deepEqual(p.marks, [{ op: 'signal', id, kind: 'here', x: 50 + id, y: 53 }])
    assert.equal(hero(p, 9).hidden, p.id < 5)
    assert.equal(hero(p, 0).hidden, false)
  }
  assert.notEqual(brushAt(hero(peers[9]).x, hero(peers[9]).y), -1)
  input(host, { ward: { x: 55, y: 54 } })
  input(peers[8], { ward: heroPoint(peers[8]) })
  await until('双方视野', () => peers.every((p) => p.state.wards.length === 1))
  for (const p of peers) {
    const own = p.id < 5 ? 0 : 8
    assert.equal(p.state.wards[0].id, own)
    assert.ok(hero(p, own).wardCd > 0)
    assert.equal(hero(p, 8 - own).wardCd, undefined)
    assert.equal(hero(p, 9).hidden, false)
  }
  for (const id of [0, 9]) {
    routes[id] = [[55, 56.5]]
    peers[id].duel = true
  }
  await until('十人战斗采样', () => peers.every((p) => p.stats.done), (seconds - host.state.time + 5) * 1000)
  assert.ok(host.stats.hits && peers[9].stats.hits)
  const samples = peers.map((p) => p.stats)
  for (const s of samples) {
    assert.equal(s.frames, seconds * 20 + 1)
    assert.equal(s.discontinuities, 0)
  }
  const rate = (key) => samples.reduce((n, s) => n + s[key] / s.duration, 0) / 1024
  const rtt = peers.flatMap((p) => p.rtt).sort((a, b) => a - b)
  assert.ok(rtt.length >= 10)
  console.log({
    framesPerClient: samples[0].frames,
    meanHz: +(samples.reduce((n, s) => n + (s.frames - 1) / s.duration, 0) / peers.length).toFixed(2),
    pingP95ms: +rtt[Math.floor(rtt.length * 0.95)].toFixed(2),
    meanStateKiBps: +(rate('payload') / peers.length).toFixed(2),
    meanDownKiBps: +(rate('rx') / peers.length).toFixed(2),
    meanUpKiBps: +(rate('tx') / peers.length).toFixed(2),
    serverOutKiBps: +rate('rx').toFixed(2),
  })

  host.ws.terminate()
  await until('移交房主和电脑接管', () => peers.slice(1).every((p) =>
    p.room.host === 1 && !p.room.seats[0].connected && hero(p, 0).bot))
  const resumed = await connect(0)
  send(resumed, 'resume', { code: host.ticket.code, token: host.ticket.token })
  await until('重连', () => resumed.state && peers.slice(1).every((p) =>
    p.room.seats[0].connected && !hero(p, 0).bot))
  assert.equal(resumed.ticket.id, 0)
  assert.equal(resumed.room.host, 1)
  assert.equal(hero(resumed).bot, false)
  assert.equal(hero(resumed).ranks[1], 1)
  assert.ok(hero(resumed).items.includes(1001))
  console.log('通过 · 十人满员、同队唯一选将、锁定后到期开战、购买、技能加点、施法、队内标记、草丛与视野、指定攻击、房主移交、断线重连')
}

function heroPoint(p) {
  const { x, y } = hero(p)
  return { x, y }
}

try {
  await play()
} finally {
  for (const ws of clients) ws.terminate()
  await new Promise((resolve) => server.close(resolve))
}
