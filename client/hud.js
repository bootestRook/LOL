import {
  heroes, items, itemKeys, skillOrder, skillKeys, skillFor, canLearn, cooldown, manaCost, upgrades, upgradeCost, starLimit, kiteWeaveCd, isDoll,
} from '../shared/data.js'
import { stackLimit, supportCharges } from '../shared/shop.js'
import { trinkets } from '../shared/vision.js'
import { head, icon, skillArt, timeText } from './ui.js'
import { skillTip } from './skill-tip.js'
import { createHeroInfo } from './hero-info.js'
import { asset, itemArt } from './assets.js'
import './hud.css'
import './skill-tip.css'

// The two inset wings share one engraved rim. The centre step clears the rank buttons.
const frame = `<svg class="hud-frame" viewBox="0 0 808 144" aria-hidden="true">
 <defs>
  <linearGradient id="hud-metal" x2="0.28" y2="1">
    <stop stop-color="#ffe6a9"/><stop offset=".17" stop-color="#a17740"/>
    <stop offset=".32" stop-color="#e3c17c"/><stop offset=".59" stop-color="#6c4d2e"/>
    <stop offset=".72" stop-color="#b3985b"/><stop offset="1" stop-color="#534027"/>
  </linearGradient>
  <linearGradient id="hud-slate" x2="0" y2="1">
    <stop stop-color="#234350"/><stop offset=".25" stop-color="#142935"/>
    <stop offset=".6" stop-color="#091a24"/><stop offset="1" stop-color="#071019"/>
  </linearGradient>
  <path id="hud-border" d="M3 145V66L2 52V34H96C130 34 139 11 179 11Q201 11 220 23H256L277 7H510L532 23H620L635 12H800V32L806 38V62L799 75V145Z"/>
 </defs>
 <use href="#hud-border" stroke="#010912" stroke-width="8"/>
 <use href="#hud-border" stroke="url(#hud-metal)" stroke-width="5" fill="url(#hud-slate)"/>
 <path stroke="#070e17" stroke-width="4" fill="none" d="M10 144V59L9 50V42H115M230 31H259L280 15H507L530 31H624L639 20H792V57L791 75V144"/>
 <path stroke="#dabe78" stroke-opacity=".55" fill="none" d="M11 146V63L10 51V44H121M230 33H259L280 17H507L530 33H625L639 22H791V63L790 75V144"/>
 <path fill="url(#hud-metal)" d="M2 34H105L34 39L18 47L17 61Z M800 12V37L788 22L747 16Z M110 124L103 132L46 135L106 136Z M636 32L639 43V124L636 137L634 124V44Z"/>
 <path fill="#b1e4d4" d="M14 38L27 40L18 43Z M638 84L636 92L634 84L636 76Z"/>
 <path fill="none" stroke="#d3ac62" stroke-width="1" d="M30 49H118 M20 132H111M237 87H628"/>
 <path fill="#04101c" stroke="#7e623b" d="M236 88H632V136H236Z"/>
 <path stroke="#ccb87c" fill="#0d1924" d="M245 79H273L259 85Z"/>
 <path stroke="#987547" d="M514 81H630" />
 <path fill="#71d7cf" d="M565 81L572 79L579 81L572 83Z"/>
</svg>`

const symbols = {
  lock: 'M12 2L4 6V12H2V14H4L12 22L20 14H22V12H20V6ZM12 4L18 7V13L12 19L6 13V7ZM9 9H15V14H9Z',
  crystal: 'M12 1L5 8L8 17L12 20L16 17L19 8ZM1 12L3 19L12 23L21 19L23 12L17 18L12 21L7 18Z',
}
const glyph = (key) =>
  symbols[key]
    ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${symbols[key]}" fill="currentColor" fill-rule="evenodd"/></svg>`
    : icon(key)

const boon = {
  blue: ['灵泉', '获得 10 / 15 / 20 技能急速，6 级和 11 级提升。每秒额外回复 6 点法力。', '#99daff'],
  red: ['焰心', '攻击力提高 10%，普攻使目标减速。', '#ff8a75'],
  dragon: ['苍龙', '全队攻击力和法术强度提高 10%。', '#ffca62'],
  titan: ['巨灵', '全队生命上限提高 12%，新生小兵攻击力提高 30%。', '#dfa8ff'],
  omnivamp: ['归元', '普攻和英雄技能造成伤害时回复生命。', '#8bf6bf'],
}
const signals = {
  attack: ['进攻', 'sword'],
  retreat: ['撤退', 'retreat'],
  group: ['集合', 'flag'],
}
const names = {
  core: '主晶',
  inhibitor: '兵营水晶',
  keg: '焰灯',
  melee: '近战兵',
  ranged: '远程兵',
  cannon: '炮车',
  super: '超级兵',
  small: '野怪',
  blue: '灵泉守卫',
  red: '焰心守卫',
  dragon: '苍龙',
  titan: '山岳巨灵',
}

