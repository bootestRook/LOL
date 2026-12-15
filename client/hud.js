import {
  heroes, items, skillOrder, skillKeys, skillFor, canLearn, cooldown, manaCost, kegCapacity, upgrades, upgradeCost, starLimit,
} from '../shared/data.js'
import { trinkets } from '../shared/vision.js'
import { head, icon, skillArt, timeText } from './ui.js'
import { asset, itemArt } from './assets.js'
import './hud.css'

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
  <path id="hud-border" d="M9 145V66L2 52V34H96C130 34 139 11 179 11Q201 11 220 23H256L277 7H510L532 23H620L635 12H800V32L806 38V62L799 75V145Z"/>
 </defs>
 <use href="#hud-border" stroke="#010912" stroke-width="8"/>
 <use href="#hud-border" stroke="url(#hud-metal)" stroke-width="5" fill="url(#hud-slate)"/>
 <path stroke="#070e17" stroke-width="4" fill="none" d="M16 144V59L9 50V42H115M230 31H259L280 15H507L530 31H624L639 20H792V57L791 75V144"/>
 <path stroke="#dabe78" stroke-opacity=".55" fill="none" d="M17 146V63L10 51V44H121M230 33H259L280 17H507L530 33H625L639 22H791V63L790 75V144"/>
 <path fill="url(#hud-metal)" d="M2 34H105L34 39L18 47L17 61Z M800 12V37L788 22L747 16Z M110 108L103 121L46 124L106 125Z M636 32L639 43V124L636 137L634 124V44Z"/>
 <path fill="#b1e4d4" d="M14 38L27 40L18 43Z M638 84L636 92L634 84L636 76Z"/>
 <path fill="none" stroke="#d3ac62" stroke-width="1" d="M30 49H118 M25 119H111M237 87H628"/>
 <path fill="#04101c" stroke="#7e623b" d="M236 88H632V136H236Z"/>
 <path stroke="#ccb87c" fill="#0d1924" d="M245 79H273L259 85Z"/>
 <path stroke="#987547" d="M514 81H630" />
 <path fill="#71d7cf" d="M565 81L572 79L579 81L572 83Z"/>
</svg>`

const symbols = {
  speed: 'M1 15L11 2H5L2 6H5ZM7 20L22 8L16 5L9 11H14Z',
  pace: 'M2 14L9 10L8 2H16L17 12L21 15L20 19H16V17L11 19H1L1 16ZM1 21H20V22H1Z',
  drain: 'M12 1C9 7 4 11 4 15A8 8 0 0 0 20 15C20 11 14 5 12 1ZM8 11Q5 18 13 20Q5 20 8 11Z',
  clock: 'M5 2H19V5H18V7L14 12L18 17V19H19V22H5V19H6V17L10 12L6 7V5H5ZM8 5V7H16V5ZM8 19H16L12 15Z',
  lock: 'M12 2L4 6V12H2V14H4L12 22L20 14H22V12H20V6ZM12 4L18 7V13L12 19L6 13V7ZM9 9H15V14H9Z',
  crystal: 'M12 1L5 8L8 17L12 20L16 17L19 8ZM1 12L3 19L12 23L21 19L23 12L17 18L12 21L7 18Z',
}
const glyph = (key) =>
  symbols[key]
    ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${symbols[key]}" fill="currentColor" fill-rule="evenodd"/></svg>`
    : icon(key)

