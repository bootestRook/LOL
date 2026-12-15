import { heroes, defaultSpells, validSpells } from '../shared/data.js'
import { botDifficulties, draftMs, dummyDifficulty, heroLanes, lockedDraftMs } from '../shared/selection.js'
import { Simulation } from './simulation.js'

const botNames = ['凌云', '初雪', '夜阑', '松涛', '鹿鸣', '流光', '寒星', '鹤羽', '长风', '飞花']
const validIndex = (n, size) => Number.isInteger(n) && n >= 0 && n < size
export const teamOf = (id) => Math.floor(id / 5)

export function createRoom(mode) {
  return { mode, phase: 'lobby', seats: Array(10).fill(null), host: null, sim: null }
}

function seat(id, name, bot) {
  return { id, name, bot, hero: null, locked: false, lane: id % 5, difficulty: 1, spells: [...defaultSpells] }
}

export function addPlayer(room, name) {
  const blue = room.seats.slice(0, 5).filter(Boolean).length
  const red = room.seats.slice(5).filter(Boolean).length
  const id = room.seats.indexOf(null, blue <= red ? 0 : 5)
  if (id < 0) return null
  const player = seat(id, name, false)
  room.seats[id] = player
  room.host ??= player
  return player
}

// Only expose the roster. Connection handles and resume tokens belong to the host.
function publicSeat(p) {
  if (!p) return null
  const { name, bot, hero, locked, lane, difficulty, spells } = p
  return { name, bot, connected: !bot && p.offlineSince == null, hero, locked, lane, difficulty, spells }
}

export function roomState(room, now) {
  return {
    op: 'room',
    mode: room.mode,
    code: room.code,
    phase: room.phase,
    host: room.host?.id,
    remainingMs: room.phase === 'draft' ? Math.max(0, room.deadline - now) : 0,
    seats: room.seats.map(publicSeat),
  }
}

function heroError(room, id, hero) {
  if (hero === null) return
  if (!validIndex(hero, heroes.length)) return '请选择可用英雄'
  if (room.seats.some((p) => p && p.id !== id && teamOf(p.id) === teamOf(id) && p.hero === hero))
    return '该英雄已被队友选择'
}

function editBots(room, player, msg) {
  if (room.mode !== 'solo' || player !== room.host) return '仅人机房间可调整电脑玩家'
  if (msg.op === 'fill') {
    for (const id of room.seats.keys()) room.seats[id] ??= seat(id, botNames[id], true)
    return
  }
  const { id } = msg
  if (!validIndex(id, 10)) return '该位置不可用'
  const current = room.seats[id]
  if (msg.op === 'removeBot') {
    if (!current?.bot) return '该位置没有电脑玩家'
    room.seats[id] = null
    return
  }
  if (current && !current.bot) return '该位置已有人'
  const bot = current ?? seat(id, botNames[id], true)
  const { hero = bot.hero, lane = bot.lane, difficulty = bot.difficulty } = msg
  const error = heroError(room, id, hero)
  if (error) return error
  if (!validIndex(lane, 5) || !validIndex(difficulty, botDifficulties.length)) return '分路或难度不可用'
  if (difficulty === dummyDifficulty && teamOf(id) === teamOf(player.id)) return '只能在敌方设置假人'
  const name = difficulty === dummyDifficulty ? '假人' + (id % 5 + 1) : botNames[id]
  room.seats[id] = { ...bot, name, hero, lane, difficulty }
}

