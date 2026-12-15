import { heroes, items, recommend, salePrice, skillKeys, summoners, upgrades, upgradeCost } from '../shared/data.js'
import { lanes } from '../shared/selection.js'
import { trinkets } from '../shared/vision.js'
import { head, spellArt, skillArt, timeText } from './ui.js'
import { asset, itemArt, portrait } from './assets.js'
import './panels.css'

const coin = `<svg aria-hidden="true" viewBox="0 0 24 24" class="yp-coin">
  <circle cx="12" cy="12" r="10" fill="#d28d30" stroke="#ffebaa" stroke-width="1.6"/>
  <circle cx="12" cy="12" r="7.3" fill="#ffda7a" stroke="#a47025"/>
  <path d="M12 7l5 5-5 5-5-5z" fill="#825024"/>
</svg>`
const crest = `<svg aria-hidden="true" class="yp-crest" viewBox="0 0 72 72" fill="none" stroke="currentColor" stroke-width="1.5">
  <circle cx="36" cy="36" r="26"/><circle cx="36" cy="36" r="30" stroke-dasharray="20 3.56"/>
  <path d="m36 2 9 19 24-8-10 23 10 23-24-8-9 19-9-19-24 8 10-23L3 13l24 8z"/>
  <path d="M36 2 45 36 36 70 27 36zm-25 9 50 50m0-50L11 61M2 36h68"/>
</svg>`
const wing = `<svg aria-hidden="true" class="yp-wing" viewBox="0 0 158 52" fill="currentColor">
  <path d="M0 0q36 26 85 18l24-6 19 10 29 2-32 2-16-9-25 5Q35 29 0 0"/>
  <path d="M25 22q43 11 79 0l-7 5-47 6zm30 14q31-3 52-12l17 4-25 4-29 7zM109 5l15 9-16-4-20 4z"/>
  <path d="m132 27-11 9 6-1-35 12 20-12-2 4zM141 27l6 6-6 6-6-6zm-1 15 5-1-17 9z"/>
</svg>`
const closeButton = `<button class="yp-close" data-op="close" aria-label="关闭">
  <svg aria-hidden="true" viewBox="0 0 36 36" fill="none" stroke="currentColor">
    <path opacity=".5" d="M18 1L35 18 18 35 1 18Z"/><path stroke-width="2" d="M11 11L25 25M11 25L25 11"/>
  </svg>
</button>`

const itemIcon = (i) => `<img src="${itemArt(i)}" alt="${items[i].name}" draggable="false">`
const trinketIcon = (key) => `<img src="${asset(`/art/trinket-${key}.svg`)}" alt="">`
const inventory = (h, editable = false) =>
  Array.from({ length: 6 }, (_, slot) => {
    const i = h.items[slot]
    if (i == null) return '<span></span>'
    return editable
      ? `<button data-gear="${i}" aria-label="查看已装备的${items[i].name}">${itemIcon(i)}</button>`
      : `<span data-gear="${i}">${itemIcon(i)}</span>`
  }).join('')
const wealth = (h) => h.items.reduce((total, i) => total + items[i].cost, h.gold)
const contribution = (h) => 20 * h.k + 16 * h.a - 11 * h.d
const updateText = (element, value) => {
  if (element.textContent !== String(value)) element.textContent = value
}
const attributes = (item) =>
  item.desc
    .split('　')
    .map((attr) => {
      const [label, amount] = attr.split(' ')
      return `<span>${label}<b>${amount}</b></span>`
    })
    .join('') + (item.passive ? `<p>${item.passive}</p>` : '')
const spellSlots = [4, 5]

