// Serialized by Playwright before navigation. All input stays inside this page.
export function virtualPointer() {
  let owner = null, fullscreen = null
  const notify = name => queueMicrotask(() => document.dispatchEvent(new Event(name)))
  const surface = document.createElement('div')
  surface.style.cssText = 'position:fixed;inset:0;z-index:9999'
  const locks = Object.freeze({
    async requestPointerLock() {
      owner = this
      owner.append(surface)
      notify('pointerlockchange')
    },
    exitPointerLock() {
      owner = null
      surface.remove()
      notify('pointerlockchange')
    },
    async requestFullscreen() {
      fullscreen = this
      notify('fullscreenchange')
    },
    async exitFullscreen() {
      fullscreen = null
      notify('fullscreenchange')
    },
    keyboard: Object.freeze({ async lock() {}, unlock() {} }),
  })

  // Older bundles call the DOM APIs directly. Route those to the same virtual state.
  const fixed = value => ({ value, configurable: false, writable: false })
  Object.defineProperties(Element.prototype, {
    requestPointerLock: fixed(locks.requestPointerLock),
    requestFullscreen: fixed(locks.requestFullscreen),
  })
  Object.defineProperties(document, {
    pointerLockElement: { get: () => owner },
    fullscreenElement: { get: () => fullscreen },
    fullscreenEnabled: fixed(true),
    exitPointerLock: fixed(locks.exitPointerLock),
    exitFullscreen: fixed(locks.exitFullscreen),
  })
  Object.defineProperty(navigator, 'keyboard', fixed(locks.keyboard))
  // Test the activated match path even if loading took longer than a gesture lasts.
  Object.defineProperty(navigator, 'userActivation', fixed({ isActive: true }))

  // Browser events go to the lock owner. The game still picks the HUD below it.
  const hit = document.elementFromPoint.bind(document)
  document.elementFromPoint = (x, y) => owner
    ? document.elementsFromPoint(x, y).find(el => el !== surface) ?? null
    : hit(x, y)
  Object.defineProperty(globalThis, '__yunQueVirtualPointer', fixed(locks))
}
