import { heroes, items, skillKeys, summoners } from '../shared/data.js'
import { lanes } from '../shared/selection.js'
import { stackLimit } from '../shared/shop.js'
import { head, spellArt, timeText } from './ui.js'
import { itemArt, portrait } from './assets.js'
import './panels.css'
import { shop } from './shop.js'

const coin = `<svg aria-hidden="true" viewBox="0 0 24 24" class="yp-coin">
  <circle cx="12" cy="12" r="10" fill="#d28d30" stroke="#ffebaa" stroke-width="1.6"/>
  <circle cx="12" cy="12" r="7.3" fill="#ffda7a" stroke="#a47025"/>
  <path d="M12 7l5 5-5 5-5-5z" fill="#825024"/>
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
const inventory = (h) =>
  Array.from({ length: 6 }, (_, slot) => {
    const i = h.items[slot]
    if (i == null) return '<span></span>'
    return `<span data-gear="${i}">${itemIcon(i)}</span>`
  }).join('')
const wealth = (h) => h.items.reduce((total, i, slot) => total + items[i].cost * (stackLimit[i] ? h.stacks[slot] : 1), h.gold)
const contribution = (h) => 20 * h.k + 16 * h.a - 11 * h.d
const updateText = (element, value) => {
  if (element.textContent !== String(value)) element.textContent = value
}
const attributes = (item) =>
  item.desc
    .split('　').filter(Boolean)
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
    const anchor = target.closest('.yp-board [data-gear], .yp-board [data-spell]')
    if (!anchor) return hide()
    const { gear, spell } = anchor.dataset
    if (gear != null) {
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
    const top = above >= 5 ? above : box.bottom - outer.top + 8
    tip.style.top = Math.max(5, Math.min(top, outer.height - height - 5)) + container.scrollTop + 'px'
  }
  container.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'mouse') reveal(e.target)
  })
  container.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && e.target.closest('.yp-board')) reveal(e.target)
    else hide()
  })
  container.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') hide()
  })
  container.addEventListener('pointerleave', hide)
  container.addEventListener('scroll', hide)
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
  const rosters = teams.map((t) => initial.units.filter((u) => u.kind === 'hero' && u.owner == null && u.team === t))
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
