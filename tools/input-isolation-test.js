import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'

// No native request is ever made. Verify the installed descriptors before doing
// anything else, also in a subframe and after crossing a document boundary.
for (const virtual of [false, true]) {
  const browser = await launchBrowser({ virtual })
  try {
    const page = await browser.newPage()
    await page.goto('data:text/html,<main>input</main><iframe srcdoc="child"></iframe>')
    assert.equal(page.frames().length, 2)
    for (const frame of page.frames()) {
      const safe = await frame.evaluate(simulated => {
        const { value, configurable, writable } =
          Object.getOwnPropertyDescriptor(Element.prototype, 'requestPointerLock')
        const mock = globalThis.__yunQueVirtualPointer
        if (writable || configurable) return false
        if (!simulated) return value === undefined && !navigator.keyboard && !Element.prototype.requestFullscreen
        if (!mock || value !== mock.requestPointerLock || navigator.keyboard !== mock.keyboard) return false
        const el = document.body
        mock.requestPointerLock.call(el)
        if (document.pointerLockElement !== el) return false
        mock.exitPointerLock()
        return !document.pointerLockElement
      }, virtual)
      assert.equal(safe, true)
    }
    await page.reload()
    assert.equal(await page.evaluate(() => typeof Element.prototype.requestPointerLock),
      virtual ? 'function' : 'undefined')
    console.log(virtual ? '虚拟指针锁验证通过' : '原生指针锁禁用验证通过')
  } finally {
    await browser.close()
  }
}