function bar(id, energy) {
  return `<div id="${id}" class="hud-bar${energy ? ' energy' : ''}"><i></i><b></b><small></small></div>`
}

function spell(me, i) {
  const s = skillFor(me, i),
    key = skillKeys[i]
  // A reconnect during a free recast still needs a cost badge when the chain ends.
  const hasCost = i < 4 && heroes[me.type].skills[i].mana
  const ranks = i === 2 ? 3 : 5
  return `<div class="hud-slot hud-${key}">
    <button data-skill="${i}" class="cast orb${s.second ? ' recast' : ''}" data-tip="spell" aria-label="${s.name} ${key}">
      <img src="${skillArt(me.type, s.second ? i + 'b' : i, me.spells)}" alt="">
      <span></span><kbd>${key}</kbd>${hasCost ? '<small></small>' : ''}
      ${s.charges || ([8, 9].includes(me.type) && i === 1) ? '<b id="charges" hidden></b>' : ''}
      ${[8, 9].includes(me.type) && i === 2 ? '<b class="swap-count" hidden></b>' : ''}
    </button>
    ${
      i < 4
        ? `<div class="hud-ranks">${'<i></i>'.repeat(ranks)}</div>
      <button hidden data-learn="${i}" data-tip="spell" aria-label="升级${heroes[me.type].skills[i].name}">
        <svg viewBox="0 0 24 24"><path d="M2 15L12 4L22 15L12 10Z M5 20L12 13L19 20L12 17Z" fill="currentColor"/></svg>
      </button>`
        : ''
    }
  </div>`
}

function maskControls(enemies) {
  return `<div id="maskPanel">
    <button id="maskToggle" aria-controls="maskList" aria-expanded="false" aria-keyshortcuts="V">
      <kbd>V</kbd><span></span><b></b>
    </button>
    <div id="maskList" role="group" aria-label="选择化身" hidden>
      ${enemies.map((u, n) => `<button data-mask="${u.id}" aria-keyshortcuts="${n + 1}">
        <img src="${head(u.type)}" alt=""><kbd>${n + 1}</kbd>
        <span>${heroes[u.type].name}</span></button>`).join('')}
    </div>
    <div id="puppetBars" hidden>
      <strong></strong><span></span>
      ${bar('puppethealth')}${bar('puppetmana')}
    </div>
  </div>`
}