// The tooltip is attached outside the clipped panel so all four edge slots stay readable.
function tooltips(container) {
  const tip = document.createElement('aside')
  tip.className = 'yp-tip'
  tip.setAttribute('role', 'tooltip')
  tip.hidden = true
  const hide = () => {
    tip.hidden = true
  }
  function reveal(target) {
    const anchor = target.closest('[data-gear], [data-spell], [data-trinket]')
    if (!anchor) return hide()
    const { gear, spell, trinket } = anchor.dataset
    if (trinket) {
      const item = trinkets[trinket]
      tip.innerHTML = `<h3>${trinketIcon(trinket)}${item.name}<em>饰品 · 4</em></h3>
        <p>${item.desc}</p><p>持续 ${item.duration} 秒　冷却 ${item.cooldown} 秒</p>
        <p>免费更换，保留冷却进度。</p>`
    } else if (gear != null) {
      const item = items[gear]
      tip.innerHTML = `<h3>${itemIcon(gear)}${item.name}<em>${coin}${item.cost}</em></h3><div class="yp-attributes">${attributes(item)}</div>`
    } else {
      const id = Number(anchor.dataset.summoner)
      const skill = summoners[id]
      tip.innerHTML = `<h3><img src="${spellArt(id)}" alt="">${skillKeys[spell]} · ${skill.name}<em>${skill.cd} 秒</em></h3><p>${skill.desc}</p>`
    }
    if (!tip.isConnected) container.append(tip)
    tip.hidden = false
    const box = anchor.getBoundingClientRect()
    const outer = container.getBoundingClientRect()
    const width = tip.offsetWidth,
      height = tip.offsetHeight
    const above = box.top - outer.top - height - 8
    const left = box.left - outer.left + (box.width - width) * 0.5
    tip.style.left = Math.max(5, Math.min(outer.width - width - 5, left)) + 'px'
    tip.style.top = (above >= 5 ? above : box.bottom - outer.top + 8) + container.scrollTop + 'px'
  }
  container.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'mouse') reveal(e.target)
  })
  container.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && e.target.closest('.yp-board, [data-trinket]')) reveal(e.target)
    else hide()
  })
  container.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') hide()
  })
  container.addEventListener('pointerleave', hide)
  container.addEventListener('scroll', hide)
}

