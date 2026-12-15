import { heroes, summoners, skillOrder } from '../shared/data.js'
import { draftMs, lockedDraftMs, lanes, heroLanes } from '../shared/selection.js'
import { esc, head, icon, skillArt, spellArt } from './ui.js'
import './draft.css'

const laneSymbols = [
  'M2 3h8v8H2zM14 3h8v8h-8zM2 14h8v8H2zM14 14h8v8h-8z',
  'M2 2h19l-4 4H6v11l-4 4zm8 8h5v5h-5zm12-6v18H4l3-3h12V7z',
  'M12 22Q10 14 3 8q5 1 7 4Q10 6 6 1q7 4 8 12L20 2l-3 11 5-5q-5 7-6 12z',
  'M2 2h15l-4 4H6v7l-4 4zm20 20H7l4-4h7v-7l4-4zM1 21 21 1l2 2L3 23z',
  'M22 22H3l4-4h11V7l4-4zm-8-8H9V9h5zM2 20V2h18l-3 3H5v12z',
  'M10 3h4l2 3-4 4-4-4zM2 7l7 1-3 4-4-2zm20 0-7 1 3 4 4-2zm-10 4 4 9-4 3-4-3z',
]

const dial = `<svg class="ds-ring" viewBox="0 0 816 590" fill="none" aria-hidden="true">
  <defs>
    <g id="arc">
      <path d="M111 4A394 394 0 0 0 121 542" stroke="#b89d69" stroke-width="16" stroke-dasharray="1 8" opacity=".75"/>
      <path d="M141 4A374 374 0 0 0 154 542" stroke="#b09152" stroke-width="1.4"/>
      <path d="M141 4A374 374 0 0 0 53 143L71 127 50 173A367 367 0 0 0 40 269L33 251M39 302A374 374 0 0 0 154 542" stroke="#997e48" stroke-width="4"/>
      <path d="M156 532Q208 579 310 586L328 548H317L306 569" stroke="#937538" stroke-width="2.4"/>
    </g>
  </defs>
  <use href="#arc"/><use href="#arc" transform="translate(816 0) scale(-1 1)"/>
</svg>`

const aliases = [
  '霁锋 流云剑客 jifeng jf 战士 剑客 zhanshi zs',
  '绯羽 落日飞翎 feiyu fy 射手 sheshou ss adc',
  '望舒 月宫灵使 wangshu ws 法师 fashi fs',
  '玄岳 镇岳将军 xuanyue xy 坦克 tanke tk',
  '青萝 春山花灵 qingluo ql 辅助 fuzhu fz',
  '烛霄 天灯匠 zhuxiao zx 战士 zhanshi zs',
  '沧律 踏潮客 canglv canglü canglu cl 战士 zhanshi zs',
  '夜衡 司辰使 yeheng yh 刺客 cike ck',
  '绫鸢 驭风使 lingyuan ly 刺客 cike ck',
  '绛离 绘魂师 jiangli jl 傀儡 kuilei 刺客 cike ck',
]
const laneAliases = ['上单 shanglu top', '野区 daye jg', '中单 zhonglu mid', '下路 xialu bot', '游走 fuzhu sup']
const searchTerms = heroes.map((h, i) => [
  h.name, h.role, ...aliases[i].split(' '),
  ...heroLanes[i].flatMap((lane) => [lanes[lane], ...laneAliases[lane].split(' ')]),
])

function matches(i, query) {
  return searchTerms[i].some((term) => {
    let pos = 0
    for (const ch of query) {
      pos = term.indexOf(ch, pos) + 1
      if (!pos) return false
    }
    return true
  })
}

