import { heroes, skillKeys, skillOrder, skillFor, defaultSpells } from '../shared/data.js'
import { icon, skillArt } from './ui.js'
import './settings.css'

const touch = matchMedia('(pointer: coarse)').matches
const castKeys = [...skillOrder.map((i) => skillKeys[i]), '4']
const allSkills = (quick) => Object.fromEntries(castKeys.map((key) => [key, quick]))
const defaults = {
  camera: {
    locked: touch,
    pointerSpeed: 1,
    mouseSpeed: 50,
    keySpeed: 50,
    zoom: 1,
    wheelZoom: true,
    smoothCamera: true,
    dragCamera: true,
    recenter: true,
    teamOffset: false,
  },
  cast: { smartCast: allSkills(true), castIndicator: false },
  general: { sfx: 0.72, music: 0.32, muted: false, quality: 1, shake: false, autoLearn: touch },
}

// Opening a local HTML attachment can disable persistent storage.
function openPreferences() {
  if (!import.meta.offline) return localStorage
  try {
    localStorage.setItem('storageCheck', '1')
    localStorage.removeItem('storageCheck')
    return localStorage
  } catch {
    return {}
  }
}
export const preferences = openPreferences()

export function loadSettings() {
  const { quickCast = true, ...saved } = JSON.parse(preferences.settings || '{}')
  return { ...defaults.camera, ...defaults.general, ...defaults.cast, smartCast: allSkills(quickCast), ...saved }
}