function lobbyAction(room, player, msg, now) {
  switch (msg.op) {
    case 'bot':
    case 'removeBot':
    case 'fill':
      return editBots(room, player, msg)
    case 'seat':
      if (!validIndex(msg.id, 10) || room.seats[msg.id]) return '该位置不可用'
      if (room.seats.some(p => p?.difficulty === dummyDifficulty && teamOf(p.id) === teamOf(msg.id)))
        return '请先移除该队假人或更改难度'
      room.seats[player.id] = null
      player.id = msg.id
      player.lane = msg.id % 5
      room.seats[msg.id] = player
      return
    case 'start':
      if (room.host !== player) return '仅房主可开始对局'
      for (const team of [0, 1]) {
        if (!room.seats.some((p) => p && p.offlineSince == null && teamOf(p.id) === team))
          return '双方至少各需要一名玩家'
      }
      room.phase = 'draft'
      room.deadline = now + draftMs
      for (const p of room.seats) if (p?.bot) p.locked = p.hero !== null
      return
    default:
      return '请先开始选将'
  }
}

export function shortenLockedDraft(room, now) {
  if (room.seats.every((p) => !p || p.bot || p.locked))
    room.deadline = Math.min(room.deadline, now + lockedDraftMs)
}

function draftAction(room, player, msg, now) {
  // A packet may reach the host after the deadline but before its next simulation tick.
  if (now >= room.deadline) return '选将已结束'
  switch (msg.op) {
    case 'select': {
      if (player.locked) return '英雄已锁定'
      const error = heroError(room, player.id, msg.hero)
      if (error) return error
      player.hero = msg.hero
      return
    }
    case 'lock':
      if (player.hero === null) return '请先选择英雄'
      player.locked = true
      shortenLockedDraft(room, now)
      return
    case 'lane':
      if (!validIndex(msg.lane, 5)) return '分路不可用'
      player.lane = msg.lane
      return
    case 'spells':
      if (!validSpells(msg.spells)) return '请选择两个不同的召唤师技能'
      player.spells = [...msg.spells]
      return
    default:
      return '选将中无法进行此操作'
  }
}

export function returnToLobby(room) {
  room.phase = 'lobby'
  room.sim = null
  for (const p of room.seats) {
    if (!p) continue
    if (!p.bot || p.random) p.hero = null
    p.locked = false
  }
}

export function rosterAction(room, player, msg, now) {
  if (room.phase === 'lobby') return lobbyAction(room, player, msg, now)
  if (room.phase === 'draft') return draftAction(room, player, msg, now)
  if (room.phase === 'game') return '对局已开始'
  if (room.phase === 'end' && msg.op === 'again' && room.host === player) return returnToLobby(room)
  return '仅房主可在结算后返回房间'
}

function completeTeam(players) {
  // Reserve every preview before drawing for empty picks, including random bots.
  const pool = heroes.map((_, i) => i).filter((i) => !players.some((p) => p.hero === i))
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  for (const p of players) {
    p.locked = true
    p.random = p.hero === null
    if (p.random && !p.bot) p.hero = pool.pop()
  }

  // Match as many bots to their lanes as possible. A flexible bot can move
  // to a different champion to free up the only suitable pick for another.
  const matched = new Map()
  function match(bot, tried = new Set()) {
    for (const hero of pool) {
      if (!heroLanes[hero].includes(bot.lane) || tried.has(hero)) continue
      tried.add(hero)
      if (matched.has(hero) && !match(matched.get(hero), tried)) continue
      matched.set(hero, bot)
      return true
    }
    return false
  }
  for (const p of players) if (p.bot && p.random) match(p)
  for (const [hero, bot] of matched) bot.hero = hero
  const rest = pool.filter((i) => !matched.has(i))
  for (const p of players) if (p.hero === null) p.hero = rest.pop()
}

export function finishDraft(room) {
  completeTeam(room.seats.slice(0, 5).filter(Boolean))
  completeTeam(room.seats.slice(5).filter(Boolean))
  const seats = room.seats.map(publicSeat)
  for (const p of seats) {
    if (!p) continue
    // Mark only explicitly configured practice bots, before any offline player takeover.
    if (room.mode === 'solo' && p.bot && p.difficulty === dummyDifficulty) p.dummy = true
    if (p.bot && (p.hero === 6 || p.hero === 7) && p.lane === 1) p.spells = [0, 6]
    if (!p.connected) p.bot = true
  }
  room.sim = new Simulation(seats)
  room.phase = 'game'
}