const stats = [
  ['sword', '攻击力', '#ffad76', (h) => h.atk],
  ['shield', '减伤', '#ffdd84', (h) => Math.round(100 * h.armor) + '%'],
  ['speed', '攻击次数 / 秒', '#fadaaf', (h) => (1 / h.interval).toFixed(2)],
  ['pace', '移动速度', '#d2f5ff', (h) => h.speed.toFixed(h.speed >= 10 ? 1 : 2)],
  ['drain', '普攻吸血', '#ff7e82', (h) => Math.round(100 * h.lifesteal) + '%'],
  ['clock', '冷却缩减', '#90e6fc', (h) => Math.round(100 * h.cdr) + '%'],
]
const boon = {
  blue: ['灵泉', '每秒额外回复 6 点法力，移速增加 0.5，冷却缩减增加 15%。', '#99daff'],
  red: ['焰心', '攻击力提高 10%，普攻使目标减速。', '#ff8a75'],
  dragon: ['苍龙', '全队攻击力提高 10%。', '#ffca62'],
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
      ${s.charges ? '<b id="charges" hidden></b>' : ''}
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

function layout(me, friends) {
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
      <div id="buffs">${Object.entries(boon)
        .map(
          ([key, [title, , color]]) =>
            `<span data-tip="boon" data-boon="${key}" style="color:${color}" hidden>${title} <b></b></span>`,
        )
        .join('')}</div>
      <div class="hud-stats">${stats
        .map(
          ([key, , color], i) =>
            `<span data-tip="stat" data-stat="${i}" style="color:${color}">${glyph(key)}<b></b></span>`,
        )
        .join('')}</div>
      <button id="heroBrief" data-tip="hero" aria-label="${heroes[type].name}的英雄技能">
        <img src="${head(type)}" alt=""><strong id="lv"></strong>
      </button>
      <div class="hud-bars">${bar('myhealth')}${bar('mymana', heroes[type].energy)}</div>
      <button id="passive" data-tip="passive" aria-label="被动技能"${type === 5 || type === 6 || type === 7 ? ' class="orb"' : ''}>
        <img src="${skillArt(type, 'p')}" alt="">${type === 5 ? '<span></span>' : ''}
        ${type === 6 ? '<b id="flurry" hidden></b>' : ''}
        ${type === 7 ? '<b id="stars" hidden></b>' : ''}
      </button>
      ${skillOrder.map((i) => spell(me, i)).join('')}
      <button id="recall" data-tip="recall" class="orb" aria-label="回城"><img src="${asset('/art/recall.webp')}" alt=""><kbd>B</kbd></button>
      <div class="hud-gear">${Array.from(
        { length: 6 },
        (_, i) => `<button data-slot="${i}" data-tip="gear" aria-label="装备栏 ${i + 1}"></button>`,
      ).join('')}</div>
      <button id="ward" class="orb" data-tip="ward"><img alt=""><span></span><kbd>4</kbd></button>
      <button id="shop" data-tip="shop" aria-label="装备商店"><img src="${asset('/art/coin.webp')}" alt=""><b id="cash"></b><kbd>P</kbd></button>
      ${type === 5 ? `<button id="stardust" data-tip="stardust" aria-label="星砂强化">${icon('star')}<span>星砂</span><b></b></button>` : ''}
      <button class="orb" id="attack" aria-label="普通攻击"><img src="${asset('/art/attack.webp')}" alt=""></button>
      <button class="orb" id="tower" aria-label="推塔">${icon('tower')}</button>
      <button class="orb" id="minion" aria-label="补兵">${icon('minion')}</button>
      <div id="cancelAim" hidden>${icon('close')}</div>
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

function tooltip(el, h, state, locked) {
  const hero = heroes[h.type]
  const { tip, slot, ally, stat, signal, skill, learn } = el.dataset
  switch (tip) {
    case 'hero':
      return [
        hero.name, hero.role,
        h.nextXp ? `经验　${h.xp} / ${h.nextXp}` : '已满级',
        `暴击率 ${Math.round(h.crit * 100)}%　法强 ${h.ap}　点击查看技能`,
      ]
    case 'stat': {
      const [, name, , read] = stats[stat]
      return [name, read(h)]
    }
    case 'passive':
      return [hero.passive.name, '被动', hero.passive.desc]
    case 'stardust':
      return ['星砂强化', h.silver + ' 星砂', '每 ' + upgradeCost + ' 星砂可在商店强化一次终极技能。',
        '已强化 ' + h.upgrades.filter(Boolean).length + ' / ' + upgrades.length]
    case 'spell': {
      const i = Number(skill ?? learn)
      const s = skillFor(h, i),
        key = skillKeys[i]
      const mana = manaCost(h, i)
      const cost = mana ? (hero.energy ? '　能量 ' : '　法力 ') + mana : ''
      let rank = '召唤师技能'
      if (i < 4) rank = h.ranks[i] ? '等级 ' + h.ranks[i] : '未学习'
      const learnable = canLearn(h, i) ? `　Ctrl + ${key} 升级` : ''
      const unlock = i === 2 && h.level < 6 ? '　6 级可学习' : ''
      if (h.recast?.[i]) {
        const stage = h.returning ? '三段' : '二段'
        return [key + '　' + s.name, rank, s.desc, `${stage}剩余 ${h.recast[i].toFixed(1)} 秒` + cost + learnable]
      }
      const time = +cooldown(h, i).toFixed(1)
      let timing = `冷却 ${time} 秒`
      let desc = s.desc
      if (s.target === 'ally') desc += `　Alt + ${key} 对自己施放`
      if (s.recast) desc += `<br>${s.recast.name}　${s.recast.desc}`
      if (s.charges) {
        timing = `每 ${time} 秒补充一盏`
        if (h.ranks[i]) rank += `　焰灯 ${h.charges}/${kegCapacity(h.ranks[i])}`
        if (h.recharge) timing += `　还需 ${Math.ceil(h.recharge)} 秒`
      }
      if (h.type === 5 && i === 2) {
        const gained = upgrades.filter((_, j) => h.upgrades[j])
        if (gained.length) desc += '<br>已强化　' + gained.map((u) => u.name).join('、')
      }
      if (h.type === 7 && i === 2) rank += `　星印 ${h.stars}/${starLimit}`
      return [key + '　' + s.name, rank, desc, timing + cost + learnable + unlock]
    }
    case 'gear':
    case 'shop': {
      const it = items[h.items[slot]]
      return it
        ? [it.name, it.cost + ' 金币', it.desc, it.passive]
        : ['装备商店', 'P', h.canShop ? '当前可购买或出售装备' : '回到泉水或阵亡时可交易']
    }
    case 'ward': {
      const item = trinkets[h.trinket]
      return [item.name, '饰品 · 4', item.desc, `持续 ${item.duration} 秒　冷却 ${item.cooldown} 秒　商店免费更换`]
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
      if (hero.energy && el.dataset.boon === 'blue') return [title, '增益', '移速增加 0.5，冷却缩减增加 15%。']
      return [title, '增益', text]
    }
    case 'settings':
      return document.pointerLockElement ? ['游戏设置', '', '连按两次 Esc 解锁鼠标'] : ['游戏设置', 'Esc']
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
  if (card.dataset.unit !== String(u.id)) {
    card.dataset.unit = u.id
    const face = hero
      ? `<img src="${head(u.type)}" alt="">`
      : keg ? `<img src="${skillArt(5, 1)}" alt="">`
        : glyph(u.kind === 'tower' ? 'tower' : u.kind === 'minion' ? 'minion' : 'crystal')
    card.innerHTML = `<div class="hud-face">${face}<b></b></div>
      <div><div class="hud-target-title">${title}<span></span></div>
      ${bar('targethealth')}${hero ? bar('targetmana', heroes[u.type].energy) : ''}</div>`
    card.classList.toggle('enemy', enemy)
    card.classList.toggle('keg', keg)
  }
  let detail = hero ? [u.k, u.d, u.a].join(' / ') : u.locked ? '保护中' : '射程 ' + u.range
  if ((u.kind === 'core' || u.kind === 'inhibitor') && !u.locked) detail = '失去保护'
  if (keg) {
    detail = enemy ? '敌方' : u.owner === me.id ? '自己' : '友方'
    if (u.hp === 1 && (enemy || u.owner === me.id)) detail = enemy ? '可拆除' : '可引爆'
  }
  set(card.querySelector('.hud-target-title span'), detail)
  updateBar(card.querySelector('#targethealth'), Math.ceil(u.hp), Math.ceil(u.maxHp))
  if (hero) {
    set(card.querySelector('.hud-face b'), u.level)
    updateBar(card.querySelector('#targetmana'), u.mana, u.maxMana)
  }
}

export function createHud(root, me, state, { panel, input, signal, watch, lock }) {
  const friends = state.units.filter((u) => u.kind === 'hero' && u.team === me.team && u.id !== me.id)
  root.insertAdjacentHTML('beforeend', layout(me, friends))
  const hud = root.querySelector('#hud')
  const $ = (selector) => hud.querySelector(selector)
  const tip = $('.hud-tip')
  const motion = matchMedia('(prefers-reduced-motion:no-preference)')
  const spells = skillKeys.map((_, i) => {
    const spell = skillFor(me, i)
    const button = $(`[data-skill="${i}"]`)
    const learn = $(`[data-learn="${i}"]`)
    const pips = button.parentElement.querySelectorAll('.hud-ranks i')
    return { second: spell.second, button, learn, pips, cost: button.querySelector('small') }
  })
  const charges = $('#charges')
  const flurry = $('#flurry')
  const stars = $('#stars')
  const silver = $('#stardust')
  const trinket = $('#ward')
  const refill = $('#refill')
  const gear = [...hud.querySelectorAll('[data-slot]')]
  const statsText = [...hud.querySelectorAll('[data-stat] b')]
  const buffs = [...hud.querySelectorAll('[data-boon]')]
  let locked, showing, inventory, equipped

  hud.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    showing = null
    tip.hidden = true
    const d = b.dataset
    if (d.learn != null) input({ learn: Number(d.learn) })
    else if (b.id === 'refill') input({ refill: true })
    else if (d.signal) signal(d.signal)
    else if (d.ally != null) watch(Number(d.ally))
    else if (b.id === 'cameraLock') lock()
    else if (b.id === 'shop' || d.slot != null) panel('shop')
    else if (b.id === 'stardust') panel('upgrades')
    else if (b.id === 'scores') panel('scores')
    else if (b.id === 'gameSettings') panel('settings')
    else if (b.id === 'heroBrief' || b.id === 'passive') panel('details')
  }

  function showTip() {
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
    showing = e.target.closest('[data-tip]')
    if (showing) showTip()
  }
  hud.onpointerout = (e) => {
    if (!showing || showing.contains(e.relatedTarget)) return
    showing = null
    tip.hidden = true
  }

  function update(next, player, view) {
    const previous = me
    state = next
    me = player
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
    showCooldown(trinket, me.wardCd, trinkets[equipped].cooldown)
    $('#cameraLock').setAttribute('aria-pressed', String(locked))
    $('#cameraLock').setAttribute('aria-label', locked ? '解锁视角' : '锁定视角')
    $('#shop').classList.toggle('available', me.canShop)
    set($('#lv'), me.level)
    $('#heroBrief').style.setProperty('--xp', (me.nextXp ? me.xp / me.nextXp : 1) + 'turn')
    statsText.forEach((el, i) => set(el, stats[i][3](me)))
    updateBar($('#myhealth'), me.hp, me.maxHp, me.shield ? '+' + me.shield : '')
    updateBar($('#mymana'), me.mana, me.maxMana, '+' + me.manaRegen.toFixed(1))
    updateTarget(
      $('#hud-target'),
      state.units.find((u) => u.id === view.selected),
      me,
    )
    if (me.type === 5) {
      showCooldown($('#passive'), me.burnCd, 15)
      set(silver.querySelector('b'), me.silver)
      silver.classList.toggle('ready', me.silver >= upgradeCost && me.upgrades.includes(false))
      charges.hidden = !me.ranks[1]
      set(charges, me.charges)
      charges.style.setProperty('--charged', Math.max(0, 1 - me.recharge / cooldown(me, 1)) + 'turn')
    } else if (flurry) {
      flurry.hidden = !me.flurry
      if (me.flurry) {
        set(flurry, me.flurry)
        flurry.style.setProperty('--charged', me.flurryTime / 3 + 'turn')
      }
    } else if (stars) {
      stars.hidden = !me.stars
      if (me.stars) {
        set(stars, me.stars)
        stars.style.setProperty('--charged', me.starTime / (me.stars === starLimit ? 5 : 3) + 'turn')
      }
      const q = spells[0].button
      set(q.querySelector('kbd'), me.returning ? 'Q3' : me.recast[0] ? 'Q2' : 'Q')
      spells[1].button.classList.toggle('empowered', !!me.empower)
      $('#attack').classList.toggle('empowered', !!me.empower)
      if (me.empower) hud.style.setProperty('--empower', me.empower / 3 + 'turn')
    }

    const owned = me.items.join()
    if (owned !== inventory) {
      inventory = owned
      gear.forEach((b, i) => {
        const key = me.items[i]
        b.innerHTML = key != null ? `<img alt="" src="${itemArt(key)}">` : ''
        b.setAttribute('aria-label', items[key]?.name || '装备栏 ' + (i + 1))
      })
    }
    for (const b of buffs) {
      const time = me.buffs[b.dataset.boon]
      b.hidden = !time
      if (time) set(b.firstElementChild, Math.ceil(time))
    }
    for (const b of $('#friends').children) {
      const u = state.units.find((a) => a.id === Number(b.dataset.ally))
      b.classList.toggle('watch', view.watchId === u.id)
      b.classList.toggle('ready', u.hp && u.ranks[2] && !u.cd[2] && (u.type !== 7 || u.stars === starLimit))
      set(b.querySelector('b'), u.hp ? '' : Math.ceil(u.respawn))
      const [health, mana] = b.querySelectorAll('em')
      fraction(health, u.hp, u.maxHp)
      fraction(mana, u.mana, u.maxMana)
    }
    spells.forEach((slot, i) => {
      const { button, learn, pips, cost } = slot
      const spell = skillFor(me, i)
      if (spell.second !== slot.second) {
        slot.second = spell.second
        button.querySelector('img').src = skillArt(me.type, spell.second ? i + 'b' : i)
        button.setAttribute('aria-label', spell.name + ' ' + skillKeys[i])
      }
      const recast = me.recast?.[i]
      const recastDuration = heroes[me.type].skills[i].window ?? 3
      button.classList.toggle('recast', !!recast)
      if (recast) button.style.setProperty('--recast', recast / recastDuration + 'turn')
      const rank = me.ranks[i],
        cd = me.cd[i]
      const starUlt = me.type === 7 && i === 2 && rank > 0
      const sealed = starUlt && me.stars < starLimit
      const mana = manaCost(me, i)
      if (starUlt) {
        button.classList.toggle('sealed', sealed)
        button.classList.toggle('aligned', !sealed && !cd && me.mana >= mana)
      }
      const ready = !cd && (previous.cd[i] > 0 || (starUlt && previous.stars < starLimit))
      if (motion.matches && !sealed && (rank > previous.ranks[i] || ready)) {
        button.animate(
          [{ filter: 'brightness(2.4)', boxShadow: '0 0 1em #fee2a3' }, { filter: 'brightness(1)' }],
          360,
        )
      }
      if (learn) {
        learn.hidden = !canLearn(me, i)
        pips.forEach((p, n) => p.classList.toggle('on', n < rank))
      }
      button.classList.toggle('untrained', rank === 0)
      if (cost) {
        cost.hidden = !mana
        if (mana) set(cost, mana)
      }
      button.classList.toggle('dry', me.mana < mana)
      button.classList.toggle('dispel', !!(!me.airborne && me.stun && spell.dispel && rank !== 0 && !cd && me.mana >= mana))
      const duration = recast ? recastDuration : spell.charges && me.charges ? 0.5 : cooldown(me, i)
      showCooldown(button, cd, duration, sealed ? `${me.stars}/${starLimit}` : '')
    })
    if (showing) {
      if (showing.hidden) {
        showing = null
        tip.hidden = true
      } else showTip()
    }
  }

  return { update, dispose: () => hud.remove() }
}