function layout(me, friends, enemies) {
  const type = me.type
  return `<div id="hud">
    <div id="stick-area"><div id="stick"><div id="knob"></div></div></div>
    <div id="ribbon">
      ${me.canPlaceDummy ? '<button id="placeDummy" aria-pressed="false">放置假人 <kbd>T</kbd></button>' : ''}
      ${me.canRefill != null ? '<button id="refill"></button>' : ''}
      <button id="scores" data-tip="scores" aria-label="战绩">
        <span class="hud-kills"><b id="our"></b>${icon('attack')}<b id="their"></b></span>
        <span id="kda"></span><span class="hud-cs">${icon('minion')}<b id="cs"></b></span>
      </button>
      <div class="hud-time"><time id="gameTime"></time><span>${icon('net')}<small id="ms"></small></span></div>
      <button id="gameSettings" data-tip="settings" aria-label="游戏设置">${icon('settings')}</button>
    </div>
    <div id="hud-target" hidden></div>
    <div class="hud-map">
      <canvas id="mini" aria-label="小地图"></canvas>
      <div id="friends">${friends
        .map(
          (u) =>
            `<button data-ally="${u.id}" data-tip="ally" aria-label="观察${heroes[u.type].name}">
            <img alt="" src="${head(u.type)}"><b></b><i></i>
            <span><em></em></span><span${heroes[u.type].energy ? ' class="energy"' : ''}><em></em></span>
          </button>`,
        )
        .join('')}
      </div>
      <div id="signals">
        ${Object.entries(signals)
          .map(
            ([key, [title, image]]) =>
              `<button data-signal="${key}" data-tip="signal" aria-label="${title}">${icon(image)}</button>`,
          )
          .join('')}
        <button id="cameraLock" data-tip="lock" aria-label="锁定视角">${glyph('lock')}</button>
      </div>
    </div>
    <div class="hud-deck${heroes[type].energy ? ' energy' : ''}">
      ${frame}
      ${type === 5 ? '<div id="castWindup" hidden aria-hidden="true"><b></b><i></i></div>' : ''}
      <div id="buffs">${Object.entries(boon)
        .map(
          ([key, [title, , color]]) =>
            `<span data-tip="boon" data-boon="${key}" style="color:${color}" hidden>${title} <b></b></span>`,
        )
        .join('')}</div>
      <button id="heroBrief" data-tip="hero" aria-label="${heroes[type].name}的英雄信息">
        <img src="${head(type)}" alt=""><strong id="lv"></strong>
      </button>
      <div class="hud-bars">${bar('myhealth')}${bar('mymana', heroes[type].energy)}</div>
      <button id="passive" data-tip="passive" aria-label="被动技能"${[5, 6, 7, 8].includes(type) ? ' class="orb"' : ''}>
        <img src="${skillArt(type, 'p')}" alt="">${type === 5 || type === 8 ? '<span></span>' : ''}
        ${type === 6 ? '<b id="flurry" hidden></b>' : ''}
        ${type === 7 ? '<b id="stars" hidden></b>' : ''}
      </button>
      ${skillOrder.map((i) => spell(me, i)).join('')}
      <button id="recall" data-tip="recall" class="orb" aria-label="回城"><img src="${asset('/art/recall.webp')}" alt=""><kbd>B</kbd></button>
      <div class="hud-gear">${Array.from(
        { length: 6 },
        (_, i) => `<button data-slot="${i}" data-tip="gear" aria-label="装备栏 ${i + 1}"></button>`,
      ).join('')}</div>
      <button id="ward" class="orb" data-tip="ward"><img alt=""><span></span><kbd>4</kbd><b id="wardCharges" hidden></b></button>
      <button id="shop" data-tip="shop" aria-label="装备商店"><img src="${asset('/art/coin.webp')}" alt=""><b id="cash"></b><kbd>P</kbd></button>
      ${type === 5 ? `<button id="stardust" data-tip="stardust" aria-label="星砂强化">${icon('star')}<span>星砂</span><b></b></button>` : ''}
      ${type === 9 ? maskControls(enemies) : ''}
      <button class="orb" id="attack" aria-label="普通攻击"><img src="${asset('/art/attack.webp')}" alt=""></button>
      <button class="orb" id="tower" aria-label="推塔">${icon('tower')}</button>
      <button class="orb" id="minion" aria-label="补兵">${icon('minion')}</button>
      <div id="cancelAim" hidden>${icon('close')}</div>
      <aside class="skill-tip" id="skill-tip" role="tooltip" hidden></aside>
    </div>
    <div class="hud-tip" role="tooltip" hidden></div>
  </div>`
}

function set(node, text) {
  if (node.textContent !== String(text)) node.textContent = text
}
const fraction = (el, value, max) => {
  el.style.width = (100 * value) / max + '%'
}

function menuTip(kind, open) {
  const info = kind === 'info'
  return `<div class="menu-name">${info ? '英雄信息<span>[C]</span>' : '符文面板'}</div>
    点击${open ? '收起' : '打开'}菜单
    <div class="menu-note">${info ? '查看英雄属性和信息。' : '查看你的符文页和信息。'}</div>`
}

