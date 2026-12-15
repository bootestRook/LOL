import { heroes, items, recommend, salePrice, summoners, upgradeCost, upgrades } from '../shared/data.js'
import { quote, canSell } from '../shared/shop.js'
import { trinkets } from '../shared/vision.js'
import { itemArt } from './assets.js'
import { esc, head, icon, skillArt } from './ui.js'
import { mark } from './shop-icons.js'
import './shop.css'

const tabs = ['推荐', '所有物品', '配装方案']
const roles = ['所有物品', '热门', '战士', '射手', '刺客', '法师', '坦克', '辅助']
const filters = [
  '清空筛选', '攻击', '暴击', '攻击速度', '攻击特效', '护甲穿透', '法术强度', '法力值&回复', '法术穿透',
  '生命值&回复', '护甲', '魔法抗性', '技能急速', '移动速度', '生命偷取与全能吸血',
]
const tiers = ['初始', '基础', '史诗', '传说', '鞋子', '消耗品', '饰品']
const catalog = Object.values(items).sort((a, b) => a.cost - b.cost || a.id - b.id)
const coin = mark('coin')
const lock = mark('lock')
const star = mark('热门')
const picture = (id) => `<img src="${itemArt(id)}" alt="" draggable="false">`
function pressed(button, active) {
  if (button.getAttribute('aria-pressed') !== String(active)) button.setAttribute('aria-pressed', String(active))
}
const tag = (id) => `data-id="${id}" aria-label="${items[id].name} ${items[id].cost} 金币"`
const tile = (id) => `<button class="ys-tile" data-item="${id}" ${tag(id)}><i>${picture(id)}</i><b></b></button>`
const strip = (ids) => ids.map((id) => `<button ${tag(id)}>${picture(id)}</button>`).join('')
const selector = (list, key) => list.map((name) =>
  `<button data-${key}="${name}" aria-label="${name}" data-label="${name}">${mark(name)}</button>`,
).join('')

function starters(player) {
  if (player.spells.some((i) => summoners[i].spell === 'smite')) return [1101, 1102, 1103]
  if (player.lane === 4) return [3865, 1054, 1056]
  switch (heroes[player.type].role) {
    case '法师':
    case '辅助': return [1056, 1082, 1054]
    case '射手': return [1086, 1055, 1083]
    case '坦克': return [1120, 1054, 1055]
    default: return [1055, 1054, 1120]
  }
}

const specialties = {
  1101: '打野进攻', 1102: '打野机动', 1103: '打野防御', 3865: '辅助任务', 1054: '抗压回复',
  1055: '攻守兼备', 1056: '法术续航', 1082: '击杀成长', 1083: '补刀发育', 1086: '高速普攻', 1120: '强化双抗',
  3869: '抵挡爆发', 3870: '保护队友', 3871: '范围爆炸', 3876: '团队加速', 3877: '强化普攻',
}

const petBenefits = {
  1101: '成年后攻击附带灼烧与范围减速',
  1102: '成年后穿过草丛或击杀野怪可加速',
  1103: '成年后击杀野怪或脱战可获得护盾',
}

function recommendations(player, build) {
  if (player.items.includes(3867)) return items[3867].into
  if (player.level === 1 && player.items.every((id) => items[id].tier === '消耗品')) return starters(player)
  const boots = player.items.some((id) => items[id].tier === '鞋子' && id !== 1001)
  const equipped = (id) => player.items.includes(id) || (boots && items[id].tier === '鞋子')
  return [...build.filter((id) => !equipped(id)), ...build.filter(equipped)]
}

function suggestions(player, build) {
  const choices = recommendations(player, build)
  return `<h3>选择一件装备以合成</h3>
    <div class="ys-cards">${choices.slice(0, 3).map((id) => {
      const it = items[id]
      return `<button class="ys-card" ${tag(id)} data-item="${id}">
        <strong>${it.name}</strong><i>${picture(id)}</i><b>${coin}${quote(player, id).price}</b>
        <span>${specialties[id] || it.filters.slice(0, 2).join(' · ') || it.tier}</span>
        <em><small>i</small></em>
        <div>${petBenefits[id] || it.desc.split('　').slice(0, 3).join('<br>')}</div>
      </button>`
    }).join('')}</div>
    ${player.items.includes(3867) ? `<h3>辅助强化</h3><div class="ys-build">${items[3867].into.map(tile).join('')}</div>`
      : `<h3>常规配装</h3><div class="ys-build">${build.map(tile).join('')}</div>`}`
}

