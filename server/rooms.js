import { randomBytes, randomInt } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { signalBots } from './bots.js'
import { map } from '../shared/map.js'
import { addPlayer, createRoom, finishDraft, returnToLobby, roomState, rosterAction, shortenLockedDraft, teamOf } from './roster.js'

const STEP_MS = 50
const validCoord = (n) => Number.isFinite(n) && n >= 0 && n <= map.size

function send(ws, message) {
  if (ws?.readyState !== WebSocket.OPEN) return
  if (ws.bufferedAmount > 1024 * 1024) return ws.terminate()
  ws.send(typeof message === 'string' ? message : JSON.stringify(message))
}

function reject(ws, message, fatal = false) {
  send(ws, { op: 'error', message, fatal })
}

function roomUpdate(room) {
  const state = roomState(room, Date.now())
  for (const p of room.seats) if (p?.ws) send(p.ws, { ...state, id: p.id })
}

function snapshot(room, recipient = null) {
  // Keep global kill notices even when a slow client skips ordinary frames.
  const skippable = room.phase === 'game' && !room.sim.events.some((e) => e.kind === 'kill')
  const packets = []
  for (const p of room.seats) {
    if (!p?.ws || (recipient && p !== recipient)) continue
    if (skippable && p.ws.bufferedAmount > 128 * 1024) continue
    const team = teamOf(p.id)
    packets[team] ??= JSON.stringify({ op: 'state', state: room.sim.snapshot(team) })
    send(p.ws, packets[team])
  }
}

function attach(ws, player) {
  const { room, id, token } = player
  if (player.ws) {
    player.ws.player = null
    player.ws.close(4001, 'Session resumed')
    // A refresh can claim the seat before the old socket's close callback runs.
    if (room.phase === 'game') room.sim.input(id, { stop: true })
  }
  ws.player = player
  player.ws = ws
  delete player.offlineSince
  room.host ??= player
  if (room.phase === 'game') room.sim.setBot(id, false)
  send(ws, { op: 'welcome', code: room.code, token, id })
  roomUpdate(room)
  if (room.sim) snapshot(room, player)
}

function disconnect(rooms, ws, leave) {
  const player = ws.player
  if (!player) return
  const { room, id } = player
  player.ws = ws.player = null
  player.offlineSince = Date.now()
  if (leave) room.seats[id] = null
  if (room.host === player) room.host = room.seats.find((p) => p?.ws)
  if (!room.seats.some((p) => p && !p.bot)) return rooms.delete(room.code)
  if (leave && room.phase === 'draft') {
    if (room.seats.some((p) => p && teamOf(p.id) === teamOf(id))) shortenLockedDraft(room, player.offlineSince)
    else returnToLobby(room)
  }
  if (!room.host) room.emptySince = Date.now()
  if (room.phase === 'game') room.sim.setBot(id, true)
  roomUpdate(room)
}

