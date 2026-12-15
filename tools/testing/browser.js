import { verifyIsolation } from './guard.js'
import { chromium } from 'playwright-core'
import { virtualPointer } from '../virtual-pointer.js'

// Runs before every document, including navigations, new windows and child frames.
function disableLocks() {
  const disabled = { value: undefined, configurable: false, writable: false }
  Object.defineProperties(Element.prototype, {
    requestPointerLock: disabled,
    requestFullscreen: disabled,
  })
  Object.defineProperty(navigator, 'keyboard', disabled)
}

export async function launchBrowser({ virtual = false, args = [] } = {}) {
  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-unsafe-swiftshader', ...args],
  })
  async function checkBrowser() {
    const session = await browser.newBrowserCDPSession()
    const { processInfo } = await session.send('SystemInfo.getProcessInfo')
    await session.detach()
    if (!processInfo.some(p => p.type === 'browser')) throw new Error('无法核实浏览器进程')
    verifyIsolation(...processInfo.map(p => p.id))
  }
  try {
    await checkBrowser()
  } catch (error) {
    await browser.close()
    throw error
  }

  async function newPage(options) {
    const context = await browser.newContext(options)
    try {
      await context.addInitScript(virtual ? virtualPointer : disableLocks)
      // Verify the actual page and its renderer before loading any game code.
      const page = await context.newPage()
      await checkBrowser()
      const safe = await page.evaluate(simulated => {
        const lock = Element.prototype.requestPointerLock
        const mock = globalThis.__yunQueVirtualPointer
        return navigator.webdriver && (simulated
          ? !!mock && mock.requestPointerLock === lock && mock.keyboard === navigator.keyboard
          : lock === undefined && !navigator.keyboard && !Element.prototype.requestFullscreen)
      }, virtual)
      if (!safe) throw new Error('无法验证测试页面的输入隔离')
      page.once('close', () => context.close().catch(() => {}))
      return page
    } catch (error) {
      await context.close()
      throw error
    }
  }

  return { newPage, close: () => browser.close() }
}