export function openSettings(dialog, close, settings, hero, inGame, change, spells = defaultSpells) {
  function range(key, title, min, max, step = 0.01) {
    const value = settings[key]
    return `<label class="option-range">${title}
      <input data-setting="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">
      <output></output></label>`
  }
  function check(key, title) {
    return `<label><input type="checkbox" id="${key}" data-setting="${key}" ${settings[key] ? 'checked' : ''}>${title}</label>`
  }
  function castButton(key, index) {
    const skill = skillOrder[index]
    let name, art
    if (key === '4') {
      name = '观星灯'
      art = icon('star')
    } else if (skill < 4 && !heroes[hero]) {
      name = '技能 ' + key
      art = icon('sword')
    } else {
      name = skillFor({ type: hero, spells }, skill).name
      art = `<img src="${skillArt(hero, skill, spells)}" alt="">`
    }
    return `<button type="button" data-cast-key="${key}" aria-label="${key} ${name} 智能施法">
        <b>${art}<kbd>${key}</kbd></b>${name}<span></span></button>`
  }
  const pages = {
    camera: `<div class="option-line"><h3>镜头模式</h3>
        <div class="option-pair">
          <button type="button" data-mode="free">自由镜头</button>
          <button type="button" data-mode="locked">锁定镜头</button>
        </div></div>
      <div class="option-sliders">
        ${touch ? '' : range('pointerSpeed', '锁定光标灵敏度', 0.25, 2, 0.05)}
        ${range('mouseSpeed', '鼠标推屏速度', 0, 100, 1)}
        ${range('keySpeed', '方向键速度', 0, 100, 1)}
        ${range('zoom', '镜头距离', 0.58, 1.24)}
      </div>
      <div class="option-checks">
        ${check('smoothCamera', '镜头平滑')}
        ${check('wheelZoom', '滚轮缩放')}
        ${check('dragCamera', '中键拖动镜头')}
        ${check('recenter', '复活时回到英雄')}
        ${check('teamOffset', '锁定时按阵营偏移')}
      </div>
      <p class="option-note"><kbd>Y</kbd> 切换镜头　<kbd>空格</kbd> 按住跟随自己</p>`,
    cast: `<div class="option-line"><h3>键盘施法</h3>
        <div class="option-pair">
          <button type="button" data-all="quick">全部智能</button>
          <button type="button" data-all="normal">全部普通</button>
        </div></div>
      <div class="cast-keys">${castKeys.map(castButton).join('')}</div>
      <div class="option-checks">${check('castIndicator', '智能施法时显示范围，松键施放')}</div>
      <p class="cast-legend">智能施法默认按键即放。普通施法先瞄准，左键确认。</p>
      <p class="option-note"><kbd>Shift</kbd> + 技能键预览，松键施放　右键或 <kbd>Esc</kbd> 取消</p>`,
    general: `<div class="option-line"><h3>画面与声音</h3>
        <button type="button" data-action="full">${icon('expand')} 全屏</button></div>
      <div class="option-sliders">
        ${range('quality', '画面精度', 0.55, 1.35)}
        ${range('sfx', '音效音量', 0, 1)}
        ${range('music', '背景音乐', 0, 1)}
      </div>
      <div class="option-checks">${check('muted', '静音')}${check('shake', '技能震屏')}${check('autoLearn', '自动加点')}</div>`,
  }
  const form = dialog(
    '游戏设置',
    `<nav class="option-tabs">
       <button type="button" data-page="camera">${icon('camera')}镜头</button>
       <button type="button" data-page="cast">${icon('sword')}施法</button>
       <button type="button" data-page="general">${icon('settings')}综合</button>
     </nav>
     <div class="option-content">
       ${Object.entries(pages).map(([key, html]) => `<section data-pane="${key}">${html}</section>`).join('')}
     </div>
     <footer>
       <button type="button" data-reset>恢复本页默认</button>
       ${inGame ? '<button type="button" data-action="help">操作指南</button><button type="button" data-action="exit">退出对局</button>' : ''}
       <button class="gold">完成</button>
     </footer>`,
    close,
    'options',
  )
  let page
  function show(next) {
    page = next
    for (const b of form.querySelectorAll('[data-page]')) b.setAttribute('aria-pressed', b.dataset.page === page)
    for (const pane of form.querySelectorAll('[data-pane]')) pane.hidden = pane.dataset.pane !== page
    form.querySelector('.option-content').scrollTop = 0
  }
  function syncRange(el) {
    const value = Number(el.value)
    const percent = ((value - el.min) * 100) / (el.max - el.min)
    el.style.setProperty('--level', percent + '%')
    el.nextElementSibling.value = el.step === '1' ? value : Math.round(value * 100) + '%'
  }
  function sync() {
    for (const el of form.querySelectorAll('[data-setting]')) {
      const value = settings[el.dataset.setting]
      if (el.type === 'checkbox') el.checked = value
      else {
        el.value = value
        syncRange(el)
      }
    }
    for (const b of form.querySelectorAll('[data-mode]')) {
      b.setAttribute('aria-pressed', settings.locked === (b.dataset.mode === 'locked'))
    }
    for (const b of form.querySelectorAll('[data-cast-key]')) {
      const active = settings.smartCast[b.dataset.castKey]
      b.setAttribute('aria-pressed', active)
      b.querySelector('span').textContent = active ? '智能' : '普通'
    }
    for (const b of form.querySelectorAll('[data-all]')) {
      b.setAttribute('aria-pressed', castKeys.every((key) => settings.smartCast[key] === (b.dataset.all === 'quick')))
    }
  }
  form.oninput = ({ target }) => {
    const key = target.dataset.setting
    settings[key] = target.type === 'checkbox' ? target.checked : Number(target.value)
    if (target.type === 'range') syncRange(target)
    change(key)
  }
  form.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const { page: next, mode, castKey, all, reset } = b.dataset
    if (next) return show(next)
    if (mode) settings.locked = mode === 'locked'
    else if (all) settings.smartCast = allSkills(all === 'quick')
    else if (castKey) settings.smartCast[castKey] = !settings.smartCast[castKey]
    else if (reset != null) Object.assign(settings, structuredClone(defaults[page]))
    else return
    sync()
    change(reset != null ? page : mode ? 'locked' : 'smartCast')
  }
  show('camera')
  sync()
  form.tabIndex = -1
  form.focus({ preventScroll: true })
}
