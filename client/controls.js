import { canLearn, castBuffer, heroes, itemKeys, items, manaCost, skillFor, skillKeys, starLimit } from '../shared/data.js'
import { allyWard, canAttack, canTargetSpell, destination, distSq, inside, itemAims, itemTarget, spellTarget } from '../shared/aim.js'
import { blocked as inWall, map } from '../shared/map.js'
import { isElixir, supportCharges } from '../shared/shop.js'
import { trinkets, wardLocation } from '../shared/vision.js'
import { panInput, wheelZoom } from './camera.js'
import { createOrders } from './orders.js'

const spells = skillKeys.map((key) => 'Key' + key)
const wardSkill = -2
// Negative preview IDs reserve -1 for attack-move, -2 for trinkets, then the six inventory slots.
const gearSlot = (skill) => -3 - skill
const gearKeys = itemKeys.map((key) => 'Digit' + key)
function skillOf(button) {
  if (button.id === 'ward') return wardSkill
  if (button.dataset.slot != null) return -3 - Number(button.dataset.slot)
  return Number(button.dataset.skill)
}
function definition(me, skill) {
  if (skill === wardSkill) return trinkets[me.trinket]
  if (skill < wardSkill) {
    const id = me.items[gearSlot(skill)]
    if (id === 2055 || supportCharges[id]) return trinkets.ward
    return itemAims[id] ?? { mode: 'self', range: 0 }
  }
  const def = skillFor(me, skill)
  return me.recastPending?.includes(skill) ? def.recast : def
}
const valid = (u) => u && !u.hidden && !u.untargetable && u.hp > 0
const clip = (n) => Math.min(map.size, Math.max(0, n))
const buildingHeight = { tower: 5.1, inhibitor: 3.4, core: 6.15 }

// Pick the vertical silhouette from the camera projection, including the top of a tower.
function pick(cursor, units, project, attacker) {
  let hit,
    best = Infinity
  for (const u of units) {
    if (!valid(u) || (attacker && !canAttack(attacker, u))) continue
    const lift = u.lift || 0
    const base = project(u.x, u.y, lift)
    const width = Math.max(10, Math.abs(project(u.x + u.r, u.y, lift).x - base.x) * 1.18)
    if (Math.abs(cursor.x - base.x) > width * 1.6) continue
    const h =
      u.kind === 'hero' || u.type === 'super'
        ? 2.2
        : u.kind === 'monster'
          ? Math.max(1.5, u.r * 1.95)
          : buildingHeight[u.kind] ?? 1.4
    const top = project(u.x, u.y, h + lift)
    const height = Math.max((base.y - top.y) / 2, width * 0.72)
    const dx = (cursor.x - (base.x + top.x) / 2) / width
    const dy = (cursor.y - (base.y + top.y) / 2) / (height + width * 0.45)
    const d = dx * dx + dy * dy
    // Leave a lantern's centre clickable even when an enemy stands on it.
    const score = u.kind === 'keg' ? d - 0.15 : d
    if (d < 1 && score < best) {
      best = score
      hit = u
    }
  }
  return hit
}