function team(room, side) {
  const rows = room.seats.slice(side * 5, side * 5 + 5).map((p, index) => {
    if (!p) return ''
    const mine = room.id === side * 5 + index
    const h = heroes[p.hero]
    const state = !p.connected && !p.bot ? '离线' : p.locked ? '已锁定' : p.bot ? '随机' : '选用中'
    const spells = p.spells.map((n) => `<img src="${spellArt(n)}" alt="${summoners[n].name}">`).join('')
    return `<div class="ds-member${mine ? ' mine' : ''}${p.locked ? ' locked' : ''}">
      <div class="ds-spells">${spells}</div>
      <div class="ds-face">${h ? `<img src="${head(p.hero)}" alt="">` : '?'}${p.locked ? '<b>✓</b>' : ''}</div>
      <div class="ds-player">
        <strong>${h?.name ?? state}<small>${lanes[p.lane]}</small></strong>
        <span>${p.bot ? '电脑 · ' : ''}${esc(p.name)}</span>
      </div>
      ${h ? `<small class="ds-status">${state}</small>` : ''}
    </div>`
  })
  return `<section class="ds-side side-${side}" aria-label="${side ? '赤霄' : '沧岚'}">${rows.join('')}</section>`
}

function spellChooser(slot, spells, { dialog, closeDialog, send }) {
  const form = dialog(
    '召唤师技能 · ' + 'DF'[slot],
    `<div class="ds-spell-list">${summoners.map((s, i) => `
      <button type="button" data-spell="${i}" aria-pressed="${spells[slot] === i}">
        <img src="${spellArt(i)}" alt="">
        <span><b>${s.name}</b><small>${s.cd} 秒</small>
        ${spells.includes(i) ? `<em>${spells[slot] === i ? '已携带' : '交换 D / F'}</em>` : ''}
        <span>${s.desc}</span></span>
      </button>`).join('')}</div>`,
    null, 'ds-spell-dialog',
  )
  form.onclick = (e) => {
    const button = e.target.closest('[data-spell]')
    if (!button) return
    const spell = Number(button.dataset.spell)
    const pair = [...spells]
    if (spell === pair[1 - slot]) pair.reverse()
    else pair[slot] = spell
    send({ op: 'spells', spells: pair })
    closeDialog()
  }
  form.querySelector('[aria-pressed=true]').focus({ preventScroll: true })
}

