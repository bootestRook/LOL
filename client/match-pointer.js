import { inputLocks, toast } from './ui.js'
import { asset } from './assets.js'

// Pointer Lock freezes clientX/Y. Start at the last real pointer position, including
// the click that launched the game, then integrate only the relative movement.
let x = innerWidth / 2, y = innerHeight / 2
function remember(e) {
  if (e.pointerType !== 'mouse' || document.pointerLockElement) return
  x = e.clientX
  y = e.clientY
}
window.addEventListener('pointermove', remember, true)
window.addEventListener('pointerdown', remember, true)

export function createMatchPointer(root, field, settings, reset) {
  const listeners = new AbortController()
  const on = (node, type, fn, capture = false) =>
    node.addEventListener(type, fn, { signal: listeners.signal, capture })
  const locks = inputLocks(root)
  const locked = () => document.pointerLockElement === root
  const cursor = document.createElement('div')
  cursor.id = 'matchPointer'
  cursor.hidden = true
  cursor.setAttribute('aria-hidden', 'true')
  document.body.append(cursor)
  // Load even the brief press graphic before the first attack command.
  if (matchMedia('(pointer: fine)').matches) {
    for (const name of ['order', 'hostile', 'attack-aim', 'engage', 'attack-press'])
      new Image().src = asset(`/art/${name}.svg`)
  }
  let enteredFullscreen = false, pending = false, waiting = true
  let hover, pressed, slider, anchor
  let width = innerWidth, height = innerHeight, movedEarly = false, pendingMove

  function draw() {
    if (cursor.hidden) return
    const style = hover?.style.cursor === 'crosshair' ? 'aim' : hover === field ? field.className : ''
    if (cursor.className !== style) cursor.className = style
  }

  function translate(dx, dy) {
    const speed = settings.pointerSpeed
    x = Math.max(0, Math.min(width - 1, x + dx * speed))
    y = Math.max(0, Math.min(height - 1, y + dy * speed))
  }
  function paint() {
    cursor.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
  }
  function moveBy(e) {
    // Clamp each sample separately: a reversal at the edge must respond even
    // if the browser coalesced the outward and return movements into one event.
    const samples = e.getCoalescedEvents?.()
    if (samples?.length > 1) {
      for (const sample of samples) translate(sample.movementX, sample.movementY)
    } else translate(e.movementX, e.movementY)
  }
  function hitTest() {
    const next = document.elementFromPoint(x, y)
    if (hover !== next) {
      hover?.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse', relatedTarget: next }))
      next?.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse', relatedTarget: hover }))
      hover = next
    }
    draw()
  }

  // The high-rate path only moves the composited cursor. Route hover and drag
  // once per pointermove, or immediately if a cast key arrives before it.
  on(root, 'pointerrawupdate', (e) => {
    if (!locked() || e.pointerType !== 'mouse' || !e.isTrusted) return
    if (!e.movementX && !e.movementY) return
    movedEarly = true
    pendingMove = e.pointerId
    moveBy(e)
    paint()
  })
  function syncPosition() {
    hitTest()
    hover?.dispatchEvent(new PointerEvent('pointermove', {
      clientX: x, clientY: y, pointerType: 'mouse', pointerId: pendingMove, bubbles: true,
    }))
    pendingMove = null
  }
  function flush() {
    if (pendingMove != null && locked()) syncPosition()
  }
  for (const type of ['keydown', 'keyup']) on(window, type, flush, true)

  // The browser sends all mouse input to the lock owner. Route it through the
  // existing controls so minimap drags, cast previews and HUD hit tests agree.
  function route(e) {
    // In locked Chromium a mouse click has an empty pointerType.
    if (!e.isTrusted || !locked() || (e.pointerType !== 'mouse' && e.type !== 'click')) return
    e.stopImmediatePropagation()
    const move = e.type === 'pointermove'
    if (move && !movedEarly) moveBy(e)
    hitTest()
    if (move) {
      if (!movedEarly) paint()
      movedEarly = false
      pendingMove = null
    }
    const target = hover || root
    const control = !move && (target.closest('button,label') || target)
    if (e.type === 'pointerdown' && e.button === 0) {
      pressed = control
      slider = target.matches('input[type=range]') ? target : null
    }
    if (slider && (move || e.type === 'pointerdown')) {
      const rect = slider.getBoundingClientRect()
      slider.value = Number(slider.min) + (slider.max - slider.min) * (x - rect.left) / rect.width
      slider.dispatchEvent(new Event('input', { bubbles: true }))
    }
    if (e.type === 'pointerup' || e.type === 'pointercancel') slider = null
    if (e.type === 'click') {
      if (control === pressed && !control.disabled && control instanceof HTMLElement) control.click()
      pressed = null
      return
    }
    const forwarded = new PointerEvent(e.type, {
      clientX: x, clientY: y, pointerType: 'mouse', pointerId: e.pointerId,
      bubbles: true, cancelable: true, button: e.button, buttons: e.buttons,
      shiftKey: e.shiftKey, ctrlKey: e.ctrlKey, altKey: e.altKey, metaKey: e.metaKey,
    })
    if (!target.dispatchEvent(forwarded)) e.preventDefault()
  }
  for (const type of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'click']) on(root, type, route)
  on(root, 'wheel', (e) => {
    if (!e.isTrusted || !locked() || e.ctrlKey) return
    e.preventDefault()
    hitTest()
    if (hover === field) field.dispatchEvent(new WheelEvent('wheel', e))
    else for (let el = hover; el && el !== document.body; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue
      el.scrollTop += e.deltaY
      break
    }
  })

  function release(exitFullscreen = enteredFullscreen) {
    if (locked()) locks?.exitPointerLock()
    if (anchor) {
      x = anchor.x
      y = anchor.y
      anchor = null
    }
    if (hover) hover.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' }))
    hover = pressed = slider = null
    movedEarly = false
    pendingMove = null
    if (!cursor.hidden && !listeners.signal.aborted) reset()
    cursor.hidden = true
    locks?.keyboard?.unlock?.()
    if (exitFullscreen && document.fullscreenElement) locks?.exitFullscreen().catch(() => {})
    enteredFullscreen = false
  }
  on(document, 'pointerlockchange', () => {
    if (!locked()) return release()
    anchor = { x, y }
    cursor.hidden = false
    translate(0, 0)
    syncPosition()
    paint()
  })
  on(document, 'fullscreenchange', () => {
    if (!document.fullscreenElement && locked()) release()
  })
  on(window, 'resize', () => {
    width = innerWidth
    height = innerHeight
    if (locked()) {
      translate(0, 0)
      syncPosition()
      paint()
    }
  })

  async function acquire(manual = false) {
    if (locked() || pending || listeners.signal.aborted || !locks?.requestPointerLock) return
    waiting = false
    pending = true
    try {
      // Fullscreen consumes the activation required by both requests. Ask for
      // the pointer first. Only fullscreen allows the game to receive Escape.
      const pointer = locks.requestPointerLock()
      enteredFullscreen = !!(locks.keyboard?.lock && document.fullscreenEnabled && !document.fullscreenElement)
      const screen = enteredFullscreen && locks.requestFullscreen()
      await Promise.allSettled([pointer, screen])
      if (listeners.signal.aborted || !locked()) return release()
      if (manual) toast('鼠标已锁定', 850)
      // Keep Ctrl + skill upgrades in the game while the match owns fullscreen.
      if (document.fullscreenElement) await locks.keyboard?.lock?.(['Escape', 'KeyQ', 'KeyW', 'KeyE', 'KeyR'])
    } catch {
      // When the browser retains Escape, its normal unlock gesture still works.
      if (!locked()) release()
    } finally {
      pending = false
    }
  }
  if (matchMedia('(pointer: fine)').matches && locks?.requestPointerLock) {
    // A lobby guest or a slow load may no longer have a fresh user gesture.
    queueMicrotask(() => {
      if (navigator.userActivation.isActive) acquire()
    })
    on(root, 'pointerdown', (e) => {
      if (waiting && e.isTrusted && e.pointerType === 'mouse') acquire()
    })
  }
  on(window, 'keydown', (e) => {
    if (e.code !== 'F8' || !locks) return
    e.preventDefault()
    if (e.repeat) return
    // F8 also exits fullscreen entered from the lobby before the match.
    if (locked() || document.fullscreenElement) {
      waiting = false
      release(true)
    } else acquire(true)
  })
  return {
    draw,
    flush,
    dispose() {
      listeners.abort()
      release()
      cursor.remove()
    },
  }
}
