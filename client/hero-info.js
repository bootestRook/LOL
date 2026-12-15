import { heroes } from '../shared/data.js'
import './hero-info.css'

const percent = n => Math.round(n * 100) + '%'
// The two columns share their labels and readings with the expanded panel.
const stats = [
  ['攻击力', '#ff9962', h => Math.round(h.atk), 'M4 20l4-5-2-2 2-2 2 2L18 3l4-1-1 5-9 8 2 2-2 2-2-2-4 5z'],
  ['法术强度', '#ab8aff', h => Math.round(h.ap), 'M2 21l8-10 2 2-9 9zM15 1l2 6 6 2-6 2-2 6-2-6-6-2 6-2z'],
  ['护甲', '#f8d181', h => Math.round(h.armor), 'M12 2L2 5l2 10 8 7 8-7 2-10zM12 6l6 2-1 5-5 5-5-5-1-5z'],
  ['魔法抗性', '#53dfff', h => Math.round(h.mr), 'M12 1L2 8l4 11 6 4 6-4 4-11zM12 5l6 5-2 7-4 2-4-2-2-7zM12 7l3 5-3 5-3-5z'],
  ['攻击速度', '#ffe3b8', h => (1 / h.interval).toFixed(2), 'M1 19l9-12H5L2 11h4zm5 3L17 5l-5 1 1-3 10-1-3 10-2 1V8z', ' 次/秒'],
  ['技能急速', '#92deed', h => Math.round(h.abilityHaste), 'M5 2h14v3h-1v2l-4 5 4 5v2h1v3H5v-3h1v-2l4-5-4-5V5H5zm3 3v2h8V5zm0 14h8l-4-4z'],
  ['暴击几率', '#ff6668', h => percent(h.crit), 'M2 19l4-4-5-5 7 2-2-9 6 7 3-9 1 10 7-4-5 8 4 4-8-1-4 5-1-5z'],
  ['移动速度', '#c1e4fc', h => h.speed.toFixed(h.speed >= 10 ? 1 : 2), 'M2 14l7-4-1-8h8l1 10 4 3-1 4h-4v-2l-5 2H1v-3zm-1 7h19v1H1z', ' 米/秒'],
]
const readings = [
  ['生命', h => Math.round(h.hp) + ' / ' + h.maxHp],
  ['资源', h => Math.floor(h.mana) + ' / ' + Math.round(h.maxMana)],
  ['护盾', h => Math.round(h.shield)],
  ['经验', h => h.nextXp ? h.xp + ' / ' + h.nextXp : '已满级'],
  ...stats.map(([name, , read, , unit = '']) => [name, h => read(h) + unit]),
  ['普攻射程', h => +h.range.toFixed(2) + ' 米'],
  ['普攻吸血', h => percent(h.lifesteal)],
  ['冷却缩减', h => percent(h.cdr)],
  ['每秒回血', h => h.hpRegen.toFixed(2)],
  ['每秒回蓝', h => h.manaRegen.toFixed(2)],
]

function sector(id, page, label, path) {
  const hero = page === 'info'
  return `<button id="${id}" class="hero-sector" aria-label="${label}" data-tip="${page}"
    aria-controls="${hero ? 'heroSheet' : 'runeSheet'}" aria-expanded="false"${hero ? ' aria-keyshortcuts="C"' : ''}>
    <svg viewBox="0 0 33 39" aria-hidden="true">
      <path class="sector-rim" d="M1 1A69.5 69.5 0 0 0 11.56 37.83L31.9 25.1A45.5 45.5 0 0 1 25 1Z"/>
      <path class="sector-mark" transform="translate(15 17) rotate(${hero ? 0 : 32})" fill-rule="evenodd" d="${path}"/>
    </svg>
  </button>`
}

export function createHeroInfo(deck) {
  const info = document.createElement('div')
  info.className = 'hero-info'
  info.innerHTML = `
    <div class="hero-summary">${stats.map(([name, color, , path]) =>
      `<span data-tip="stat" data-stat-name="${name}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="${color}" fill-rule="evenodd" d="${path}"/></svg>
        <b></b></span>`).join('')}
    </div>
    <div id="runeSheet" hidden>
      <svg viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M16 1L28 16 16 31 4 16Z M16 8L22 16 16 24 10 16Z"/>
      </svg>
      <span>符文未配置</span>
    </div>
    ${sector('heroInfo', 'info', '英雄信息', 'M0-9L7-5V2L0 9-7 2V-5ZM0-6L-4-3V1L0 5 4 1V-3ZM0-3L2 0 0 3-2 0Z')}
    ${sector('runeInfo', 'runes', '符文面板', 'M-1-9L-7 1H-2L-3 9 7-3H1L3-9Z')}
    <section id="heroSheet" aria-label="英雄信息" hidden>
      <header><strong></strong><span></span></header>
      <dl>${readings.map(([name]) => `<dt>${name}</dt><dd></dd>`).join('')}</dl>
    </section>`
  deck.append(info)
  const summary = info.querySelector('.hero-summary')
  const cells = [...summary.children]
  const sheet = info.querySelector('#heroSheet')
  const runes = info.querySelector('#runeSheet')
  const values = [...sheet.querySelectorAll('dd')]
  const name = sheet.querySelector('strong')
  const level = sheet.querySelector('header span')
  let me

  function set(el, val) {
    if (el.textContent !== String(val)) el.textContent = val
  }

  function update(h) {
    me = h
    cells.forEach((cell, i) => {
      const [, , read, , unit = ''] = stats[i]
      const number = read(h)
      const value = number + unit
      if (cell.dataset.statValue !== value) {
        cell.dataset.statValue = value
        cell.lastElementChild.textContent = number
      }
    })
    if (sheet.hidden) return
    const hero = heroes[h.type]
    set(name, hero.name + ' · ' + hero.role)
    set(level, h.level + ' 级')
    set(values[1].previousElementSibling, hero.energy ? '能量' : '法力')
    set(values.at(-1).previousElementSibling, hero.energy ? '每秒回能' : '每秒回蓝')
    values.forEach((el, i) => set(el, readings[i][1](h)))
  }

  function toggle(page) {
    sheet.hidden = page !== 'info' || !sheet.hidden
    runes.hidden = page !== 'runes' || !runes.hidden
    summary.hidden = !runes.hidden
    info.querySelector('#heroInfo').setAttribute('aria-expanded', String(!sheet.hidden))
    info.querySelector('#runeInfo').setAttribute('aria-expanded', String(!runes.hidden))
    if (me && !sheet.hidden) update(me)
  }
  return { update, toggle }
}