export function openDraft(front, actions) {
  const { send, leave, sound } = actions
  let me, deadline = Infinity, lane = -1
  const stage = document.createElement('div')
  stage.className = 'ds-stage'
  stage.innerHTML = `
    ${dial}
    <div class="ds-top">
      <h1>选择你的英雄！</h1>
      <div class="ds-timer"><i></i><strong role="timer"></strong><i></i></div>
    </div>
    <div class="ds-sides"></div>
    <section class="ds-center">
      <div class="ds-filter">
        <nav aria-label="分路筛选">${['全部', ...lanes].map((name, i) =>
          `<button data-lane="${i - 1}" aria-label="${name}" aria-pressed="${i === 0}"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${laneSymbols[i]}"/></svg></button>`).join('')}</nav>
        <select aria-label="按定位筛选"><option value="">全部定位</option>
          ${[...new Set(heroes.map((h) => h.role))].map((role) => `<option>${role}</option>`).join('')}
        </select>
        <label><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
          <input type="search" maxlength="24" placeholder="搜索" aria-label="搜索英雄" autocomplete="off">
        </label>
      </div>
      <div class="ds-grid">
        <button data-random><div>?</div><strong>随机</strong></button>
        ${heroes.map((h, i) => `<button data-hero="${i}" aria-label="选择${h.name}">
          <div><img src="${head(i)}" alt=""></div><strong>${h.name}</strong>
        </button>`).join('')}
        <p hidden>没有匹配的英雄</p>
      </div>
    </section>
    <div class="ds-profile"></div>
    <button class="ds-lock" data-room="lock"></button>
    <div class="ds-bottom">
      <label>我的分路<select aria-label="我的分路">${lanes.map((name, i) => `<option value="${i}">${name}</option>`).join('')}</select></label>
      <div class="ds-loadout"></div>
    </div>
    <button class="ds-exit" data-room="leave">退出</button>`
  front.replaceChildren(stage)
  const find = (sel) => stage.querySelector(sel)
  const search = find('input'), timer = find('[role=timer]'), lock = find('[data-room=lock]')
  const buttons = [...stage.querySelectorAll('[data-hero]')]
  const random = find('[data-random]'), role = find('.ds-filter select')
  function filter() {
    const query = search.value.normalize('NFKC').toLowerCase().replaceAll(/\s/g, '')
    for (const [i, b] of buttons.entries()) {
      b.hidden = (lane >= 0 && !heroLanes[i].includes(lane)) ||
        (role.value && heroes[i].role !== role.value) || !matches(i, query)
    }
    const visible = buttons.filter((b) => !b.hidden)
    find('.ds-grid p').hidden = visible.length > 0
    random.hidden = !visible.length
    random.disabled = me.locked || !visible.some((b) => !b.disabled && +b.dataset.hero !== me.hero)
  }
  function clock() {
    const left = Math.max(0, deadline - performance.now())
    const seconds = String(Math.ceil(left / 1000))
    if (timer.textContent === seconds) return
    timer.textContent = seconds
    stage.style.setProperty('--remaining', left / draftMs)
    stage.classList.toggle('urgent', left <= lockedDraftMs)
  }
  function update(room) {
    me = room.seats[room.id]
    deadline = Math.min(deadline, performance.now() + room.remainingMs)
    clock()
    const side = Math.floor(room.id / 5)
    const allies = room.seats.slice(side * 5, side * 5 + 5)
    find('.ds-sides').innerHTML = team(room, side) + team(room, 1 - side)
    for (const [i, b] of buttons.entries()) {
      const taken = allies.some((p) => p && p !== me && p.hero === i)
      b.disabled = taken || me.locked
      b.classList.toggle('taken', taken)
      b.setAttribute('aria-pressed', me.hero === i)
      b.setAttribute('aria-label', (taken ? '队友已选' : '选择') + heroes[i].name)
    }
    filter()
    lock.disabled = me.locked || me.hero === null
    lock.textContent = me.locked ? '已锁定' : '锁定'
    find('h1').textContent = me.locked ? '等待开战' : '选择你的英雄！'
    find('.ds-bottom select').value = me.lane
    find('.ds-loadout').innerHTML = me.spells.map((i, slot) => `
      <button data-slot="${slot}" aria-label="替换 ${'DF'[slot]} ${summoners[i].name}">
        <img src="${spellArt(i)}" alt=""><kbd>${'DF'[slot]}</kbd>
      </button>`).join('')
    const h = heroes[me.hero]
    find('.ds-profile').innerHTML = h ? `
      <button data-details="${me.hero}" aria-label="${h.name}技能详情">
        <b>${h.name}</b><span>${h.role}</span>
        ${['p', ...skillOrder.slice(0, 4)].map((k) => `<img src="${skillArt(me.hero, k)}" alt="">`).join('')}
        ${icon('arrow')}
      </button>` : ''
  }
  search.oninput = filter
  role.onchange = filter
  find('.ds-bottom select').onchange = (e) => send({ op: 'lane', lane: +e.target.value })
  stage.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b || b.disabled) return
    const data = b.dataset
    if (data.room === 'leave') return leave()
    if (data.room === 'lock') return send({ op: 'lock' })
    if (data.slot != null) return spellChooser(+data.slot, me.spells, actions)
    if (data.lane != null) {
      lane = +data.lane
      for (const item of stage.querySelectorAll('[data-lane]')) item.setAttribute('aria-pressed', item === b)
      return filter()
    }
    if (data.hero == null && b !== random) return
    let hero = +data.hero
    if (b === random) {
      const free = buttons.filter((item) => !item.hidden && !item.disabled && +item.dataset.hero !== me.hero)
      if (!free.length) return
      hero = +free[Math.floor(Math.random() * free.length)].dataset.hero
    }
    sound.play('select')
    send({ op: 'select', hero })
  }
  const interval = setInterval(clock, 150)
  return { update, dispose: () => clearInterval(interval) }
}
