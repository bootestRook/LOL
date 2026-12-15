import { heroes } from '../shared/data.js'
import { head, icon } from './ui.js'
import { asset } from './assets.js'
import './announcements.css'

const titles = {
  first: '第一滴血',
  double: '双杀',
  triple: '三杀',
  quadra: '四杀',
  penta: '五杀',
  shutdown: '终结',
  rampage: '大杀特杀',
  spree: '势不可挡',
  legendary: '超神',
  execute: '处决',
}
const chains = ['', '', 'double', 'triple', 'quadra', 'penta']
const streaks = { 3: 'rampage', 5: 'spree', 8: 'legendary' }
const sources = {
  minion: ['小兵', 'minion'],
  monster: ['野怪', 'star'],
  core: ['主晶', 'shield'],
  inhibitor: ['兵营水晶', 'shield'],
  tower: ['防御塔', 'tower'],
}

export const voiceLines = Object.fromEntries(
  [...Object.keys(titles), 'ally', 'foe', 'kill', 'death', 'ace'].map((key) => [key, asset(`/voice/${key}.mp3`)]),
)

function cueFor(e, me) {
  if (e.firstBlood) return 'first'
  if (e.multiKill >= 2) return chains[e.multiKill]
  if (e.bounty) return 'shutdown'
  if (streaks[e.streak]) return streaks[e.streak]
  if (e.sourceKind !== 'hero') return 'execute'
  if (e.src === me.id) return 'kill'
  if (e.target === me.id) return 'death'
  return e.team === me.team ? 'ally' : 'foe'
}

const portrait = (type) => `<img src="${head(type)}" alt="">`
const crest = `<svg class="kill-crest" viewBox="0 0 120 16" aria-hidden="true">
  <path fill="currentColor" d="M0 1h38l14 6L29 4zm120 0H82L68 7l23-3zM41 1h11l8 12 8-12h11L68 6l-8 10-8-10z"/>
  <path fill="var(--glow)" d="M56 4l4-4 4 4-4 6zM23 7l22 1 8 3zM97 7l-22 1-8 3z"/>
</svg>`

function markup({ e, cue, side, src }, id) {
  if (cue === 'ace')
    return `<div class="${side} ace" data-cue="ace"><strong>${side === 'ally' ? '敌方' : '我方'}团灭</strong>${crest}</div>`

  const title = titles[cue]
  const killer = e.src === id ? '你' : sources[e.sourceKind]?.[0] ?? heroes[e.type].name
  const victim = e.target === id ? '你' : heroes[e.targetType].name
  const action = e.bounty && cue !== 'shutdown' ? '终结了' : '击杀了'
  const line = `<b>${killer}</b>${action}<b>${victim}</b>`
  return `<div class="${side}" data-cue="${cue}">
    <span class="kill-face">${src}</span>
    <div class="kill-copy">${title ? `<strong>${title}</strong><small>${line}</small>` : line}</div>
    <span class="kill-face victim">${portrait(e.targetType)}</span>
    ${crest}
  </div>`
}

export function createAnnouncements(banner, feed, me, sound) {
  const pending = []
  let timer, fadeTimer, lastId = -1

  // Keep the banner up for reading, but yield as soon as the voice finishes in a fight.
  function showNext() {
    const next = pending.shift()
    clearTimeout(fadeTimer)
    banner.innerHTML = markup(next, me.id)
    fadeTimer = setTimeout(() => banner.replaceChildren(), 2800)
    const { cue, side, e } = next
    const duration = sound.announce(cue, side === 'ally', e.multiKill)
    timer = setTimeout(() => {
      timer = null
      if (pending.length) showNext()
    }, Math.max(cue === 'penta' ? 2250 : 1250, duration))
  }

  function push(e, units) {
    lastId = e.id
    const kill = e.kind === 'kill'
    const kind = kill ? e.sourceKind : units.find((u) => u.id === e.src)?.kind
    const src = kind === 'hero' ? portrait(e.type) : icon(sources[kind]?.[1] ?? 'tower')
    const friendly = kill ? e.targetTeam !== me.team : e.team === me.team
    const side = friendly ? 'ally' : 'foe'
    const cue = kill && cueFor(e, me)
    const label = kill
      ? titles[cue] ?? '击杀'
      : e.kind === 'boss'
        ? '击败了' + (e.targetType === 'dragon' ? '苍龙' : '山岳巨灵')
        : '摧毁' + sources[e.targetKind][0]
    const row = document.createElement('div')
    row.className = side
    row.innerHTML = src + label + (kill ? portrait(e.targetType) : '')
    if (feed.childElementCount >= 5) feed.firstChild.remove()
    feed.append(row)
    setTimeout(() => row.remove(), 4200)
    if (!kill) return

    // Each kill gets a row. Only voice the highest pending tier from one attacker.
    const entry = { e, cue, side, src }
    if (e.multiKill >= 2) {
      const i = pending.findIndex((p) => p.e.src === e.src && p.cue !== 'first' && p.cue !== 'ace')
      if (i >= 0) pending.splice(i, 1)
    }
    pending.push(entry)
    if (e.ace) pending.push({ e, cue: 'ace', side })
    while (pending.length > 3) {
      let i = pending.findIndex((p) => p.cue === 'ally' || p.cue === 'foe')
      if (i < 0) i = pending.findIndex((p) => !['first', 'penta', 'ace'].includes(p.cue))
      pending.splice(Math.max(0, i), 1)
    }
  }

  function receive({ events, units }) {
    if (document.hidden) return
    for (const e of events) {
      if (e.id > lastId && ['kill', 'boss', 'tower'].includes(e.kind)) push(e, units)
    }
    if (!timer && pending.length) showNext()
  }

  function clear() {
    clearTimeout(timer)
    clearTimeout(fadeTimer)
    timer = null
    pending.length = 0
    banner.replaceChildren()
    feed.replaceChildren()
  }
  document.addEventListener('visibilitychange', clear)
  return {
    receive,
    dispose() {
      document.removeEventListener('visibilitychange', clear)
      clear()
    },
  }
}