function shop(container, player, input, showUpgrades) {
  const order = recommend(player.type)
  const next = () => order.find((i) => !player.items.includes(i))
  let selected = showUpgrades ? null : next() ?? order[0]
  let gear = player.items.join()
  const wallet = (h) => [h.gold, h.auto, h.canShop, h.silver, h.upgrades, h.trinket, h.level].join()
  let status = wallet(player)
  container.innerHTML = `
    <section class="yp-sheet yp-shop" role="dialog" aria-modal="true" aria-label="装备商店">
      <header class="yp-head">
        <h2>装备商店</h2><span class="yp-divider"></span>
        <div class="yp-access"></div>
        <strong class="yp-gold">${coin}<span></span></strong>
        ${closeButton}
      </header>
      <div class="yp-market">
        <div class="yp-wares">
          <div class="yp-build">
            <span><img src="${head(player.type)}" alt="">推荐出装</span>
            ${order.map((i) => `<button data-gear="${i}" aria-label="推荐装备${items[i].name}">${itemIcon(i)}</button>`).join('')}
          </div>
          <div class="yp-stock">${items
            .map(
              (it, i) => `
            <button class="yp-item" data-item="${i}" data-gear="${i}" aria-label="${it.name} ${it.cost}金币">
              <span class="yp-gem">${itemIcon(i)}</span>
              <span>${it.name}</span>
              <b>${coin}${it.cost}</b><b class="yp-equipped">已装备</b>
            </button>`,
            )
            .join('')}
            ${player.type === 5 ? `
              <button class="yp-item yp-stardust" data-op="upgrades">
                <span class="yp-gem"><img src="${skillArt(player.type, 2)}" alt=""></span>
                <span>万灯落</span><b></b>
              </button>` : ''}
          </div>
        </div>
        <div class="yp-detail">
          <div class="yp-showcase">${crest}<img draggable="false" alt=""></div>
          <div class="yp-detail-name"><h3></h3><div class="yp-attributes"></div></div>
          <button data-op="buy" class="yp-primary"></button>
          <button data-op="sell" class="yp-primary" hidden></button>
        </div>
        ${player.type === 5 ? `
          <div class="yp-upgrades" hidden>
            <h3>万灯落 · 星砂强化</h3>
            ${upgrades.map(({name, desc}, i) => `
              <button data-upgrade="${i}">
                <strong>${name}</strong><b></b>
                <span>${desc}</span>
              </button>`).join('')}
          </div>` : ''}
      </div>
      <footer class="yp-bag">
        <div class="yp-slots"></div>
        <div class="yp-trinkets" role="group" aria-label="饰品">
          <strong>饰品</strong>
          ${Object.entries(trinkets).map(([key, item]) => `
            <button data-trinket="${key}">${trinketIcon(key)}${item.name}<b></b></button>`).join('')}
        </div>
        <button data-op="auto" role="switch">自动出装<span></span></button>
      </footer>
    </section>`

  const gold = container.querySelector('.yp-gold span')
  const access = container.querySelector('.yp-access')
  const stock = [...container.querySelectorAll('[data-item]')]
  const detail = container.querySelector('.yp-detail')
  const stardust = container.querySelector('.yp-stardust')
  const choices = container.querySelector('.yp-upgrades')
  const enhancements = [...container.querySelectorAll('[data-upgrade]')]
  const build = [...container.querySelectorAll('.yp-build button')]
  const icon = container.querySelector('.yp-showcase img')
  const name = container.querySelector('.yp-detail-name h3')
  const stats = container.querySelector('.yp-detail .yp-attributes')
  const bag = container.querySelector('.yp-slots')
  const accessories = [...container.querySelectorAll('[data-trinket]')]
  const buy = container.querySelector('[data-op=buy]')
  const sell = container.querySelector('[data-op=sell]')
  const auto = container.querySelector('[data-op=auto]')

  function select(i) {
    selected = i
    detail.hidden = i === null
    if (choices) {
      choices.hidden = i !== null
      stardust.setAttribute('aria-pressed', String(i === null))
    }
    if (i !== null) {
      const item = items[i]
      icon.src = itemArt(i)
      name.textContent = item.name
      stats.innerHTML = attributes(item)
      detail.classList.toggle('yp-passive', !!item.passive)
    }
    stock.forEach((button, j) => button.setAttribute('aria-pressed', String(j === i)))
    display()
  }
  function display() {
    updateText(gold, player.gold)
    const full = player.items.length >= 6
    for (const [i, button] of stock.entries()) {
      button.classList.toggle('yp-owned', player.items.includes(i))
      button.classList.toggle('yp-poor', items[i].cost > player.gold)
    }
    for (const b of build) {
      const i = +b.dataset.gear
      b.classList.toggle('yp-next', !full && i === next())
      b.classList.toggle('yp-owned', player.items.includes(i))
    }
    for (const b of bag.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(+b.dataset.gear === selected))
    for (const button of accessories) {
      const key = button.dataset.trinket
      const current = player.trinket === key
      const level = trinkets[key].level
      const locked = player.level < level
      button.disabled = current || locked || !player.canShop
      button.setAttribute('aria-pressed', String(current))
      updateText(button.querySelector('b'),
        current ? '已装备' : locked ? level + '级解锁' : player.canShop ? '免费更换' : '需回城')
    }
    auto.setAttribute('aria-checked', String(!!player.auto))
    access.classList.toggle('yp-away', !player.canShop)
    updateText(access, player.canShop ? '可交易' : '回到泉水后可交易')
    if (stardust) {
      const enough = player.silver >= upgradeCost
      updateText(stardust.querySelector('b'), player.silver + ' 星砂')
      stardust.classList.toggle('yp-ready', enough && player.upgrades.includes(false))
      for (const [i, button] of enhancements.entries()) {
        const owned = player.upgrades[i]
        button.disabled = owned || !player.canShop || !enough
        button.classList.toggle('yp-taken', owned)
        updateText(button.querySelector('b'), owned ? '已强化' : upgradeCost + ' 星砂')
      }
      if (selected === null) return
    }
    const taken = player.items.includes(selected)
    const cost = items[selected].cost
    buy.hidden = taken
    sell.hidden = !taken
    buy.disabled = !player.canShop || taken || full || player.gold < cost
    sell.disabled = !player.canShop || !taken
    updateText(
      buy,
      full ? '装备已满' : player.gold < cost ? '还差 ' + (cost - player.gold) + ' 金币' : '购买 · ' + cost,
    )
    updateText(sell, '出售 · ' + salePrice(selected))
  }

  bag.innerHTML = inventory(player, true)
  select(selected)
  return {
    click(button) {
      if (button.dataset.gear != null) select(+button.dataset.gear)
      if (button.dataset.trinket) input({ trinket: button.dataset.trinket })
      if (button === stardust) select(null)
      if (button.dataset.upgrade != null) input({ upgrade: +button.dataset.upgrade })
      if (button === auto) input({ auto: !player.auto })
      if (button === buy && !buy.disabled) input({ buy: selected })
      if (button === sell && !sell.disabled) input({ sell: selected })
    },
    refresh(state) {
      const latest = state.units.find((u) => u.id === player.id)
      const latestGear = latest.items.join()
      const changed = latestGear !== gear
      if (!changed && status === wallet(latest)) return
      player = latest
      gear = latestGear
      status = wallet(latest)
      if (changed) {
        bag.innerHTML = inventory(player, true)
        const nextItem = next()
        if (!buy.hidden && player.items.includes(selected) && nextItem != null && player.items.length < 6) {
          select(nextItem)
          return
        }
      }
      display()
    },
  }
}