export function createControls(
  root,
  {
    input,
    panel,
    signal,
    peek,
    world,
    miniWorld,
    getMe,
    getBody,
    gameTime,
    blocked,
    toast,
    getUnits,
    getWards,
    displayed,
    playerPosition,
    project,
    select,
    hover,
    drawPointer,
    lock,
    toggleInfo,
    maskKey,
    center,
    settings,
    saveSettings,
  },
) {
  const $ = (selector) => root.querySelector(selector)
  const field = $('#field'),
    mini = $('#mini'),
    dummyButton = $('#placeDummy'),
    cancelAim = $('#cancelAim')
  const stick = $('#stick'),
    knob = $('#knob'),
    recallButton = $('#recall')
  const attacks = { hero: $('#attack'), minion: $('#minion'), tower: $('#tower') }
  const held = new Map(),
    keys = new Set()
  const listeners = new AbortController()
  const on = (target, event, fn) => target.addEventListener(event, fn, { signal: listeners.signal })
  const command = createOrders(input, getMe, getUnits)
  const buttons = new Map(Array.from(root.querySelectorAll('[data-skill], #ward, .hud-gear [data-slot]'), (b) => [skillOf(b), b]))
  const motion = matchMedia('(prefers-reduced-motion: no-preference)')
  const priority = () => [...held.values()].at(-1)
  let aimState, cursor, mouse, right, middle, mapPress, joy, recallId, hoverId, pendingWard
  let pendingLamp, lampCast = 0
  let clickMark = null, attackPress = null
  let placing = false,
    attackMove = false,
    ping = false,
    tab = false,
    dead = false
  const point = (p) => (p.map ? miniWorld(p.x, p.y) : world(p.x, p.y))
  const at = (p, attackableOnly = false) =>
    p && !p.map ? pick(p, displayed(), project, attackableOnly && getMe()) : null

  function updatePointer() {
    const u = at(cursor, attackMove)
    const id = u?.id ?? null
    if (id !== hoverId) {
      hoverId = id
      hover(id)
    }
    const hostile = !!(u && !u.locked && canAttack(getMe(), u))
    if (attackPress && (attackMove || !hostile || id !== attackPress.id || performance.now() >= attackPress.until))
      attackPress = null
    field.classList.toggle('hostile', hostile)
    field.classList.toggle('attack-aim', attackMove)
    field.classList.toggle('attack-press', !!attackPress)
    const style = ping || placing || aimState ? 'crosshair' : !attackMove && u && !hostile ? 'pointer' : ''
    if (field.style.cursor !== style) field.style.cursor = style
    drawPointer()
  }

  function jumpWards() {
    const wards = getWards()
    // A slow render can take longer than this entire window. Expire a ward
    // prediction on simulation time, or immediately after a confirmed removal.
    if (pendingWard && (gameTime() > pendingWard.until || getMe().trinket !== 'ward' ||
      (getMe().wardCd > 0 && !wards.some(w => w.id === pendingWard.id)))) pendingWard = null
    if (!pendingWard || wards.some(w => w.id === pendingWard.id)) return wards
    return [...wards, pendingWard]
  }

  function gearTarget(skill, p, pointer) {
    const me = playerPosition()
    const gear = definition(getMe(), skill)
    if (gear.target) {
      const hit = at(pointer)
      if (hit?.kind === 'hero') p = hit
      const victim = itemTarget(displayed(), me, getMe().items[gearSlot(skill)], p, valid)
      return { skill, gear, ground: victim || p || me, invalid: !victim }
    }
    if (!p && gear.mode === 'dash') p = { x: me.x + Math.cos(me.angle), y: me.y + Math.sin(me.angle) }
    const ground = p || me
    return { skill, gear, ground, invalid: gear.global && distSq(me, ground) > gear.range ** 2 }
  }

  function targetAim(skill) {
    const me = playerPosition()
    const def = definition(getMe(), skill)
    if (def.mode === 'self') return { skill, x: 0, y: 0 }
    if (!cursor) return null
    if (skill < wardSkill) return gearTarget(skill, point(cursor), cursor)
    if (def.target === 'ally') {
      const wards = jumpWards()
      let p = point(cursor)
      // 4 → W can arrive before the first ward snapshot. Stick to that new
      // lantern even if the original cursor was beyond its placement range.
      if (pendingWard && distSq(p, pendingWard.aim) <= def.radius ** 2) {
        p = wards.find(w => w.id === pendingWard.id)
      } else if (!cursor.map) {
        const allies = displayed().filter(u => canTargetSpell(me, def, u))
        for (const w of wards) allies.push(allyWard(me, w))
        p = pick(cursor, allies, project) ?? p
      }
      return { skill, x: p.x - me.x, y: p.y - me.y, ground: { x: p.x, y: p.y }, wards }
    }
    if (def.target) {
      const hit = at(cursor, true)
      if (hit) return { skill, x: hit.x - me.x, y: hit.y - me.y, ground: { x: hit.x, y: hit.y } }
    }
    // Ground targeting remains under the cursor, even when leading a moving unit.
    const ground = point(cursor)
    return { skill, x: ground.x - me.x, y: ground.y - me.y, ground }
  }

  function aim() {
    if (attackMove) return { skill: -1, ground: cursor && !cursor.map ? point(cursor) : null }
    if (!aimState) return null
    const { skill, x, y, cancel, ground } = aimState
    if (typeof aimState.id !== 'number') return targetAim(skill)
    if (skill < wardSkill) {
      const me = playerPosition()
      const p = ground ?? (x || y ? { x: me.x + x, y: me.y + y } : null)
      return { ...gearTarget(skill, p), cancel }
    }
    if (!ground) {
      const wards = definition(getMe(), skill).target === 'ally' ? jumpWards() : undefined
      return { skill, x, y, cancel, wards }
    }
    const me = playerPosition()
    return { skill, x: ground.x - me.x, y: ground.y - me.y, ground, cancel }
  }

  function use({ skill, x, y, ground, wards, gear, invalid }) {
    if (skill < wardSkill) {
      if (invalid) return toast(!gear.target ? '超出施放范围' : gear.target === 'enemy' ? '请瞄准敌方英雄' : '请瞄准友方英雄')
      const p = ground ?? getMe()
      input({ useItem: { slot: gearSlot(skill), x: p.x, y: p.y } })
    } else if (skill === wardSkill) {
      const me = getMe()
      const aim = ground ?? { x: me.x + x, y: me.y + y }
      if (me.trinket === 'ward' && heroes[me.type].skills.some(s => s.target === 'ally')) {
        pendingWard = { ...wardLocation(me, aim), id: me.nextWardId, aim, until: gameTime() + 0.4 }
      }
      input({ ward: aim })
    } else {
      const me = getMe()
      const def = definition(me, skill)
      const cast = { skill, x, y, ground }
      if (def.second) cast.second = true
      if (me.type === 5 && skill === 1 && (ground || x || y)) {
        cast.lampCast = ++lampCast
        pendingLamp = { ...destination(playerPosition(), def, x, y), r: 0.5, time: gameTime() }
      }
      let chase
      if (def.target) {
        // Pick from the same interpolated positions as the preview. A new
        // snapshot can change the range, never the identity of this pick.
        const origin = playerPosition()
        const aim = ground ?? (x || y ? { x: origin.x + x, y: origin.y + y } : null)
        // Before the first E snapshot, test the actual cursor rather than
        // snapping Q to a unit that happens to stand on top of the lamp.
        let victim
        if (def.target === 'shot' && pendingLamp && aim && gameTime() - pendingLamp.time <= 0.4 &&
            distSq(ground && cursor ? point(cursor) : aim, pendingLamp) <= def.radius ** 2) {
          cast.lampCast = lampCast
          victim = pendingLamp
          cast.ground = { x: victim.x, y: victim.y }
        } else {
          const picked = spellTarget(displayed(), origin, def, valid, aim, wards)
          victim = picked?.kind === 'ward' ? picked : picked && getUnits().find(u => u.id === picked.id)
          if (!valid(victim)) {
            if (def.target === 'ally') return toast('请瞄准自己、友军或观星灯')
            if (def.target === 'shot') return toast('请瞄准敌人或焰灯')
            return toast(def.target === 'hero' ? '请瞄准敌方英雄' : '请瞄准野怪或敌方小兵')
          }
          cast.target = victim.id
        }
        cast.chase = !!aim && !inside(victim, me, def.range)
        if (cast.chase) chase = victim
      }
      if (chase) {
        // The simulation owns the walk. Do not keep sending a previous route
        // or turn this spell into a basic attack against a nearby unit.
        right = null
        clickMark = { x: chase.x, y: chase.y, target: chase.id }
        command.stop(false, { cast })
      } else command.cast(cast)
    }
    if (motion.matches) {
      buttons.get(skill).animate(
        [{ borderColor: 'var(--aqua)', filter: 'brightness(1.6)' }, { filter: 'brightness(1)' }],
        { duration: 150, easing: 'ease-out' },
      )
    }
  }

  function finishAim(cast = false) {
    if (cast && aimState && !blocked()) {
      const target = aim()
      if (target && !target.cancel && ready(target.skill)) use(target)
    }
    if (aimState) {
      const { button } = aimState
      if (aimState.ground && !mapPress) peek(null)
      mini.style.cursor = ''
      button.classList.remove('held', 'dragging')
      button.style.removeProperty('--aim-x')
      button.style.removeProperty('--aim-y')
      cancelAim.classList.remove('held')
      cancelAim.hidden = true
    }
    aimState = null
    if (placing) {
      placing = false
      dummyButton.setAttribute('aria-pressed', 'false')
    }
    ping = false
    if (attackMove) {
      attackMove = false
      updatePointer()
    }
  }
  function placeDummy(p) {
    if (!getBody().canPlaceDummy || !p) return
    const dummy = point(p)
    if (inWall(dummy.x, dummy.y)) return toast('请在空地放置假人')
    finishAim()
    input({ dummy })
  }
  if (dummyButton) on(dummyButton, 'click', () => {
    if (blocked() || !getMe().hp) return
    const active = placing
    finishAim()
    if (!active) {
      right = null
      placing = true
      dummyButton.setAttribute('aria-pressed', 'true')
    }
  })
  function learn(skill) {
    if (canLearn(getBody(), skill)) input({ learn: skill })
    else toast(getBody().points ? '尚未达到升级条件' : '暂无可用技能点')
  }
  function modifiedSkill(e, skill) {
    if (e.ctrlKey) {
      if (!e.altKey && skill < 4) learn(skill)
      return
    }
    const me = getMe()
    if (!me?.hp) return
    const def = definition(me, skill)
    if (def.mode !== 'self' && !canTargetSpell(me, def, me)) return
    if (!ready(skill)) return
    finishAim()
    // A zero-offset ally cast targets the caster, just like a tap on touch.
    use({ skill, x: 0, y: 0 })
  }
  function ready(skill) {
    const me = getMe()
    if (me.owner != null && (skill < 0 || skill >= 4)) return false
    if (me.backlash) return false
    if (skill < wardSkill) {
      const slot = gearSlot(skill)
      const id = me.items[slot]
      if (!items[id]?.active || (!me.hp && id !== 3107 && !isElixir(id))) return false
      let reason
      if (me.gearCd[id] > 0) reason = items[id].name + '冷却中'
      else if (me.stacks[slot] === 0) reason = '充能不足'
      else if (me.airborne) reason = '击飞中'
      else if (me.stun && id !== 3139 && id !== 3140) reason = '眩晕中'
      else if ((id === 2003 || id === 2031) && me.hp >= me.maxHp) reason = '生命值已满'
      if (reason) toast(reason)
      return !reason
    }
    if (!me?.hp) return false
    const def = definition(me, skill)
    const pending = me.recastPending?.includes(skill)
    let reason
    if (skill === wardSkill) {
      if (me.wardCd > 0) reason = def.name + '冷却中'
    } else if (skill < 4 && !me.ranks[skill] && !def.swap) {
      reason = skill === 2 && me.level < 6 ? '升至 6 级解锁大招' : '请先学习技能'
    } else if (!pending && me.cd[skill] > castBuffer) reason = '技能冷却中'
    else if (me.type === 7 && skill === 2 && me.stars < starLimit) reason = `星印不足　${me.stars} / ${starLimit}`
    else if (me.mana < (pending ? def.mana : manaCost(me, skill))) reason = heroes[me.type].energy ? '能量不足' : '法力不足'
    if (me.stun && !def.dispel) reason = '眩晕中'
    if (me.airborne) reason = '击飞中'
    if (reason) toast(reason)
    return !reason
  }
  function beginSkill(skill, id, touch) {
    if (!ready(skill)) return
    if (skill < wardSkill && definition(getMe(), skill).mode === 'self') id = 'quick'
    const quick = id === 'quick'
    if (quick && !cursor && definition(getMe(), skill).mode !== 'self') return
    // Overlapping keys commit the held preview first. Click-to-cast still needs a click.
    finishAim(typeof aimState?.id === 'string' && aimState.id !== 'click')
    if (quick) return use(targetAim(skill))
    right = null
    const button = buttons.get(skill)
    aimState = { id, skill, button, x: 0, y: 0, cancel: false, sx: touch?.clientX, sy: touch?.clientY }
    if (skill < wardSkill) aimState.item = getMe().items[gearSlot(skill)]
    if (definition(getMe(), skill).global || (skill === wardSkill && getMe().trinket === 'far')) {
      mini.style.cursor = 'crosshair'
      if (touch) {
        aimState.global = true
        aimState.ground = mapPress?.ground
      }
    }
    button.classList.add('held')
    if (touch) button.classList.add('dragging')
    cancelAim.hidden = !touch
  }

  function issue(p, sweep, continuous = false) {
    const me = getMe()
    if (!me?.hp || !p) return
    const u = continuous ? null : at(p, true)
    if (u?.locked) {
      toast('敌方建筑处于保护中')
      return
    }
    const ground = point(p)
    // Repeated clicks are distinct even when the path ends immediately.
    // Holding the mouse updates the route without replaying the marker.
    command.issue(ground, u, sweep, continuous)
    // Feedback belongs to the direct click, even if the same order is already in flight.
    if (attackMove && u) attackPress = { id: u.id, until: performance.now() + 130 }
    if (!continuous) {
      clickMark = { ...ground, sweep, target: u?.id, acquired: sweep ? command.attackTarget() : null }
    }
    return !!u
  }

  function recall(id) {
    if (!getMe()?.hp) return
    resetGestures()
    recallId = id
    recallButton.classList.add('held')
    command.stop(true, { recall: true })
  }

  function resetGestures() {
    if (middle || mapPress != null) peek(null)
    if (keys.has('Space')) center(false)
    if (joy || held.size) {
      resetStick()
      held.clear()
      for (const b of Object.values(attacks)) b.classList.remove('held')
      command.stop()
    }
    keys.clear()
    middle = mapPress = right = recallId = clickMark = attackPress = pendingWard = pendingLamp = null
    recallButton.classList.remove('held')
    finishAim()
    updatePointer()
  }
  function cancel() {
    cursor = mouse = null
    resetGestures()
    command.stop()
  }
  // Discard queued orders tied to the old body, keeping any live stick or held Space.
  function switchActor() {
    right = clickMark = attackPress = pendingWard = pendingLamp = null
    finishAim()
    command.switchActor()
  }

  function pan() {
    if (blocked() || settings.locked || middle || mapPress != null || keys.has('Space')) return null
    // The HUD blocks ground targeting, but the screen edge still pans the camera.
    return panInput(keys, mouse, innerWidth, innerHeight, settings)
  }

  const actions = [
    'Escape',
    'Tab',
    'KeyP',
    'KeyC',
    'KeyY',
    'Space',
    'KeyA',
    'KeyX',
    'KeyS',
    'KeyH',
    'KeyB',
    'KeyG',
    'KeyT',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
  ]
  on(window, 'keydown', (e) => {
    const key = e.code,
      slot = gearKeys.indexOf(key),
      skill = key === 'Digit4' ? wardSkill : slot >= 0 ? -3 - slot : spells.indexOf(key)
    if (e.isComposing || e.defaultPrevented || e.metaKey) return
    if (e.target.closest?.('#modal')) return
    if (key !== 'Escape' && e.target.closest?.('input,select,textarea,[contenteditable]')) return
    if (!blocked() && !e.ctrlKey && !e.altKey && maskKey(e)) {
      e.preventDefault()
      finishAim()
      return
    }
    if (skill === -1 && !actions.includes(key)) return
    if (e.ctrlKey || e.altKey) {
      if (skill >= 0 && (e.altKey || skill < 4) && !blocked()) {
        e.preventDefault()
        if (!e.repeat) modifiedSkill(e, skill)
      }
      return
    }
    e.preventDefault()
    if (e.repeat) return
    if (blocked()) {
      if (key === 'Escape' || key === 'KeyP') {
        tab = false
        panel(null)
      }
      return
    }
    if (key === 'Escape' && (aimState || attackMove || ping || placing)) return finishAim()
    if (key === 'Tab' || key === 'KeyP' || key === 'Escape') {
      tab = key === 'Tab'
      return panel(tab ? 'scores' : key === 'KeyP' ? 'shop' : 'settings')
    }
    if (key === 'KeyC') return toggleInfo()
    if (key === 'KeyY') return lock()
    if (key === 'Space' || key.startsWith('Arrow')) {
      keys.add(key)
      if (key === 'Space') center(true)
      return
    }
    if (key === 'KeyG') {
      finishAim()
      ping = true
      return
    }
    if (slot >= 0) return beginSkill(skill, e.shiftKey || settings.castIndicator ? key : 'quick')
    if (!getMe()?.hp) return
    if (key === 'KeyT') return placeDummy(cursor)
    if (skill !== -1) {
      const quick = settings.smartCast[skill === wardSkill ? '4' : skillKeys[skill]]
      const preview = e.shiftKey || (quick && settings.castIndicator)
      return beginSkill(skill, preview ? key : quick ? 'quick' : 'click')
    }
    if (key === 'KeyB') return recall(key)
    finishAim()
    right = null
    if (key === 'KeyA' || key === 'KeyX') {
      attackMove = true
      updatePointer()
    }
    if (key === 'KeyS' || key === 'KeyH') {
      pendingLamp = null
      clickMark = null
      command.stop(key === 'KeyH', { stop: true })
    }
  })

  on(window, 'keyup', (e) => {
    const key = e.code
    if (key === 'Tab' && tab) {
      tab = false
      panel(null)
    }
    if (keys.delete(key) && key === 'Space') center(false)
    if (aimState?.id === key) finishAim(true)
    if (key === recallId) {
      recallId = null
      recallButton.classList.remove('held')
    }
  })

  function pointerPosition(e) {
    return { x: e.clientX, y: e.clientY, map: e.target === mini }
  }
  function restorePointer() {
    if (!mouse) return
    const el = document.elementFromPoint(mouse.x, mouse.y)
    mouse.map = el === mini
    cursor = el === field || mouse.map ? mouse : null
  }
  function capture(el, fn) {
    on(el, 'pointerdown', (e) => {
      if (blocked()) return
      e.preventDefault()
      if (e.button !== 0 && el !== field && el !== mini) return
      if (!document.pointerLockElement) el.setPointerCapture(e.pointerId)
      fn(e)
    })
  }
  function lookAtMap(e) {
    const ground = miniWorld(e.clientX, e.clientY)
    if (aimState?.global) aimState.ground = ground
    peek(ground)
    return ground
  }
  function down(e) {
    const p = pointerPosition(e)
    if (e.pointerType === 'mouse') mouse = cursor = p
    if (e.button === 1) {
      if (!settings.dragCamera || p.map) return
      const origin = world(innerWidth / 2, innerHeight / 2)
      middle = { id: e.pointerId, ...p, origin }
      return
    }
    if (e.button === 2) {
      if (aimState || attackMove || ping || placing) return finishAim()
      const target = issue(p, e.shiftKey)
      if (target === false && !p.map) {
        right = { id: e.pointerId, next: performance.now() + 75, sweep: e.shiftKey }
      }
      return
    }
    if (e.button !== 0) return
    if (placing) return placeDummy(p)
    if (ping || e.altKey) {
      const { x, y } = point(p)
      finishAim()
      return signal('here', clip(x), clip(y))
    }
    if (attackMove) {
      issue(p, true)
      return finishAim()
    }
    if (aimState && aimState.id === 'click') {
      cursor = p
      return finishAim(true)
    }
    if (p.map) {
      mapPress = { id: e.pointerId, ground: lookAtMap(e) }
      return
    }
    if (e.pointerType !== 'mouse' && !aimState && ['keg', 'ward'].includes(at(p, true)?.kind)) return issue(p, false)
    select(at(p)?.id ?? null)
  }
  capture(field, down)
  capture(mini, down)
  on(root, 'contextmenu', (e) => {
    e.preventDefault()
    if (e.pointerType !== 'touch' && (aimState || attackMove || ping)) finishAim()
  })
  on(field, 'wheel', (e) => {
    if (blocked() || e.ctrlKey || !settings.wheelZoom || middle) return
    e.preventDefault()
    const zoom = wheelZoom(settings.zoom, e.deltaY, e.deltaMode)
    if (zoom !== settings.zoom) {
      settings.zoom = zoom
      saveSettings()
    }
  })
  on(window, 'pointerout', (e) => {
    if (e.pointerType === 'mouse' && !e.relatedTarget) mouse = cursor = null
  })
  on(window, 'pointermove', (e) => {
    const p = pointerPosition(e)
    if (e.pointerType === 'mouse') {
      mouse = p
      cursor = p.map || e.target === field ? p : null
    }
    if (blocked()) return
    if (middle?.id === e.pointerId) {
      const a = world(middle.x, middle.y),
        b = world(p.x, p.y)
      middle.origin.x = Math.min(map.size - 3, Math.max(3, middle.origin.x + a.x - b.x))
      middle.origin.y = Math.min(map.size - 3, Math.max(3, middle.origin.y + a.y - b.y))
      middle.x = p.x
      middle.y = p.y
      peek({ ...middle.origin })
    }
    if (mapPress?.id === e.pointerId) mapPress.ground = lookAtMap(e)
    if (joy?.id === e.pointerId) stickDrag(e)
    if (aimState?.id === e.pointerId) dragAim(e)
  })

  function resetStick() {
    joy = null
    stick.style.left = stick.style.top = stick.style.bottom = knob.style.transform = ''
    stick.classList.remove('held')
  }
  function stickDrag(e) {
    command.clear()
    const dx = e.clientX - joy.sx,
      dy = e.clientY - joy.sy
    const d = Math.hypot(dx, dy)
    const scale = joy.radius / Math.max(d, joy.radius)
    const strength = Math.min(1, Math.max(0, (d - 3) / (joy.radius - 3)))
    joy.x = (strength * dx) / (d || 1)
    joy.y = (strength * dy) / (d || 1)
    knob.style.transform = `translate(${dx * scale}px,${dy * scale}px)`
  }
  function dragAim(e) {
    const rect = cancelAim.getBoundingClientRect()
    aimState.cancel =
      e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom
    cancelAim.classList.toggle('held', aimState.cancel)
    const dx = e.clientX - aimState.sx,
      dy = e.clientY - aimState.sy
    const d = Math.hypot(dx, dy)
    const scale = d < 7 ? 0 : 1 / Math.max(d, 64)
    const style = aimState.button.style
    style.setProperty('--aim-x', `${dx * scale * 64}px`)
    style.setProperty('--aim-y', `${dy * scale * 64}px`)
    // Keep the thumb stick precise for nearby casts. For a global target drag
    // onto the minimap, or hold the skill and pan there with a second finger.
    if (aimState.global && document.elementFromPoint(e.clientX, e.clientY) === mini) lookAtMap(e)
    const def = definition(getMe(), aimState.skill)
    const range = def.global ? 12 : def.range
    // The knob stays in its ring, but a targeted skill can point beyond it.
    const reach = def.target && d > 64 ? 1 / 64 : scale
    aimState.x = dx * reach * range
    aimState.y = dy * reach * range
  }
  const zone = $('#stick-area')
  capture(zone, (e) => {
    if (joy || !getMe()?.hp) return
    command.clear()
    const rect = zone.getBoundingClientRect()
    joy = {
      id: e.pointerId,
      sx: e.clientX,
      sy: e.clientY,
      x: 0,
      y: 0,
      radius: Math.max(18, stick.offsetWidth * 0.34),
    }
    stick.classList.add('held')
    stick.style.left = `${e.clientX - rect.left}px`
    stick.style.top = `${e.clientY - rect.top}px`
    stick.style.bottom = 'auto'
    command.update(joy, priority(), true)
  })
  function touchAttack() {
    const mode = priority()
    for (const name in attacks) attacks[name].classList.toggle('held', name === mode)
    command.update(joy, mode, true)
  }
  for (const name in attacks)
    capture(attacks[name], (e) => {
      if (!getMe()?.hp) return
      command.clear()
      held.set(e.pointerId, name)
      touchAttack()
    })
  for (const [skill, b] of buttons)
    capture(b, (e) => {
      if (skill < wardSkill && !items[getBody().items[gearSlot(skill)]]?.active) return panel('shop')
      if (skill >= 0 && (e.ctrlKey || e.altKey)) return modifiedSkill(e, skill)
      if (e.pointerType === 'mouse') {
        if (aimState?.skill === skill) return finishAim()
        return beginSkill(skill, 'click')
      }
      if (!aimState) beginSkill(skill, e.pointerId, e)
    })
  capture(recallButton, (e) => recall(e.pointerId))

  function release(e) {
    const id = e.pointerId
    if (right?.id === id) right = null
    if (middle?.id === id || mapPress?.id === id) {
      if (middle?.id === id) middle = null
      if (mapPress?.id === id) mapPress = null
      if (!aimState?.ground) peek(null)
    }
    if (joy?.id === id) {
      resetStick()
      touchAttack()
    }
    if (held.delete(id)) touchAttack()
    if (aimState?.id === id) {
      const cast = e.type === 'pointerup' && !blocked()
      if (cast) dragAim(e)
      finishAim(cast)
    }
    if (recallId === id) {
      recallId = null
      recallButton.classList.remove('held')
    }
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) on(root, type, release)
  function blur() {
    if (tab) panel(null)
    tab = false
    cancel()
  }
  on(window, 'blur', blur)
  on(document, 'visibilitychange', () => {
    if (document.hidden) blur()
  })

  function update() {
    const me = getMe()
    if (!me) return
    if (pendingLamp && (gameTime() - pendingLamp.time > 0.4 ||
        displayed().some(u => u.kind === 'keg' && u.owner === me.id && u.born > pendingLamp.time))) pendingLamp = null
    if (aimState?.item != null && me.items[gearSlot(aimState.skill)] !== aimState.item) finishAim()
    if (dead !== !me.hp) {
      dead = !me.hp
      if (dead) {
        resetGestures()
        command.stop()
      } else command.clear()
    }
    if (!blocked()) {
      updatePointer()
      const now = performance.now()
      if (right && cursor && now >= right.next) {
        issue(cursor, right.sweep, true)
        right.next = now + 32
      }
    }
    command.update(joy, priority())
  }
  return {
    aim,
    touchAim: () => typeof aimState?.id === 'number' ? aimState : null,
    pan,
    update,
    resetGestures,
    switchActor,
    restorePointer,
    cancel,
    clickMark: () => clickMark,
    destination: command.destination,
    attackTarget: command.attackTarget,
    landStrike: command.landStrike,
    dispose() {
      listeners.abort()
      cancel()
    },
  }
}