function tooltip(el, h, state, locked) {
  const hero = heroes[h.type]
  const { tip, slot, ally, signal } = el.dataset
  switch (tip) {
    case 'hero':
      return [
        hero.name, hero.role,
        h.nextXp ? `经验　${h.xp} / ${h.nextXp}` : '已满级',
        `暴击率 ${Math.round(h.crit * 100)}%　射程 ${Number(h.range.toFixed(2))} 米　点击查看属性`,
      ]
    case 'stat': {
      const { statName, statValue } = el.dataset
      if (statName === '攻击力') return [statName, statValue, `基础 ${Math.round(h.baseAtk)}　额外 ${Math.round(h.atk - h.baseAtk)}`]
      if (statName === '护甲' || statName === '魔法抗性') {
        const physical = statName === '护甲'
        const value = physical ? h.armor : h.mr
        return [statName, statValue, `${physical ? '物理' : '魔法'}减伤 ${(100 * value / (100 + Math.abs(value))).toFixed(1)}%`]
      }
      if (statName === '技能急速') return [statName, statValue, `冷却缩减 ${(100 * h.cdr).toFixed(1)}%`]
      return [statName, statValue]
    }
    case 'stardust':
      return ['星砂强化', h.silver + ' 星砂', '每 ' + upgradeCost + ' 星砂可在商店强化一次终极技能。',
        '已强化 ' + h.upgrades.filter(Boolean).length + ' / ' + upgrades.length]
    case 'gear':
    case 'shop': {
      const it = items[h.items[slot]]
      if (!it) return ['装备商店', 'P', h.canShop ? '当前可购买或出售装备' : '回到泉水或阵亡时可交易']
      const key = it.active ? '　按 ' + itemKeys[slot] + ' 使用' : ''
      const cd = h.gearCd[it.id]
      const timing = cd > 0 ? '　冷却 ' + Math.ceil(cd) + ' 秒' : ''
      const progress = h.progress[slot] == null ? '' : '　当前进度 ' + h.progress[slot]
      return [it.name, it.cost + ' 金币' + key, it.desc, (it.passive || '') + progress + timing]
    }
    case 'ward': {
      const item = trinkets[h.trinket]
      const charge = h.wardRecharge > 0 ? '　充能还需 ' + Math.ceil(h.wardRecharge) + ' 秒' : ''
      return [item.name, '饰品 · 4', item.desc, `充能 ${h.wardCharges} / ${item.maxCharges}${charge}　商店免费更换`]
    }
    case 'recall':
      return ['回城', 'B', '引导 4 秒后回到泉水。移动、受到伤害、攻击或施法会中断引导。']
    case 'scores':
      return ['对局战绩', 'Tab', '双方击杀　　击杀 / 死亡 / 助攻　　补刀']
    case 'ally': {
      const u = state.units.find((a) => a.id === Number(ally))
      return [heroes[u.type].name + '　' + u.level + ' 级', '', '点击切换观察视角']
    }
    case 'signal':
      return ['发送信号', signals[signal][0]]
    case 'lock':
      return [locked ? '解锁视角' : '锁定视角', 'Y', '按住空格跟随自己']
    case 'boon': {
      const [title, text] = boon[el.dataset.boon]
      if (hero.energy && el.dataset.boon === 'blue') return [title, '增益', '获得 10 / 15 / 20 技能急速，6 级和 11 级提升。']
      return [title, '增益', text]
    }
    case 'settings':
      return ['游戏设置', 'Esc', 'F8 切换全屏']
  }
}

function showCooldown(button, cd, duration, hint = '') {
  button.classList.toggle('waiting', cd > 0)
  const cover = button.querySelector('span')
  if (cd) cover.style.setProperty('--left', Math.min(1, cd / duration) + 'turn')
  set(cover, cd > 1 ? Math.ceil(cd) : cd > 0 ? cd.toFixed(1) : hint)
}

function updateBar(bar, value, max, extra = '') {
  bar.style.setProperty('--filled', (100 * value) / max + '%')
  set(bar.children[1], Math.floor(value) + ' / ' + max)
  set(bar.children[2], extra)
}

function updateTarget(card, u, me) {
  card.hidden = !u?.hp || u.hidden
  if (card.hidden) return
  const hero = u.kind === 'hero'
  const keg = u.kind === 'keg'
  const enemy = u.team !== me.team
  const title = hero
    ? heroes[u.type].name
    : u.kind === 'tower'
      ? ['外塔', '内塔', '高地塔', '门牙塔'][u.tier - 1]
      : names[u.kind] ?? names[u.type]
  const combatant = hero || u.kind === 'minion' || u.kind === 'monster'
  if (card.dataset.unit !== String(u.id) || card.dataset.type !== String(u.type)) {
    card.dataset.unit = u.id
    card.dataset.type = u.type
    const face = hero
      ? `<img src="${head(u.type)}" alt="">`
      : keg ? `<img src="${skillArt(5, 1)}" alt="">`
        : glyph(u.kind === 'tower' ? 'tower' : u.kind === 'minion' ? 'minion' : 'crystal')
    card.innerHTML = `<div class="hud-face">${face}<b></b></div>
      <div><div class="hud-target-title">${title}<span></span></div>
      ${bar('targethealth')}${hero ? bar('targetmana', heroes[u.type].energy) : ''}
      ${combatant ? '<div class="target-stats"></div>' : ''}</div>`
    card.classList.toggle('enemy', enemy)
    card.classList.toggle('keg', keg)
  }
  let detail = hero ? [u.k, u.d, u.a].join(' / ') : u.locked ? '保护中' : '射程 ' + u.range
  if (hero && u.owner != null) detail = isDoll(u) ? '木偶' : '化身'
  if ((u.kind === 'core' || u.kind === 'inhibitor') && !u.locked) detail = '失去保护'
  if (keg) {
    detail = enemy ? '敌方' : u.owner === me.id ? '自己' : '友方'
    if (u.hp === 1 && (enemy || u.owner === me.id)) detail = enemy ? '可拆除' : '可引爆'
  }
  set(card.querySelector('.hud-target-title span'), detail)
  updateBar(card.querySelector('#targethealth'), Math.ceil(u.hp), Math.ceil(u.maxHp))
  if (combatant) {
    set(card.querySelector('.hud-face b'), u.level)
    set(card.querySelector('.target-stats'), `攻击 ${Math.round(u.atk)}　护甲 ${Math.round(u.armor)}　魔抗 ${Math.round(u.mr)}`)
  }
  if (hero) updateBar(card.querySelector('#targetmana'), u.mana, u.maxMana)
}

