import { asset } from './assets.js'
import { defaultSpells } from '../shared/data.js'

const glyphs = {
  camera: 'M12 2v5m0 10v5M2 12h5m10 0h5M12 4a8 8 0 1 1 0 16 8 8 0 1 1 0-16M12 11v2',
  atlas: 'M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zm7-3v17m6-14v17',
  edit: 'M4 20l5-1L21 7l-4-4L5 15zM14 6l4 4',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 5 2c-1 1-2 1-2 3M12 17h.01',
  settings:
    'M10 2h4l1 3 2 1 3-.4 2 3.5-2 2v2l2 2-2 3.5-3-.6-2 1-1 3h-4l-1-3-2-1-3 .6-2-3.5 2-2v-2l-2-2L4 5.6 7 6l2-1zM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  expand: 'M3 9V4h5M16 4h5v5M21 15v5h-5M8 20H3v-5',
  close: 'M5 5l14 14M5 19 19 5',
  users: 'M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M3 20c0-8 15-8 15 0M18 5q5 3 0 6M19 14q3 1 3 5',
  join: 'M12 3h8v18h-8M2 12h13M10 7l5 5-5 5',
  sword: 'M3 21 20 4l-1 5L9 18M5 14l6 6M4 20l3-3M9 15 19 4h1',
  attack: 'M3 21l5-5M4 13l7 7M20 13l-7 7M21 21l-5-5M6 15 17 4l4-1-1 4L9 18M15 12l3 3M12 9 7 4 3 3l1 4 5 5',
  flag: 'M5 22V3l8 2 7-2v10l-7 2-8-2',
  retreat: 'M21 5l-8 7 8 7M12 5l-8 7 8 7',
  tower: 'M4 3h4v3h3V3h3v3h3V3h3v6l-3 3 2 9H5l2-9-3-3zM11 21v-5h2v5',
  minion: 'M3 11 6 5l6-3 6 3 3 6-2 7-7 4-7-4zM3 11l9 4 9-4M12 15v7M12 2v6',
  board: 'M4 20V10h4v10zm6 0V4h4v16zm6 0V8h4v12z',
  back: 'M20 12H4m7-7-7 7 7 7',
  sound: 'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q6 7 0 14',
  muted: 'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',
  net: 'M3 18v2m5-7v7m5-12v12m5-17v17',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 3',
  copy: 'M8 8h12v13H8zM4 16V3h11',
  shield: 'M12 2 3 6l2 11 7 5 7-5 2-11zM12 2v20',
  bow: 'M4 4q13 0 16 16L4 4zm2 14L20 4m-5 0h5v5',
  star: 'M12 1 15 9 23 12 15 15 12 23 9 15 1 12 9 9z',
  flower: 'M12 21C-3 14 3 4 9 9 7 0 17 0 15 9 21 4 27 14 12 21zM12 21V11',
}
export const icon = (name) =>
  `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[name]}"/></svg>`
export const $ = (sel) => document.querySelector(sel)
export const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const timeText = (s) =>
  [Math.floor(s / 60), Math.floor(s % 60)].map((n) => String(n).padStart(2, '0')).join(':')
let toastTimeout
export function toast(s, duration = 2200) {
  const n = $('#notice')
  n.textContent = s
  n.hidden = false
  clearTimeout(toastTimeout)
  toastTimeout = setTimeout(() => (n.hidden = true), duration)
}
export const spellArt = (index) =>
  asset(index === 0 ? '/art/s-d.webp' : index === 1 ? '/art/s-f.webp' : `/art/spell-${index}.svg`)
export function skillArt(i, k, spells = defaultSpells) {
  if (k >= 4) return spellArt(spells[k - 4])
  if (i === 8 && (k === 1 || k === '2b')) return asset('/art/s8-1b.webp')
  return asset(`/art/s${i}-${k}.webp`)
}
export const head = (i) => asset(`/art/p${i}.webp`)
export const heroForms = `<div class="hero-forms" role="group" aria-label="英雄形态">
  <button type="button" data-hero-form="body" aria-pressed="true">本体</button>
  <button type="button" data-hero-form="puppet" aria-pressed="false">傀儡</button>
</div>`
// Automation may use simulated locks only. A missing method never falls back
// to the desktop, including when F8 or the lobby button is used directly.
export function inputLocks(target = document.documentElement) {
  const virtual = globalThis.__yunQueVirtualPointer
  if (!virtual && navigator.webdriver) return null
  const screen = document.documentElement
  const doc = virtual || document
  return {
    requestPointerLock: (virtual || target).requestPointerLock?.bind(target),
    requestFullscreen: (virtual || screen).requestFullscreen?.bind(screen),
    exitPointerLock: doc.exitPointerLock?.bind(doc),
    exitFullscreen: doc.exitFullscreen?.bind(doc),
    keyboard: (virtual || navigator).keyboard,
  }
}
export function fullScreen() {
  const locks = inputLocks()
  if (!locks) return
  const p = document.fullscreenElement
    ? locks.exitFullscreen()
    : locks.requestFullscreen?.()
  p?.catch(() => toast('当前浏览器不支持全屏'))
  if (!p) toast('当前浏览器不支持全屏')
}
