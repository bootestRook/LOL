// Run against a fresh build. Measure the projected screen centre via outgoing map signals.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createGameServer } from '../server/index.js'
import { startSolo } from './draft-test.js'

const output = 'work/controls-qa'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
const server = createGameServer()
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const { keyboard, mouse } = page
  const errors = [], casts = [], wards = [], events = []
  let socket, me
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('websocket', (ws) => {
    socket = ws
    ws.on('framesent', ({ payload }) => {
      const input = JSON.parse(payload).input
      if (input?.cast) casts.push(input.cast)
      if (input?.ward) wards.push(input.ward)
    })
    ws.on('framereceived', ({ payload }) => {
      const msg = JSON.parse(payload)
      if (msg.op === 'error') errors.push(msg.message)
      if (msg.op === 'state') {
        me = msg.state.units.find((u) => u.id === 0)
        events.push(...msg.state.events.filter((e) => e.src === 0 && e.kind === 'cast'))
      }
    })
  })
  const option = (name) => page.locator('#modal').getByText(name, { exact: true }).click()
  const shot = (name) => page.screenshot({ path: `${output}/${name}.jpg`, quality: 94, animations: 'disabled' })
  const pressed = async (selector, value) =>
    assert.equal(await page.locator(selector).getAttribute('aria-pressed'), String(value), selector)
  const frames = (ms = 0) => page.evaluate((duration) => new Promise((resolve) => {
    requestAnimationFrame((start) => {
      function step(t) {
        if (t - start >= duration) resolve()
        else requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    })
  }), ms)
  async function centre() {
    await frames()
    await keyboard.press('KeyG')
    const sent = socket.waitForEvent('framesent', ({ payload }) => JSON.parse(payload).kind === 'here')
    await mouse.click(640, 360)
    return JSON.parse((await sent).payload)
  }
  async function checkCentre(p) {
    const { x, y } = await centre()
    assert.ok(Math.hypot(p.x - x, p.y - y) < 0.25, `Expected ${p.x},${p.y} but got ${x},${y}`)
  }
  async function checkBottomEdge(x) {
    assert.ok(await page.evaluate((x) =>
      !!document.elementFromPoint(x, innerHeight - 1)?.closest('.hud-deck'), x))
    await keyboard.press('Space')
    await mouse.move(x, 719)
    await frames(250)
    await mouse.move(640, 360)
    const p = await centre()
    assert.ok(p.y > me.y + 0.5, 'Bottom HUD blocked edge scrolling at x=' + x)
    await keyboard.press('Space')
  }

  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await page.click('[data-action=settings]')
  await option('施法')
  await option('全部普通')
  await pressed('[data-cast-key="D"]', false)
  await option('全部智能')
  await pressed('[data-cast-key="W"]', true)
  await page.click('[data-cast-key="W"]')
  await option('完成')
  await page.reload()
  await startSolo(page)
  const locked = () => page.waitForFunction(() =>
    document.pointerLockElement === document.querySelector('#match') && document.fullscreenElement &&
    !document.querySelector('#matchPointer').hidden)
  async function unlock() {
    await keyboard.down('Escape')
    await keyboard.down('Escape') // OS key repeat must not count as a second press.
    await keyboard.up('Escape')
    assert.equal(await page.evaluate(() => !!document.pointerLockElement), true)
    await keyboard.press('Escape')
    await page.waitForFunction(() => !document.pointerLockElement && !document.fullscreenElement)
    assert.equal(await page.isVisible('#modal'), false)
  }
  await locked()
  await mouse.move(600, 300)
  await keyboard.press('KeyA')
  await page.waitForSelector('#matchPointer.hostile')
  await unlock()
  await page.waitForSelector('#field.hostile', { state: 'hidden' })
  await mouse.move(640, 360)
  await keyboard.press('F8')
  await locked()
  await mouse.move(920, 250)
  async function checkPointer(x, y) {
    const pointer = await page.locator('#matchPointer').boundingBox()
    assert.ok(Math.abs(pointer.x + 4 - x) < 2 && Math.abs(pointer.y + 3 - y) < 2,
      'Unexpected cursor position ' + JSON.stringify(pointer))
  }
  await checkPointer(920, 250)
  await mouse.move(640, 360, { steps: 7 })
  await frames(100)
  await checkPointer(640, 360)
  await checkBottomEdge(640)
  await mouse.move(1400, 800)
  await checkPointer(1279, 719)
  await mouse.move(1390, 780)
  await checkPointer(1269, 699)
  await unlock()
  console.log('Mouse lock, A cursor, double Escape, F8 and edge reversal OK.')
  await page.click('[data-learn="3"]')
  await page.waitForSelector('[data-skill="3"]:not(.untrained)')
  await pressed('#cameraLock', false)
  await checkBottomEdge(880)
  await checkCentre(me)

  await mouse.move(1279, 360)
  await frames(400)
  await mouse.move(640, 360)
  await frames(250)
  const panned = await centre()
  assert.ok(panned.x > me.x + 0.5, 'free camera did not scroll at the right edge')
  await keyboard.press('Escape')
  await page.waitForSelector('#modal .dialog')
  await shot('camera')
  await mouse.move(1279, 360)
  await keyboard.down('ArrowRight')
  await frames(300)
  await keyboard.up('ArrowRight')
  await mouse.move(640, 360)
  await keyboard.press('Escape')
  await checkCentre(panned)
  // Stop mouse scrolling independently, keep the keyboard live, and verify
  // that a disabled wheel cannot change the stored camera distance.
  await keyboard.press('Escape')
  const range = (key) => page.locator(`input[data-setting="${key}"]`)
  assert.equal(await range('pointerSpeed').inputValue(), '1')
  await range('pointerSpeed').press('Home')
  assert.equal(await range('pointerSpeed').inputValue(), '0.25')
  await range('mouseSpeed').press('Home')
  await range('keySpeed').press('End')
  await page.uncheck('#wheelZoom')
  await option('完成')
  await mouse.move(640, 360)
  await keyboard.press('F8')
  await locked()
  await mouse.move(800, 400)
  await checkPointer(680, 370)
  await unlock()
  await mouse.move(1279, 360)
  await frames(300)
  await mouse.move(640, 360)
  await mouse.wheel(0, -100)
  await checkCentre(panned)
  await keyboard.down('ArrowRight')
  await frames(160)
  await keyboard.up('ArrowRight')
  assert.ok((await centre()).x > panned.x + 1)
  await keyboard.press('Escape')
  assert.equal(await range('zoom').inputValue(), '1')
  assert.equal(await range('mouseSpeed').inputValue(), '0')
  await option('恢复本页默认')
  assert.equal(await range('mouseSpeed').inputValue(), '50')
  assert.equal(await range('pointerSpeed').inputValue(), '1')
  await option('完成')
  await mouse.move(640, 360)
  await mouse.wheel(0, -100)
  await frames(250)
  await keyboard.press('Escape')
  assert.ok(Number(await range('zoom').inputValue()) < 1)
  await option('恢复本页默认')
  await option('完成')
  await keyboard.down('Space')
  await checkCentre(me)
  await keyboard.up('Space')
  await pressed('#cameraLock', false)

  await page.click('#gameSettings')
  await option('锁定镜头')
  await option('施法')
  await pressed('[data-cast-key="W"]', false)
  await pressed('[data-cast-key="D"]', true)
  await shot('casting')
  await option('完成')
  await pressed('#cameraLock', true)
  await mouse.move(1279, 360)
  await frames(300)
  await checkCentre(me)
  await keyboard.press('KeyY')
  await pressed('#cameraLock', false)
  await page.click('#cameraLock')
  await pressed('#cameraLock', true)

  await keyboard.press('KeyY')
  const aiming = '[data-skill="3"].held'
  await mouse.move(520, 410)
  for (const cancel of ['Escape', 'right']) {
    await keyboard.press('KeyW')
    await page.waitForSelector(aiming)
    if (cancel === 'right') await mouse.click(520, 410, { button: 'right' })
    else await keyboard.press('Escape')
    await page.waitForSelector(aiming, { state: 'hidden' })
    assert.equal(await page.isVisible('#modal'), false)
  }
  assert.deepEqual(casts, [], 'normal cast fired before confirmation')
  await mouse.move(800, 240)
  await keyboard.press('KeyB')
  await keyboard.down('Tab')
  await page.waitForSelector('.yp-board')
  await keyboard.up('Tab')
  await page.waitForSelector('.yp-board', { state: 'hidden' })
  // A stationary pointer must still work after recall and the scoreboard.
  await keyboard.down('KeyD')
  await frames()
  assert.equal(casts[0]?.skill, 4, 'quick cast must fire on keydown')
  await keyboard.up('KeyD')
  await keyboard.press('KeyW')
  await page.waitForSelector(aiming)
  assert.equal(casts.length, 1)
  await mouse.click(800, 240)
  await frames(300)
  assert.equal(casts[1]?.skill, 3)
  assert.ok(casts[1].x > 0 && casts[1].y < 0, 'W did not use the confirmation point')
  assert.equal(casts.length, 2)
  assert.deepEqual(events.map((e) => e.skill), [4, 3])
  assert.ok(Math.hypot(events[1].tx - casts[0].ground.x, events[1].ty - casts[0].ground.y) < 0.01)

  await keyboard.press('Escape')
  await option('施法')
  await page.check('#castIndicator')
  await page.click('[data-cast-key="F"]')
  await option('完成')
  await mouse.move(840, 220)
  await keyboard.down('Digit4')
  await page.waitForSelector('#ward.held')
  assert.equal(wards.length, 0)
  await keyboard.up('Digit4')
  await frames()
  assert.equal(wards.length, 1)
  await keyboard.press('KeyF')
  await page.waitForSelector('[data-skill="5"].held')
  assert.equal(casts.length, 2, 'normal self cast bypassed confirmation')
  await mouse.click(800, 240)
  await frames()
  assert.equal(casts[2].skill, 5)
  assert.deepEqual(errors, [])
  console.log('Camera control, menu isolation, cast preferences, cancellation and confirmation OK.')
} finally {
  await browser.close()
  server.close()
}