function plans(type) {
  const order = [type, ...heroes.map((_, i) => i).filter((i) => i !== type)]
  return order.map((i) => `<h3><img src="${head(i)}" alt="">${heroes[i].name}<small>${heroes[i].role}</small></h3>
    <div class="ys-build">${recommend(i).map(tile).join('')}</div>`).join('')
}

function progress(player, it) {
  if (it.id >= 1101 && it.id <= 1103 && player.jungleTreats != null) return '喂养 ' + player.jungleTreats + ' / 35'
  if (it.id >= 3865 && it.id <= 3877 && player.supportGold != null) return '辅助任务 ' + player.supportGold + ' / 800'
  if (it.tier === '鞋子' && player.lane === 2) return '中路任务 ' + (player.midPoints || 0) + ' / 1350'
  return ''
}

const statMarks = {
  穿甲: '护甲穿透', 基础生命回复: '生命值&回复', 基础法力回复: '法力值&回复',
  治疗和护盾强度: '生命值&回复', 全能吸血: '生命偷取与全能吸血', 韧性: '魔法抗性', 每10秒金币: 'coin',
}

function details(it, player) {
  const stats = it.desc.split('　').filter(Boolean).map((stat) => {
    const [label, amount] = stat.split(' ')
    const symbol = statMarks[label] || (filters.includes(label) ? label : filters.find((k) => label.startsWith(k) || k.startsWith(label)))
    return `<span>${mark(symbol || '热门')}<b>${amount}</b>${label}</span>`
  }).join('')
  return `<header>${picture(it.id)}<strong>${it.name}</strong><b>${coin}${it.cost}</b></header>
    <div class="ys-progress">${progress(player, it)}</div><div class="ys-stats">${stats}</div>${it.passive ? `<p>${esc(it.passive)}</p>` : ''}`
}

// Consume each credited inventory entry once, even when two branches use the same component.
function recipe(player, id) {
  const credit = quote(player, id).consumed.map((slot) => player.items[slot] === 2421 ? 2420 : player.items[slot])
  function branch(part, covered) {
    const index = covered ? -1 : credit.indexOf(part)
    const paid = index !== -1
    if (paid) credit.splice(index, 1)
    const children = items[part].from
    return `<li${paid ? ' class="ys-paid"' : ''}>${tile(part)}
      ${children.length ? `<ul>${children.map((child) => branch(child, covered || paid)).join('')}</ul>` : ''}
    </li>`
  }
  return `<ul class="ys-recipe">${branch(id, false)}</ul>`
}

function shopTip(root, getPlayer) {
  const tip = root.querySelector('.ys-tip')
  const hide = () => { tip.hidden = true }
  function reveal(target) {
    const button = target.closest('[data-label], [data-id]')
    if (!button) return hide()
    const { id, label, gear } = button.dataset
    tip.classList.toggle('ys-info', !!id)
    if (id) {
      const it = items[id]
      const { reason, price } = quote(getPlayer(), +id)
      const footer = gear ? canSell(+id) ? '出售 · ' + salePrice(+id) : '不可出售'
        : reason && reason !== '金币不足' ? reason : price < it.cost ? '合成 · ' + price : ''
      tip.innerHTML = details(it, getPlayer()) + (footer ? `<footer>${footer}</footer>` : '')
    } else {
      tip.textContent = label
    }
    tip.hidden = false
    const anchor = button.getBoundingClientRect()
    const w = tip.offsetWidth, h = tip.offsetHeight
    const x = anchor.right + w + 8 <= innerWidth ? anchor.right + 6 : anchor.left - w - 6
    const y = anchor.top + (anchor.height - h) / 2
    tip.style.left = Math.max(4, Math.min(x, innerWidth - w - 4)) + 'px'
    tip.style.top = Math.max(4, Math.min(y, innerHeight - h - 4)) + 'px'
  }
  root.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'mouse') reveal(e.target)
  })
  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' && e.target.closest('[data-label], [data-trinket]')) reveal(e.target)
    else hide()
  })
  root.addEventListener('pointerleave', hide)
  root.addEventListener('pointerout', (event) => {
    if (!root.contains(event.relatedTarget)) hide()
  })
  root.addEventListener('scroll', hide, true)
}

