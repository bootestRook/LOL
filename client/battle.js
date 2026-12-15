import { createWorld } from './world.js'
import { controlledHero } from './player-motion.js'
import { asset } from './assets.js'
import { createControls } from './controls.js'
import { createMatchPointer } from './match-pointer.js'
import { createMinimap } from './minimap.js'
import { createPanels } from './panels.js'
import { createHud } from './hud.js'
import { createAnnouncements } from './announcements.js'
import { head, toast, esc, timeText } from './ui.js'
import { map } from '../shared/map.js'
import { heroes, firstWaveAt } from '../shared/data.js'
import './battle.css'

const signalLabels = { attack: '发起进攻', retreat: '请求撤退', group: '请求集合', here: '注意这里' }
const layout = `<canvas id="field" aria-label="天镜峡谷"></canvas><canvas id="labels"></canvas>
  <div id="wound"></div><div id="killBanner" role="status" aria-atomic="true"></div>
  <div id="alert" hidden></div><div id="feed"></div>
  <div id="statusBox" hidden></div><div id="finale" hidden></div>
  <div id="orientation">横屏游玩视野更佳</div><div id="panels" hidden></div>`

export function createBattle(
  root,
  id,
  initial,
  { send, host, leave, sound, settings, saveSettings, getPing, options, details, closeModal },
) {
  const $ = (s) => root.querySelector(s)
  let state = initial,
    me = state.units.find((u) => u.id === id),
    actor = controlledHero(state.units, id),
    playerPosition = actor
  const { type, team } = me
  const def = heroes[type]
  root.innerHTML = layout
  const announcements = createAnnouncements($('#killBanner'), $('#feed'), me, sound)
  const world = createWorld($('#field'), $('#labels'), id, settings)
  let raf,
    lastT = 0,
    lastMap = 0,
    peek,
    mode,
    selected = null,
    hover = null,
    ended = false,
    order = { x: 0, y: 0, attack: false },
    active = true
  let signals = [],
    alertTimer,
    feedbackTimer,
    watchId = null
  const input = (packet) => {
    if (!active || ended) return
    if (packet.x || packet.y || packet.cast || packet.attack) watchId = null
    if (packet.attack != null) order = packet
    send({ op: 'input', input: packet })
  }
  const signal = (kind, x = actor.x, y = actor.y) => send({ op: 'signal', kind, x, y })
  const panels = createPanels($('#panels'), {
    input,
    close: () => panel(null),
    leave,
    again: () => send({ op: 'again' }),
  })
  function watch(next) {
    if (ended) return
    if (next === watchId) watchId = null
    else if (state.units.find((u) => u.id === next)?.hp) watchId = next
    refreshHud()
  }
  function lock() {
    watchId = null
    settings.locked = !settings.locked
    saveSettings()
    refreshHud()
  }
  function refreshHud() {
    hud.update(state, me, { actor, selected, hover, locked: settings.locked, watchId, ping: getPing() })
  }
  const hud = createHud(root, me, state, { panel, input, signal, watch, lock })
  const minimap = createMinimap($('#mini'), team)
  // Revealed enemy lamps are attack targets, not ordinary world units.
  const targets = units => state.wards.length ? units.concat(state.wards.filter(w => w.enemy)) : units
  const pointer = createMatchPointer(root, $('#field'), settings, () => {
    hud.closeMasks()
    controls.resetGestures()
  })
  const controls = createControls(root, {
    input,
    panel,
    signal,
    lock,
    toggleInfo: hud.toggleInfo,
    maskKey: hud.maskKey,
    toast,
    peek(p) {
      peek = p
      if (p) {
        watchId = null
        world.jump(p)
      }
    },
    world: world.world,
    project: world.project,
    miniWorld: minimap.toWorld,
    getMe: () => actor,
    getBody: () => me,
    gameTime: () => state.time,
    getUnits: () => targets(state.units),
    getWards: () => state.wards.filter(w => !w.enemy && !w.trace && !w.far),
    displayed: () => targets(world.displayed()),
    playerPosition: () => playerPosition,
    blocked: () => !!mode || ended,
    select(id) {
      selected = id
      refreshHud()
    },
    hover(id) {
      hover = id
    },
    drawPointer: pointer.draw,
    center(held) {
      if (held) watchId = null
      world.center(held, playerPosition)
    },
    settings,
    saveSettings,
  })
  function panel(next) {
    if (ended && next !== 'results') return
    if (next) {
      hud.closeMasks()
      hud.hideTip()
      controls.resetGestures()
    }
    if (mode === 'settings' || mode === 'details') closeModal()
    mode = next
    if (!mode) {
      panels.hide()
      controls.restorePointer()
    } else if (mode === 'settings') options()
    else if (mode === 'details') details(type, me.spells)
    else panels.show(mode, state, id, host())
  }

  function banner(message) {
    const el = $('#alert')
    el.innerHTML = message
    clearTimeout(alertTimer)
    el.hidden = false
    alertTimer = setTimeout(() => (el.hidden = true), 2200)
  }
  function receiveSignal(s) {
    signals.push({ ...s, when: performance.now(), age: 0 })
    sound.play('signal')
    const ally = state.units.find((u) => u.id === s.id)
    if (ally)
      banner(`<img src="${head(ally.type)}" alt="">${esc(ally.name.slice(0, 6))}　${signalLabels[s.kind]}`)
  }
  function updateUI() {
    if (selected != null && !state.units.some((u) => u.id === selected && !u.hidden && !u.untargetable && u.hp)) selected = null
    refreshHud()
    $('#wound').style.opacity = me.hp ? Math.max(0, (0.35 - me.hp / me.maxHp) * 2.3) : 0
    $('#field').classList.toggle('dead', !me.hp)
    let msg = ''
    if (!me.hp) msg = '复活倒计时　' + Math.ceil(me.respawn)
    else if (me.backlash) msg = '木偶损毁　' + me.backlash.toFixed(1)
    else if (actor.airborne) msg = '击飞　' + actor.airborne.toFixed(1)
    else if (actor.stun) msg = '眩晕　' + actor.stun.toFixed(1)
    else if (actor.root) msg = '定身　' + actor.root.toFixed(1)
    else if (me.recall) msg = '正在回城　' + me.recall.toFixed(1)
    const status = $('#statusBox')
    status.hidden = !msg
    if (status.textContent !== msg) status.textContent = msg
    if (mode) panels.refresh(state, id, host())
  }
  function receive(next) {
    const prev = me
    const dead = !prev.hp
    if (state.time < firstWaveAt && next.time >= firstWaveAt) banner('全军出击')
    state = next
    me = state.units.find((u) => u.id === id)
    const previousActor = actor
    actor = controlledHero(state.units, id)
    if (actor.id !== previousActor.id || actor.type !== previousActor.type) {
      playerPosition = actor
      order = { x: 0, y: 0, attack: false }
      controls.switchActor()
      hud.closeMasks()
    }
    if (me.level > prev.level) {
      sound.play(me.level === 6 ? 'ultimate' : 'level')
      if (me.level === 6) banner((me.ranks[2] ? '已学习终极技能　' : '可学习终极技能　') + def.skills[2].name)
    } else if (me.points < prev.points) sound.play('learn')
    if (!me.hp && !dead) controls.cancel()
    if (dead && me.hp && (settings.recenter || settings.locked)) {
      watchId = null
      world.home(me)
    }
    if (watchId != null && !state.units.find((u) => u.id === watchId)?.hp) watchId = null
    world.receive(state)
    for (const e of state.events) {
      if (e.kind === 'recall' && e.src === id) world.home(me)
      sound.event(e, me, state.units)
      if (e.kind === 'tideHit' && e.src === actor.id && e.skill === 0 && e.second) controls.landStrike(e.target)
    }
    if (state.winner === null) announcements.receive(state)
    updateUI()
    if (state.winner !== null && !ended) {
      ended = true
      announcements.dispose()
      pointer.dispose()
      closeModal()
      controls.cancel()
      panels.hide()
      mode = null
      peek = map.cores[1 - state.winner]
      watchId = null
      const won = state.winner === team
      root.classList.add('concluded')
      const finale = $('#finale')
      finale.innerHTML = `<img src="${asset('/crest.svg')}" alt=""><div>${won ? '胜利' : '战败'}</div><small>${won ? 'VICTORY' : 'DEFEAT'}</small>`
      finale.className = won ? 'win' : 'loss'
      finale.hidden = false
      sound.screen(won ? 'win' : 'lose')
      feedbackTimer = setTimeout(() => panel('results'), 2550)
    }
  }
  function frame(ms) {
    if (!active) return
    const t = ms * 0.001,
      dt = Math.min(t - lastT, 0.12)
    lastT = t
    pointer.flush()
    const pan = controls.pan()
    if (pan) watchId = null
    const lookingAt = peek || state.units.find((u) => u.id === watchId)
    playerPosition = world.prepare(t, dt, lookingAt, pan, controls.touchAim(), order)
    if (!ended) controls.update()
    const aim = controls.aim()
    world.draw(
      t,
      dt,
      state,
      playerPosition,
      aim,
      controls.clickMark(),
      controls.attackTarget() ?? (order.attack || actor.windup ? actor.target : null),
      selected,
      hover,
    )
    if (t - lastMap > 0.064) {
      signals = signals.filter((s) => (s.age = (ms - s.when) / 1000) < 3)
      minimap.draw(state, id, world.focus, signals, controls.destination(), aim)
      lastMap = t
    }
    if (!ended || mode !== 'results') raf = requestAnimationFrame(frame)
  }
  function resize() {
    world.resize()
  }
  window.addEventListener('resize', resize)
  sound.screen('game')
  if (initial.time < 2) {
    sound.play('start')
    banner('天镜峡谷　·　首波出兵 ' + timeText(firstWaveAt))
  }
  receive(initial)
  function applySettings(key) {
    if (key === 'quality' || key === 'general') resize()
    if (key === 'locked' || key === 'camera') {
      watchId = null
      refreshHud()
    }
    if (me.autoLearn !== settings.autoLearn) input({ autoLearn: settings.autoLearn })
  }
  applySettings()
  raf = requestAnimationFrame(frame)
  return {
    receive,
    signal: receiveSignal,
    cancel() {
      hud.resetTips()
      controls.cancel()
    },
    resize,
    applySettings,
    dismissOptions() {
      if (mode === 'settings' || mode === 'details') {
        mode = null
        controls.restorePointer()
      }
    },
    hostChanged() {
      if (mode) panels.refresh(state, id, host())
    },
    dispose() {
      active = false
      announcements.dispose()
      clearTimeout(alertTimer)
      clearTimeout(feedbackTimer)
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      pointer.dispose()
      controls.dispose()
      hud.dispose()
      world.dispose()
      root.classList.remove('concluded')
      root.replaceChildren()
    },
  }
}