function enter(rooms, ws, msg) {
  if (ws.player) return reject(ws, '请先退出当前房间')
  let room = rooms.get(Number.isInteger(msg.code) ? String(msg.code) : msg.code)
  if (msg.op === 'resume') {
    const player = room?.seats.find((p) => p?.token && p.token === msg.token)
    if (!player) return reject(ws, '房间已关闭或重连凭证已失效', true)
    return attach(ws, player)
  }
  const name =
    typeof msg.name === 'string'
      ? [
          ...msg.name
            .normalize()
            .replace(/[\p{C}<>&"'`]/gu, '')
            .trim(),
        ]
          .slice(0, 10)
          .join('')
      : ''
  if (!name) return reject(ws, '请输入昵称')
  if (msg.op === 'create') {
    if (!['lan', 'solo'].includes(msg.mode)) return reject(ws, '请选择游戏模式')
    if (rooms.size >= 16) return reject(ws, '房间数量已达上限')
    let code
    do {
      code = String(randomInt(100000, 1000000))
    } while (rooms.has(code))
    room = createRoom(msg.mode)
    room.code = code
    rooms.set(code, room)
  } else if (!room || room.mode !== 'lan') return reject(ws, '找不到房间，请核对房间号')
  if (room.phase !== 'lobby') return reject(ws, '该房间已开始选将或对局')
  const player = addPlayer(room, name)
  if (!player) return reject(ws, '房间已满')
  player.room = room
  player.token = randomBytes(24).toString('base64url')
  attach(ws, player)
}

function signal(player, msg) {
  const { room, id } = player
  const { kind, x, y } = msg
  if (!validCoord(x) || !validCoord(y) || !['attack', 'retreat', 'group', 'here'].includes(kind)) return
  const now = Date.now()
  if (now < player.nextSignal) return
  player.nextSignal = now + 750
  const team = teamOf(id)
  for (const p of room.seats) {
    if (p?.ws && teamOf(p.id) === team) send(p.ws, { op: 'signal', kind, x, y, id })
  }
  signalBots(room.sim, team, kind, x, y)
}

function receive(rooms, ws, msg) {
  if (!msg || typeof msg.op !== 'string') return reject(ws, '消息格式有误')
  if (msg.op === 'ping' && Number.isFinite(msg.t)) return send(ws, { op: 'pong', t: msg.t })
  if (msg.op === 'leave') {
    disconnect(rooms, ws, true)
    return send(ws, { op: 'left' })
  }
  if (['create', 'join', 'resume'].includes(msg.op)) return enter(rooms, ws, msg)

  const p = ws.player
  if (!p) return reject(ws, '请先进入房间')
  const { room } = p
  // Battle input can still be in transit when the final snapshot is sent.
  if (msg.op === 'input' || msg.op === 'signal') {
    if (room.phase !== 'game') return
    if (msg.op === 'input' && msg.input && typeof msg.input === 'object') {
      // Simulation.input owns the field whitelist and range checks for both humans and bots.
      room.sim.input(p.id, msg.input)
    }
    if (msg.op === 'signal') signal(p, msg)
    return
  }
  const error = rosterAction(room, p, msg, Date.now())
  if (error) return reject(ws, error)
  roomUpdate(room)
}

export function attachRooms(server) {
  const rooms = new Map()
  const wss = new WebSocketServer({
    noServer: true,
    path: '/ws',
    maxPayload: 2048,
    closeTimeout: 3000,
    perMessageDeflate: {
      serverNoContextTakeover: true,
      clientNoContextTakeover: true,
      threshold: 1024,
      zlibDeflateOptions: { level: 1 },
    },
  })
  server.on('upgrade', (req, socket, head) => {
    const { origin, host } = req.headers
    if (wss.clients.size >= 128 || (origin && origin !== `http://${host}`)) {
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.alive = true
      ws.on('pong', () => {
        ws.alive = true
      })
      ws.on('error', () => ws.terminate())
      ws.on('close', () => disconnect(rooms, ws, false))
      let since = Date.now(),
        count = 0
      ws.on('message', (data, binary) => {
        if (ws.readyState !== WebSocket.OPEN) return
        if (Date.now() - since >= 1000) {
          since = Date.now()
          count = 0
        }
        if (++count > 240 || binary) return ws.close(1008, 'Invalid message stream')
        let msg
        try {
          msg = JSON.parse(data)
        } catch {
          return reject(ws, '消息格式有误')
        }
        receive(rooms, ws, msg)
      })
    })
  })
  // Absolute deadlines keep 20 Hz on hosts where a 50 ms interval rounds up to ~62 ms.
  // Allow one catch-up tick after a stall and discard longer gaps (e.g. sleep).
  let due = performance.now() + STEP_MS
  let tick = setTimeout(step, STEP_MS).unref()
  function step() {
    const clock = Date.now()
    for (const room of rooms.values()) {
      if (room.phase === 'draft' && clock >= room.deadline) {
        finishDraft(room)
        roomUpdate(room)
        snapshot(room)
        continue
      }
      if (!room.host || room.phase !== 'game') continue
      room.sim.tick(STEP_MS / 1000)
      if (room.sim.winner !== null) {
        room.phase = 'end'
        roomUpdate(room)
      }
      snapshot(room)
    }
    const now = performance.now()
    due = Math.max(due + STEP_MS, now)
    tick = setTimeout(step, due - now).unref()
  }
  const cleanup = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) ws.terminate()
      else if (ws.readyState === WebSocket.OPEN) {
        ws.alive = false
        ws.ping()
      }
    }
    const now = Date.now()
    for (const room of rooms.values()) {
      if (!room.host) {
        if (now - room.emptySince >= 120000) rooms.delete(room.code)
      } else if (room.phase === 'lobby') {
        let changed = false
        for (const p of room.seats) {
          if (p?.offlineSince != null && now - p.offlineSince >= 45000) {
            room.seats[p.id] = null
            changed = true
          }
        }
        if (changed) roomUpdate(room)
      }
    }
  }, 5000).unref()
  server.on('close', () => {
    clearTimeout(tick)
    clearInterval(cleanup)
    wss.close()
  })
}