function playerRow(h, self, results, mvp) {
  return `<div class="yp-row${h.id === self ? ' yp-self' : ''}" data-seat="${h.id}">
    <span class="yp-avatar">
      <img src="${head(h.type)}" alt="${heroes[h.type].name}" draggable="false">
      <span class="yp-respawn"></span><small></small>
    </span>
    <div class="yp-name">
      <span></span>
      <div>${heroes[h.type].name}<i>${lanes[h.lane]}</i>${h.id === mvp ? '<b class="yp-mvp">MVP</b>' : ''}</div>
    </div>
    ${
      !results
        ? `<div class="yp-spells">${spellSlots
            .map(
              (i, slot) => `
      <span data-spell="${i}" data-summoner="${h.spells[slot]}">
        <img src="${spellArt(h.spells[slot])}" alt="${skillKeys[i]} ${summoners[h.spells[slot]].name}"><b></b>
      </span>`,
            )
            .join('')}</div>`
        : ''
    }
    <div class="yp-kda"></div><div class="yp-cs"></div><div class="yp-slots"></div><strong></strong>
  </div>`
}

function teamSheet(team, roster, id, results, mvp) {
  return `<section class="yp-team ${roster.some((h) => h.id === id) ? 'yp-ally' : 'yp-rival'}">
    <div class="yp-summary">
      <h3>${team === 0 ? '我方' : '敌方'}</h3>
      <strong></strong><div>${coin}<span></span></div>
    </div>
    <div class="yp-row yp-columns">
      <span>英雄</span>${!results ? '<span>D / F</span>' : ''}<span>K / D / A</span><span>补刀</span><span>装备</span><span>经济</span>
    </div>
    ${roster.map((h) => playerRow(h, id, results, mvp)).join('')}
  </section>`
}