export function createHud(root, me, state, { panel, input, signal, watch, lock }) {
  const players = state.units.filter(u => u.kind === 'hero' && u.owner == null && u.id !== me.id)
  const friends = players.filter(u => u.team === me.team)
  const enemies = players.filter(u => u.team !== me.team && u.type !== 9)
  root.insertAdjacentHTML('beforeend', layout(me, friends, enemies))
  const hud = root.querySelector('#hud')
  const $ = (selector) => hud.querySelector(selector)
  const tip = $('.hud-tip')
  const card = $('.skill-tip')
  const events = new AbortController()
  const shifts = new Set()
  let lastCard
  const motion = matchMedia('(prefers-reduced-motion:no-preference)')
  const spells = skillKeys.map((_, i) => {
    const spell = skillFor(me, i)
    const button = $(`[data-skill="${i}"]`)
    const learn = $(`[data-learn="${i}"]`)
    const pips = button.parentElement.querySelectorAll('.hud-ranks i')
    return { name: spell.name, type: me.type, button, learn, pips, cost: button.querySelector('small') }
  })
  const charges = $('#charges')
  const swapCount = $('.swap-count')
  const flurry = $('#flurry')
  const stars = $('#stars')
  const silver = $('#stardust')
  const castWindup = $('#castWindup')
  let lastCast
  const trinket = $('#ward')
  const wardCharges = $('#wardCharges')
  const refill = $('#refill')
  const gear = [...hud.querySelectorAll('[data-slot]')]
  const heroInfo = createHeroInfo($('.hud-deck'))
  const buffs = [...hud.querySelectorAll('[data-boon]')]
  const masks = $('#maskList')
  const maskButton = $('#maskToggle')
  const puppetBars = $('#puppetBars')
  let actor = me
  let locked, showing, inventory, equipped

  hud.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.id === 'passive' && e.pointerType !== 'touch') return
    hideTip()
    const d = b.dataset
    if (d.learn != null) input({ learn: Number(d.learn) })
    else if (b === maskButton) {
      if (actor.maskTime) input({ mask: null })
      else {
        masks.hidden = !masks.hidden
        maskButton.setAttribute('aria-expanded', String(!masks.hidden))
      }
    } else if (d.mask != null) {
      input({ mask: Number(d.mask) })
      closeMasks()
    } else if (b.id === 'refill') input({ refill: true })
    else if (d.signal) signal(d.signal)
    else if (d.ally != null) watch(Number(d.ally))
    else if (b.id === 'cameraLock') lock()
    else if (b.id === 'shop') panel('shop')
    else if (b.id === 'stardust') panel('upgrades')
    else if (b.id === 'scores') panel('scores')
    else if (b.id === 'gameSettings') panel('settings')
    else if (d.tip === 'info' || d.tip === 'runes') heroInfo.toggle(d.tip)
    else if (b.id === 'heroBrief' && !matchMedia('(pointer: coarse)').matches) heroInfo.toggle('info')
    else if (b.id === 'heroBrief' || b.id === 'passive') panel('details')
  }

  function hideTip() {
    showing?.removeAttribute('aria-describedby')
    showing = null
    tip.hidden = card.hidden = true
  }

  function showTip() {
    const { tip: kind, skill, learn } = showing.dataset
    const menu = kind === 'info' || kind === 'runes'
    if (kind === 'passive' || kind === 'spell' || menu) {
      const index = kind === 'passive' ? 'p' : Number(skill ?? learn)
      const expanded = !menu && shifts.size > 0
      const caster = skill != null && index < 4 ? actor : me
      const html = menu ? menuTip(kind, showing.getAttribute('aria-expanded') === 'true') : skillTip(caster, index, expanded)
      if (lastCard !== html) {
        card.innerHTML = html
        card.classList.toggle('expanded', expanded)
        card.classList.toggle('compact', kind === 'runes')
        lastCard = html
      }
      if (card.hidden) {
        showing.setAttribute('aria-describedby', card.id)
        card.hidden = false
      }
      return
    }
    const [name, key, desc, note] = tooltip(showing, me, state, locked)
    const text =
      `<strong>${name}${key !== '' ? `<em>${key}</em>` : ''}</strong>` +
      (desc ? `<p>${desc}</p>` : '') +
      (note ? `<small>${note}</small>` : '')
    if (!tip.hidden && tip.innerHTML === text) return
    tip.innerHTML = text
    tip.hidden = false
    const r = showing.getBoundingClientRect()
    const x = Math.max(
      8,
      Math.min(innerWidth - tip.offsetWidth - 8, r.left + (r.width - tip.offsetWidth) / 2),
    )
    const y = r.top < tip.offsetHeight + 12 ? r.bottom + 10 : r.top - tip.offsetHeight - 10
    tip.style.left = x + 'px'
    tip.style.top = y + 'px'
  }
  hud.onpointerover = (e) => {
    if (e.pointerType !== 'mouse') return
    const next = e.target.closest('[data-tip]')
    if (next === showing) return
    hideTip()
    showing = next
    if (showing) showTip()
  }
  hud.onpointerout = (e) => {
    if (!showing || showing.contains(e.relatedTarget)) return
    hideTip()
  }

  // Pointer lock forwards synthetic hover events without keyboard modifiers.
  function shift(e) {
    if (e.key !== 'Shift' || e.repeat) return
    if (e.type === 'keydown') shifts.add(e.code)
    else shifts.delete(e.code)
    if (!card.hidden) showTip()
  }
  function resetTips() {
    shifts.clear()
    hideTip()
  }
  const options = { signal: events.signal }
  function closeMasks() {
    if (!masks || masks.hidden) return
    masks.hidden = true
    maskButton.setAttribute('aria-expanded', 'false')
  }
  function maskKey(e) {
    if (!masks) return false
    if (e.code === 'KeyV') {
      if (!e.repeat) maskButton.click()
      return true
    }
    if (masks.hidden) return false
    if (/^Digit[1-5]$/.test(e.code)) {
      if (!e.repeat) masks.children[Number(e.code.at(-1)) - 1]?.click()
      return true
    }
    closeMasks()
    return e.code === 'Escape'
  }
  // Only the forwarded event has a real target when the match owns the pointer.
  if (masks) window.addEventListener('pointerdown', e => {
    if (!e.target.closest('#maskPanel')) closeMasks()
  }, options)

  function updateMasks() {
    const { cost } = heroes[9].passive
    const selected = enemies.find(u => u.id === me.maskTarget)
    const masked = actor.maskTime > 0
    const controlling = actor.owner != null
    const locked = controlling && (actor.binding || actor.airborne || actor.stun || actor.untargetable)
    const disabled = !!locked || !me.hp || me.backlash > 0 || !enemies.length || (!masked && me.shards < cost)
    if (disabled || masked) closeMasks()
    maskButton.disabled = disabled
    set(maskButton.querySelector('span'), masked ? '还原' : selected ? heroes[selected.type].name : '化身')
    set(maskButton.querySelector('b'), masked ? actor.maskTime.toFixed(1) + '秒' : me.shards + '/' + cost)
    for (const b of masks.children) b.setAttribute('aria-pressed', String(Number(b.dataset.mask) === me.maskTarget))
    hud.classList.toggle('controlling', controlling)
    $('.hud-deck').classList.toggle('energy', !!heroes[actor.type].energy)
    puppetBars.hidden = !controlling
    if (!controlling) return
    set(puppetBars.querySelector('strong'), masked ? heroes[actor.type].name : '木偶')
    const warning = actor.leash > 0
    const status = warning ? '超距 ' + actor.leash.toFixed(1) + '秒'
      : actor.binding ? '缚魂 ' + actor.binding.toFixed(1) + '秒'
      : masked ? '魂片 ' + me.shards : ''
    set(puppetBars.querySelector('span'), status)
    puppetBars.classList.toggle('warning', warning)
    updateBar($('#puppethealth'), Math.ceil(actor.hp), actor.maxHp)
    const resource = $('#puppetmana')
    resource.hidden = !masked
    if (masked) {
      resource.classList.toggle('energy', !!heroes[actor.type].energy)
      updateBar(resource, actor.mana, actor.maxMana)
    }
  }

  window.addEventListener('keydown', shift, options)
  window.addEventListener('keyup', shift, options)
  window.addEventListener('blur', resetTips, options)
  document.addEventListener('visibilitychange', resetTips, options)

  function update(next, player, view) {
    const previous = actor
    state = next
    me = player
    actor = view.actor
    if (masks) updateMasks()
    locked = view.locked
    if (refill) {
      refill.disabled = !me.canRefill
      set(refill, me.level < trinkets.far.level ? '升至' + trinkets.far.level + '级' : '刷新冷却')
    }
    set($('#cash'), Math.floor(me.gold))
    set($('#our'), state.kills[me.team])
    set($('#their'), state.kills[1 - me.team])
    set($('#kda'), [me.k, me.d, me.a].join(' / '))
    set($('#gameTime'), timeText(state.time))
    set($('#ms'), import.meta.offline ? '单机' : view.ping + ' ms')
    set($('#cs'), me.cs)
    if (equipped !== me.trinket) {
      equipped = me.trinket
      trinket.querySelector('img').src = asset(`/art/trinket-${equipped}.svg`)
      trinket.setAttribute('aria-label', trinkets[equipped].name + ' 4')
    }
    showCooldown(trinket, me.wardCd, me.wardCooldown)
    wardCharges.hidden = trinkets[equipped].maxCharges === 1
    set(wardCharges, me.wardCharges)
    wardCharges.style.setProperty('--charged', Math.max(0, 1 - me.wardRecharge / me.wardCooldown) + 'turn')
    $('#cameraLock').setAttribute('aria-pressed', String(locked))
    $('#cameraLock').setAttribute('aria-label', locked ? '解锁视角' : '锁定视角')
    $('#shop').classList.toggle('available', me.canShop)
    set($('#lv'), me.level)
    $('#heroBrief').style.setProperty('--xp', (me.nextXp ? me.xp / me.nextXp : 1) + 'turn')
    heroInfo.update(me)
    updateBar($('#myhealth'), me.hp, me.maxHp, me.shield ? '+' + me.shield : '+' + me.hpRegen.toFixed(1))
    updateBar($('#mymana'), me.mana, me.maxMana, '+' + me.manaRegen.toFixed(1))
    updateTarget(
      $('#hud-target'),
      state.units.find((u) => u.id === view.selected),
      me,
    )
    if (me.type === 5) {
      if (!me.hp || !me.castLock) castWindup.hidden = true
      else {
        const cast = state.events.find(e => e.kind === 'cast' && e.src === me.id && !e.spell)
        if (cast && cast.id !== lastCast) {
          lastCast = cast.id
          const { name, windup } = heroes[me.type].skills[cast.skill]
          castWindup.hidden = !windup
          if (windup) {
            set(castWindup.firstElementChild, name)
            const fill = castWindup.lastElementChild.animate({ transform: ['scaleX(0)', 'scaleX(1)'] }, windup * 1000)
            fill.onfinish = () => {
              if (lastCast === cast.id) castWindup.hidden = true
            }
          }
        }
      }
      showCooldown($('#passive'), me.burnCd, 15)
      set(silver.querySelector('b'), me.silver)
      silver.classList.toggle('ready', me.silver >= upgradeCost && me.upgrades.includes(false))
    } else if (me.type === 8) {
      showCooldown($('#passive'), me.weaveCd, kiteWeaveCd(me))
    } else if (flurry) {
      flurry.hidden = !me.flurry
      if (me.flurry) {
        set(flurry, me.flurry)
        flurry.style.setProperty('--charged', me.flurryTime / 3 + 'turn')
      }
    } else if (stars) {
      stars.hidden = !me.stars
      stars.classList.toggle('full', me.stars === starLimit)
      if (me.stars) {
        set(stars, me.stars)
        stars.style.setProperty('--charged', me.starTime / (me.stars === starLimit ? 5 : 3) + 'turn')
      }
    }
    if (charges) {
      const kite = actor.type === 8
      charges.hidden = !kite && (actor.type !== 5 || !actor.ranks[1])
      if (swapCount) swapCount.hidden = !kite || !actor.kiteField
      if (!charges.hidden) {
        const recharge = kite ? actor.swapRecharge : actor.recharge
        const fill = Math.max(0, 1 - recharge / cooldown(actor, 1)) + 'turn'
        set(charges, kite ? actor.swaps : actor.charges)
        charges.style.setProperty('--charged', fill)
        if (swapCount && !swapCount.hidden) {
          set(swapCount, actor.swaps)
          swapCount.style.setProperty('--charged', fill)
        }
      }
    }
    if (actor.type === 7 || previous.type === 7) {
      const q = spells[0].button
      set(q.querySelector('kbd'), actor.returning ? 'Q3' : actor.type === 7 && actor.recast[0] ? 'Q2' : 'Q')
      spells[1].button.classList.toggle('empowered', !!actor.empower)
    }
    if (actor.type === 8 || previous.type === 8) {
      spells[0].button.classList.toggle('empowered', !!actor.kiteEmpower)
    }
    if ([7, 8].includes(actor.type) || [7, 8].includes(previous.type)) {
      const empower = actor.kiteEmpower || actor.empower
      $('#attack').classList.toggle('empowered', !!empower)
      if (empower) hud.style.setProperty('--empower', empower / 3 + 'turn')
    }

    const owned = me.items.join()
    if (owned !== inventory) {
      inventory = owned
      gear.forEach((b, i) => {
        const item = items[me.items[i]]
        b.classList.toggle('orb', !!item?.active)
        const hotkey = item?.active ? `<kbd>${itemKeys[i]}</kbd>` : ''
        b.innerHTML = item ? `<img alt="" src="${itemArt(item.id)}">${hotkey}<span></span><b></b>` : ''
        b.setAttribute('aria-label', item ? item.name + (item.active ? ' ' + itemKeys[i] : '') : '装备栏 ' + (i + 1))
      })
    }
    gear.forEach((button, i) => {
      const id = me.items[i]
      const cd = me.gearCd[id]
      const count = me.stacks[i]
      button.classList.toggle('waiting', cd > 0)
      button.classList.toggle('depleted', count === 0)
      if (id == null) return
      const showCount = stackLimit[id] || id === 2031 || supportCharges[id]
      set(button.querySelector('b'), showCount ? count : me.progress[i] ?? '')
      set(button.querySelector('span'), cd > 1 ? Math.ceil(cd) : cd > 0 ? cd.toFixed(1) : '')
    })
    for (const b of buffs) {
      const time = me.buffs[b.dataset.boon]
      b.hidden = !time
      if (time) set(b.firstElementChild, Math.ceil(time))
    }
    for (const b of $('#friends').children) {
      const u = state.units.find((a) => a.id === Number(b.dataset.ally))
      b.classList.toggle('watch', view.watchId === u.id)
      b.classList.toggle('ready', u.hp && u.ranks[2] && !u.cd[2] && !u.kiteField && (u.type !== 7 || u.stars === starLimit))
      set(b.querySelector('b'), u.hp ? '' : Math.ceil(u.respawn))
      const [health, mana] = b.querySelectorAll('em')
      fraction(health, u.hp, u.maxHp)
      fraction(mana, u.mana, u.maxMana)
    }
    spells.forEach((slot, i) => {
      const { button, learn, pips, cost } = slot
      const caster = i < 4 ? actor : me
      const spell = skillFor(caster, i)
      if (caster.type !== slot.type || spell.name !== slot.name) {
        slot.name = spell.name
        slot.type = caster.type
        button.querySelector('img').src = skillArt(caster.type, spell.second || isDoll(caster) ? i + 'b' : i, caster.spells)
        button.setAttribute('aria-label', spell.name + ' ' + skillKeys[i])
      }
      const recast = caster.recast?.[i]
      const kit = isDoll(caster) ? heroes[9].puppetSkills : heroes[caster.type].skills
      const recastDuration = spell.swap ? kit[caster.kiteField ? 2 : 1].duration : kit[i].window ?? 3
      button.classList.toggle('recast', !!recast)
      const linked = spell.swap && caster.kiteTime
      button.classList.toggle('linked', !!linked)
      if (recast || linked) button.style.setProperty('--recast', (recast || linked) / recastDuration + 'turn')
      const rank = caster.ranks[i],
        cd = caster.cd[i]
      const starUlt = caster.type === 7 && i === 2 && rank > 0
      const sealed = (starUlt && caster.stars < starLimit) || (!!spell.swap && !caster.kite)
      const mana = manaCost(caster, i)
      button.classList.toggle('sealed', sealed)
      button.classList.toggle('aligned', starUlt && !sealed && !cd && caster.mana >= mana)
      const ready = !cd && (previous.cd[i] > 0 || (starUlt && previous.stars < starLimit))
      if (motion.matches && !sealed && caster.id === previous.id && caster.type === previous.type &&
          (rank > previous.ranks[i] || ready)) {
        button.animate(
          [{ filter: 'brightness(2.4)', boxShadow: '0 0 1em #fee2a3' }, { filter: 'brightness(1)' }],
          360,
        )
      }
      if (learn) {
        learn.hidden = !canLearn(me, i)
        pips.forEach((p, n) => p.classList.toggle('on', n < rank))
      }
      button.classList.toggle('untrained', rank === 0 && !spell.swap)
      if (cost) {
        cost.hidden = !mana
        if (mana) set(cost, mana)
      }
      button.classList.toggle('dry', caster.mana < mana)
      button.classList.toggle('dispel', !!(!caster.airborne && !caster.backlash && caster.stun && spell.dispel &&
        rank !== 0 && !cd && caster.mana >= mana))
      const duration = spell.swap ? cooldown(caster, 1) : recast ? recastDuration
        : spell.charges && caster.charges ? 0.5 : cooldown(caster, i)
      showCooldown(button, cd, duration, starUlt && sealed ? `${caster.stars}/${starLimit}` : '')
    })
    if (showing) {
      if (showing.hidden || !showing.isConnected) hideTip()
      else showTip()
    }
  }

  return {
    update, hideTip, resetTips, closeMasks, maskKey,
    toggleInfo() {
      hideTip()
      heroInfo.toggle('info')
    },
    dispose() {
      events.abort()
      hud.remove()
    },
  }
}