export function shop(container, player, input, showUpgrades) {
  const build = recommend(player.type)
  const popular = new Set([...build, ...starters(player)])
  for (const id of popular) for (const part of items[id].from) popular.add(part)
  const boots = new Set([1001, ...build.filter((id) => items[id].tier === '鞋子'), 3047, 3111])
  let selected = showUpgrades ? null : recommendations(player, build)[0]
  let tab = tabs[0], role = roles[0], quick = '', descending = false
  const attributes = new Set()

  container.innerHTML = `
    <section class="yp-shop" role="dialog" aria-modal="true" aria-label="装备商店">
      <aside class="ys-quick">
        <div>${tile(2003)}
          ${[3340, 3363, 3364].map((id) => `<button class="ys-tile" data-trinket="${items[id].trinket}" ${tag(id)}>
            <i>${picture(id)}</i><b></b></button>`).join('')}
          ${tile(2055)}
          <button data-quick="消耗品" aria-label="消耗品和饰品" data-label="消耗品和饰品">${icon('back')}</button>
        </div>
        <div>${[...boots].slice(0, 3).map(tile).join('')}
          <button data-quick="鞋子" aria-label="鞋子" data-label="鞋子">${icon('back')}</button>
        </div>
        <button data-op="auto" role="switch" aria-label="自动出装" data-label="自动出装">${mark('automatic')}自动</button>
      </aside>
      <section class="ys-main">
        <nav>${tabs.map((name) => `<button data-tab="${name}">${name}</button>`).join('')}</nav>
        <div class="ys-tools">
          <div class="ys-search">
            <label>${mark('search')}<input type="search" autocomplete="off" aria-label="搜索物品" placeholder="点击此处进行搜索"></label>
            <button data-op="clear-search" aria-label="清空搜索">${icon('close')}</button>
          </div>
          ${player.type === 5 ? `<button data-op="upgrades"><img src="${skillArt(player.type, 2)}" alt="万灯落"><b></b></button>` : ''}
        </div>
        <div class="ys-browse">
          <div class="ys-roles" role="group" aria-label="物品分类">${selector(roles, 'role')}
            <button data-op="sort">${mark('sort')}</button>
          </div>
          <div class="ys-filters" role="group" aria-label="属性筛选">${selector(filters, 'filter')}</div>
          <div class="yp-stock"></div>
        </div>
        <div class="ys-choice"></div>
        <footer class="yp-bag">
          <button data-op="sell"></button><button data-op="undo">撤销</button>
          <b>${coin}<span></span></b><div class="yp-slots"></div>
        </footer>
      </section>
      <aside class="ys-detail">
        <button data-op="close" aria-label="关闭">${icon('close')}</button>
        <div class="ys-item">
          <h3>可合成为</h3><div class="ys-into"></div>
          <div class="ys-tree"></div>
          <button data-op="buy"></button>
          <div class="ys-info"></div>
        </div>
        ${player.type === 5 ? `<div class="ys-upgrades" hidden>
          <h3>万灯落 · 星砂强化</h3>
          ${upgrades.map(({ name, desc }, i) => `<button data-upgrade="${i}">
            <strong>${name}</strong><b></b><span>${desc}</span></button>`).join('')}
        </div>` : ''}
      </aside>
      <aside class="ys-tip" role="tooltip" hidden></aside>
    </section>`
  const root = container.firstElementChild
  const $ = (selector) => root.querySelector(selector)
  const all = (selector) => root.querySelectorAll(selector)
  const search = $('input'), sort = $('[data-op=sort]'), stock = $('.yp-stock')
  const choice = $('.ys-choice'), buy = $('[data-op=buy]'), sell = $('[data-op=sell]')
  const up = $('[data-op=upgrades]')
  shopTip(root, () => player)

  function showStock() {
    const words = search.value.toLowerCase().trim().split(/\s+/)
    const available = catalog.filter((it) => {
      if (it.hidden && !words[0]) return false
      if (quick && it.tier !== quick && !(quick === '消耗品' && it.trinket)) return false
      if (role === '热门' && !popular.has(it.id)) return false
      if (role !== roles[0] && role !== '热门' && (!it.roles.includes(role) || tiers.indexOf(it.tier) > 3)) return false
      for (const attr of attributes) if (!it.filters.includes(attr)) return false
      const terms = [it.name, it.id, it.tier, ...it.filters, ...it.roles, it.desc, it.passive].join(' ').toLowerCase()
      return words.every((word) => terms.includes(word))
    })
    if (descending) available.reverse()
    stock.innerHTML = tiers.map((tier) => {
      const group = available.filter((it) => it.tier === tier)
      return group.length ? `<h3>${tier}</h3><div>${group.map((it) => tile(it.id)).join('')}</div>` : ''
    }).join('') || '<p>没有符合条件的物品</p>'
    stock.scrollTop = 0
    for (const b of all('[data-role]')) pressed(b, b.dataset.role === role && !quick)
    for (const b of all('[data-filter]')) pressed(b, attributes.has(b.dataset.filter))
    for (const b of all('[data-quick]')) pressed(b, quick === b.dataset.quick)
    sort.dataset.label = descending ? '价格从高到低' : '价格从低到高'
    sort.setAttribute('aria-label', sort.dataset.label)
    pressed(sort, descending)
  }

  function showTab(name) {
    tab = name
    for (const b of all('[data-tab]')) pressed(b, b.dataset.tab === tab)
    const browse = tab === tabs[1]
    $('.ys-browse').hidden = !browse
    choice.hidden = browse
    if (browse) {
      choice.replaceChildren()
      showStock()
    } else {
      stock.replaceChildren()
      search.value = ''
      quick = ''
      for (const b of all('[data-quick]')) pressed(b, false)
      choice.innerHTML = tab === tabs[0] ? suggestions(player, build) : plans(player.type)
      choice.scrollTop = 0
    }
    display()
  }

  function select(id) {
    selected = id
    $('.ys-item').hidden = id === null
    if (up) {
      $('.ys-upgrades').hidden = id !== null
      pressed(up, id === null)
    }
    if (id !== null) {
      const it = items[id]
      const into = $('.ys-into')
      into.innerHTML = strip(it.into) + '<span></span>'.repeat(Math.max(0, 7 - it.into.length))
      into.scrollTop = 0
      $('.ys-tree').innerHTML = recipe(player, id)
      $('.ys-item .ys-info').innerHTML = details(it, player)
      $('.ys-item .ys-info').scrollTop = 0
    }
    display()
  }

  function drawBag() {
    $('.yp-slots').innerHTML = Array.from({ length: 6 }, (_, slot) => {
      const id = player.items[slot]
      const count = player.stacks[slot]
      return id == null ? '<span></span>' : `<button ${tag(id)} data-gear="${id}">${picture(id)}${count > 1 ? `<small>${count}</small>` : ''}</button>`
    }).join('')
  }

  function display() {
    $('.yp-bag b span').textContent = player.gold
    $('[data-op=auto]').setAttribute('aria-checked', String(player.auto))
    $('[data-op=undo]').disabled = !player.canShop || !player.canUndo
    const owned = player.items.includes(selected) && canSell(selected)
    sell.disabled = !player.canShop || !owned
    sell.textContent = owned ? '出售 ' + salePrice(selected) : '出售'
    if (up) {
      up.querySelector('b').textContent = player.silver + ' 星砂'
      for (const b of all('[data-upgrade]')) {
        const taken = player.upgrades[b.dataset.upgrade]
        b.disabled = taken || !player.canShop || player.silver < upgradeCost
        b.querySelector('b').textContent = taken ? '已强化' : upgradeCost + ' 星砂'
      }
    }
    const quotes = new Map()
    for (const b of all('button[data-id]')) {
      const id = +b.dataset.id
      pressed(b, b.dataset.trinket ? player.trinket === b.dataset.trinket : id === selected)
      if (!b.classList.contains('ys-tile') && !b.classList.contains('ys-card')) continue
      if (!quotes.has(id)) quotes.set(id, quote(player, id))
      const { price, reason } = quotes.get(id)
      b.classList.toggle('ys-poor', !!reason)
      const cost = b.querySelector('b')
      if (b.dataset.trinket) {
        const key = b.dataset.trinket, level = trinkets[key].level
        const worn = key === player.trinket
        b.disabled = worn || !player.canShop || player.level < level
        cost.textContent = worn ? '已装备' : player.level < level ? level + ' 级' : player.canShop ? '免费' : '需回城'
      } else if (b.classList.contains('ys-tile')) {
        const paid = b.parentElement.classList.contains('ys-paid')
        const locked = reason && reason !== '金币不足' && reason !== '需回城'
        const value = paid ? '✓' : locked ? '锁定' : price || '免费'
        if (cost.dataset.value !== String(value)) {
          cost.dataset.value = value
          cost.innerHTML = value === '锁定' ? lock : value
        }
        if (build.includes(id) && !b.querySelector('i svg') && b.closest('.yp-stock, .ys-quick')) b.querySelector('i').insertAdjacentHTML('beforeend', star)
      }
    }
    if (selected !== null) {
      const { reason, price } = quotes.get(selected)
      $('.ys-item .ys-progress').textContent = progress(player, items[selected])
      buy.disabled = !!reason
      buy.textContent = reason === '金币不足' ? '还差 ' + (price - player.gold) + ' 金币'
        : reason || (items[selected].trinket ? '免费更换' : !price ? '免费合成' : '购买 · ' + price)
    }
  }

  function purchase(id, allowParts = false) {
    const missing = allowParts ? new Set() : null
    const { reason } = quote(player, id, missing)
    if (missing && reason === '金币不足' && [...missing].some(part => !quote(player, part).reason))
      return input({ buy: id, buyParts: true })
    if (reason) return
    const key = items[id].trinket
    input(key ? { trinket: key } : { buy: id })
  }

  search.addEventListener('input', () => {
    if (tab !== tabs[1]) {
      role = roles[0]
      attributes.clear()
    }
    showTab(tabs[1])
  })
  search.addEventListener('keydown', (event) => {
    if (event.isComposing || event.key !== 'Enter') return
    const first = stock.querySelector('button')
    if (first) select(+first.dataset.id)
    search.blur()
  })
  // The match cursor forwards pointerdown and calls .click() on buttons and labels.
  // Native contextmenu, dblclick and automatic input focus aren't available in pointer lock.
  root.addEventListener('pointerdown', (event) => {
    if (document.pointerLockElement) {
      if (event.target.closest('.ys-search label')) return search.focus({ preventScroll: true })
      search.blur()
    }
    if (event.button !== 2) return
    const button = event.target.closest('button[data-id]')
    if (!button || button.disabled) return
    event.preventDefault()
    const id = +button.dataset.id
    if (button.dataset.gear) {
      if (player.canShop && canSell(id)) input({ sell: id })
    } else purchase(id)
  })

  const wallet = (h) => [h.gold, h.auto, h.canShop, h.canUndo, h.silver, h.upgrades, h.trinket,
    h.level, h.items, h.stacks, h.bootsUnlocked, h.jungleDone, h.supportDone, h.brokenArmguard,
    h.midPoints, h.jungleTreats, h.supportGold, !!h.buffs.elixirBuy].join('|')
  let status = wallet(player)
  let lastItem, lastClick
  drawBag()
  select(selected)
  showTab(tab)
  return {
    click(button) {
      const d = button.dataset
      const now = performance.now()
      const double = button === lastItem && now - lastClick < 350
      lastItem = d.id && !double ? button : null
      lastClick = now
      if (d.tab) return showTab(d.tab)
      if (d.trinket) return input({ trinket: d.trinket })
      if (d.id) {
        if (double && !d.gear) return purchase(+d.id, true)
        if (selected !== +d.id) select(+d.id)
        return
      }
      if (d.op === 'clear-search') {
        search.value = ''
        search.focus({ preventScroll: true })
        return showTab(tabs[1])
      }
      if (d.upgrade) return input({ upgrade: +d.upgrade })
      if (d.op === 'upgrades') return select(null)
      if (d.op === 'auto') return input({ auto: !player.auto })
      if (d.op === 'buy') return purchase(selected)
      if (d.op === 'sell') return input({ sell: selected })
      if (d.op === 'undo') return input({ undo: true })
      if (d.op === 'sort') descending = !descending
      if (d.role || d.quick) {
        role = d.role || roles[0]
        quick = d.quick && d.quick !== quick ? d.quick : ''
        if (d.quick) {
          attributes.clear()
          search.value = ''
        }
      }
      if (d.filter) {
        if (d.filter === filters[0]) attributes.clear()
        else if (attributes.has(d.filter)) attributes.delete(d.filter)
        else attributes.add(d.filter)
      }
      showTab(tabs[1])
    },
    refresh(state) {
      const latest = state.units.find((u) => u.id === player.id)
      const next = wallet(latest)
      if (status === next) return
      status = next
      const changed = player.items.join() !== latest.items.join() || player.stacks.join() !== latest.stacks.join()
      const level = player.level !== latest.level
      player = latest
      if (changed) {
        drawBag()
        if (selected !== null) $('.ys-tree').innerHTML = recipe(player, selected)
      }
      if ((changed || level) && tab === tabs[0]) choice.innerHTML = suggestions(player, build)
      display()
    },
  }
}
