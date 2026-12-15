import { heroes } from '../shared/data.js'
import { botDifficulties, dummyDifficulty, lanes } from '../shared/selection.js'
import { esc, head, icon } from './ui.js'
import './lobby.css'

const factions = ['沧岚', '赤霄']
const crests = [
  'M24 2 42 23 24 46 6 23Zm0 5L11 23l13 17 13-17Z M24 11c-1 11-14 11-8 19 1-9 12-5 8-19 M20 30c8 2 5-11 11-10 5 8-5 13-7 16Z M0 11l6 4 4-1-5 6Zm48 0-6 4-4-1 5 6Z',
  'M24 2 42 23 24 46 6 23Zm0 5L11 23l13 17 13-17Z M25 11c5 11-5 12 2 16L31 20q5 10-7 16C6 26 30 20 25 11Z M0 11l6 4 4-1-5 6Zm48 0-6 4-4-1 5 6Z',
]

function faction(side) {
  return `<svg viewBox="0 0 48 48" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="${crests[side]}"/></svg>${factions[side]}`
}

export function renderModes(front) {
  const modes = import.meta.offline
    ? [['solo', '自定义对战', 'settings'], ['fullTeam', '五人组队', 'users'], ['duel', '单挑训练', 'attack']]
    : [['solo', '人机对战', 'attack'], ['create', '创建房间', 'users'], ['join', '加入房间', 'join']]
  front.innerHTML = `<section class="mode-menu">
    <div class="mode-map">天镜峡谷<i></i>5 V 5</div>
    <h1>模式选择</h1>
    ${modes.map(([action, label, symbol], i) => `
      <button class="mode-action" data-action="${action}">
        <span class="mode-mark">${icon(symbol)}</span>
        ${label}
        <small>${import.meta.offline ? ['自选', '5V5', '1V1'][i] : i ? '局域网' : '单人'}</small>
        ${icon('arrow')}
      </button>`).join('')}
  </section>
  <nav class="explore">
    <button data-action="model">${icon('star')}英雄图鉴</button>
    <button data-action="atlas">${icon('atlas')}峡谷全景</button>
  </nav>`
}

function selector(id, field, label, options, value, unavailable = []) {
  return `<select aria-label="${label}" data-bot="${id}" data-field="${field}">
    ${options.map((name, i) => `<option value="${i}" ${i === value ? 'selected' : ''} ${unavailable.includes(i) ? 'disabled' : ''}>${name}</option>`).join('')}
  </select>`
}

function teamBanner(room, side) {
  const team = room.seats.slice(side * 5, side * 5 + 5)
  const rows = team.map((p, i) => {
    const id = side * 5 + i
    const mine = id === room.id
    const seat = `<b class="lb-index">0${i + 1}</b>`
    if (!p) return `<div class="lb-seat empty">
      ${seat}<span>空位</span>
      <button data-room="seat-${id}" aria-label="加入${factions[side]}第${i + 1}位">加入</button>
      ${room.mode === 'solo' ? `<button data-room="bot-${id}">添加电脑</button>` : ''}
    </div>`
    if (p.bot) {
      const taken = team.filter((other) => other && other !== p && other.hero !== null).map((other) => other.hero)
      const choices = side === Math.floor(room.id / 5) ? botDifficulties.slice(0, dummyDifficulty) : botDifficulties
      return `<div class="lb-seat computer">
        ${seat}<span class="lb-face">${p.hero === null ? '?' : `<img src="${head(p.hero)}" alt="">`}</span>
        ${selector(id, 'hero', '电脑英雄', [...heroes.map((h) => h.name), '随机'], p.hero ?? heroes.length, taken)}
        ${selector(id, 'lane', '电脑分路', lanes, p.lane)}
        ${selector(id, 'difficulty', '电脑难度', choices, p.difficulty)}
        <button data-room="removeBot-${id}" aria-label="移除电脑">${icon('close')}</button>
      </div>`
    }
    return `<div class="lb-seat human ${mine ? 'mine' : ''}">
      ${seat}<span class="lb-face">${icon('shield')}</span>
      <strong>${esc(p.name)}</strong>${mine ? '<small>我</small>' : ''}
      <span class="lb-status">${!p.connected ? '离线' : id === room.host ? '房主' : '在线'}</span>
    </div>`
  })
  return `<section class="lb-side side-${side}">
    <h2>${faction(side)}<small>${team.filter(Boolean).length} / 5</small></h2>
    ${rows.join('')}
  </section>`
}

export function renderLobby(front, room, { send, leave, invite }) {
  const host = room.id === room.host
  const solo = room.mode === 'solo'
  const ready = [0, 5].every((offset) => room.seats.slice(offset, offset + 5).some((p) => p?.bot || p?.connected))
  const previous = document.activeElement?.dataset
  front.innerHTML = `<div class="lb-stage">
    <div class="lb-room">
      <button class="lb-back" data-room="leave" aria-label="退出房间">${icon('back')}</button>
      <h1>${solo ? '人机对战' : '局域网对战'}</h1>
      <span>天镜峡谷</span>
      ${solo
        ? `<button data-room="fill" ${room.seats.every(Boolean) ? 'disabled' : ''}>${icon('users')}一键补满</button>`
        : `<b>房间号　${room.code}</b><button data-room="invite">${icon('users')}邀请玩家</button>`}
    </div>
    <div class="lb-teams">${teamBanner(room, 0)}${teamBanner(room, 1)}</div>
    <footer>
      <button class="gold" data-room="confirm" ${!host || !ready ? 'disabled' : ''}>
        ${host ? '开始游戏' : '等待房主'}
      </button>
      ${host && !ready ? '<small>双方各需至少一人</small>' : ''}
    </footer>
  </div>`
  const stage = front.firstElementChild
  stage.onclick = (e) => {
    const button = e.target.closest('[data-room]')
    if (!button || button.disabled) return
    const [op, id] = button.dataset.room.split('-')
    if (op === 'leave') return leave()
    if (op === 'invite') return invite()
    if (op === 'confirm') return send({ op: 'start' })
    if (op === 'fill') return send({ op })
    send({ op, id: Number(id) })
  }
  stage.onchange = ({ target }) => {
    const { bot, field } = target.dataset
    const value = Number(target.value)
    send({ op: 'bot', id: Number(bot), [field]: field === 'hero' && value === heroes.length ? null : value })
  }
  if (previous?.bot) stage.querySelector(`[data-bot="${previous.bot}"][data-field="${previous.field}"]`)?.focus({ preventScroll: true })
  if (previous?.room) stage.querySelector(`[data-room="${previous.room}"]`)?.focus({ preventScroll: true })
}