function scores(container, initial, player, results, isHost) {
  const won = initial.winner === player.team
  const teams = [player.team, 1 - player.team]
  const rosters = teams.map((t) => initial.units.filter((u) => u.kind === 'hero' && u.team === t))
  const best = results
    ? rosters[won ? 0 : 1].reduce((a, b) =>
        contribution(a) === contribution(b)
          ? wealth(a) >= wealth(b)
            ? a
            : b
          : contribution(a) > contribution(b)
            ? a
            : b,
      )
    : null
  const title = results ? (won ? '胜利' : '战败') : '对局战绩'
  container.innerHTML = `
    ${results ? `<div class="yp-art" style="background-image:url(${portrait(best.type)})"></div>` : ''}
    <section role="dialog" aria-modal="true" aria-label="${title}"
      class="yp-sheet yp-board${results ? ' yp-result ' + (won ? 'yp-win' : 'yp-loss') : ''}">
      <header class="yp-head">
        ${
          results
            ? `
          <div class="yp-banner">${wing}<h2>${title}</h2>${wing}</div>
          <div class="yp-caption">天镜峡谷 <span>${rosters[0].length}V${rosters[1].length}</span> <time></time></div>`
            : `<h2>${title}</h2><span class="yp-divider"></span><time></time>${closeButton}`
        }
      </header>
      <div class="yp-teams">${rosters.map((roster, i) => teamSheet(i, roster, player.id, results, best?.id)).join('')}</div>
      ${
        results
          ? `<footer class="yp-actions">
        <button class="yp-secondary" data-op="leave">返回大厅</button>
        <button class="yp-primary" data-op="again">再来一局</button>
      </footer>`
          : ''
      }
    </section>`

  const timer = container.querySelector('time')
  const again = container.querySelector('[data-op=again]')
  const summaries = [...container.querySelectorAll('.yp-summary')]
  const rows = [...container.querySelectorAll('[data-seat]')].map((row) => ({
    id: +row.dataset.seat,
    nickname: row.querySelector('.yp-name span'),
    identity: row.querySelector('.yp-name div'),
    level: row.querySelector('small'),
    kda: row.querySelector('.yp-kda'),
    slots: row.querySelector('.yp-slots'),
    cs: row.querySelector('.yp-cs'),
    spells: Array.from(row.querySelectorAll('.yp-spells b')),
    gold: row.querySelector('strong'),
    respawn: row.querySelector('.yp-respawn'),
  }))

  function refresh(state, myId, host) {
    updateText(timer, timeText(state.time))
    if (again) {
      again.disabled = !host
      updateText(again, host ? '再来一局' : '等待房主')
    }
    const totals = [0, 0]
    for (const cell of rows) {
      const h = state.units.find((u) => u.id === cell.id)
      const gold = wealth(h)
      totals[h.team] += gold
      updateText(cell.nickname, h.name)
      cell.identity.classList.toggle('yp-bot', h.bot)
      updateText(cell.level, h.level)
      updateText(cell.kda, [h.k, h.d, h.a].join(' / '))
      updateText(cell.gold, gold)
      updateText(cell.cs, h.cs)
      cell.spells.forEach((badge, i) =>
        updateText(badge, h.cd[spellSlots[i]] > 0 ? Math.ceil(h.cd[spellSlots[i]]) : ''),
      )
      updateText(cell.respawn, !results && h.respawn > 0 ? Math.ceil(h.respawn) : '')
      const gear = h.items.join()
      if (cell.gear !== gear) {
        cell.slots.innerHTML = inventory(h)
        cell.gear = gear
      }
    }
    summaries.forEach((summary, i) => {
      updateText(summary.querySelector('strong'), state.kills[teams[i]])
      updateText(summary.querySelector('span'), totals[teams[i]])
    })
  }
  refresh(initial, player.id, isHost)
  return { refresh }
}

export function createPanels(container, { input, close, leave, again }) {
  let panel, mode, previousFocus
  container.classList.add('yp-overlay')
  tooltips(container)
  container.hidden = true
  container.addEventListener('click', (event) => {
    if (event.target === container && mode !== 'results') return close()
    const button = event.target.closest('button')
    if (!button || button.disabled) return
    switch (button.dataset.op) {
      case 'close':
        return close()
      case 'leave':
        return leave()
      case 'again':
        return again()
      default:
        panel?.click?.(button)
    }
  })

  return {
    show(next, state, myId, isHost) {
      const me = state.units.find((u) => u.id === myId)
      if (container.hidden) previousFocus = document.activeElement
      mode = next
      container.hidden = false
      container.scrollTop = 0
      container.classList.toggle('yp-ended', next === 'results')
      panel =
        next === 'shop' || next === 'upgrades'
          ? shop(container, me, input, next === 'upgrades')
          : scores(container, state, me, next === 'results', isHost)
      const dialog = container.querySelector('[role=dialog]')
      dialog.tabIndex = -1
      dialog.focus({ preventScroll: true })
    },
    refresh(state, myId, isHost) {
      panel?.refresh(state, myId, isHost)
    },
    hide() {
      if (container.hidden) return
      container.hidden = true
      panel = mode = null
      container.replaceChildren()
      previousFocus?.focus({ preventScroll: true })
      previousFocus = null
    },
  }
}
