// Real-time training room. Only skip the draft countdown.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createCamera } from '../client/camera.js'
import { createGameServer } from '../server/index.js'
import { advanceDraft } from './draft-test.js'

const output = 'work/practice-qa'
await mkdir(output, { recursive: true })
const server = createGameServer()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader'],
})

async function practice(touch) {
  const viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch })
  const { keyboard, mouse } = page
  const errors = [], events = [], inputs = []
  let state
  page.setDefaultTimeout(10000)
  page.on('pageerror', e => errors.push(e.message))
  const connection = page.waitForEvent('websocket')
  await page.goto('http://127.0.0.1:' + server.address().port)
  const socket = await connection
  socket.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'error') errors.push(msg.message)
    if (msg.state) {
      state = msg.state
      events.push(...state.events)
    }
  })
  socket.on('framesent', ({ payload }) => {
    const { input } = JSON.parse(payload)
    if (input) inputs.push(input)
  })
  const unit = id => state.units.find(u => u.id === id)
  const me = () => unit(0)
  async function until(check) {
    if (!check()) await socket.waitForEvent('framereceived', { predicate: check, timeout: 6000 })
  }
  const click = async selector => {
    if (touch) return page.tap(selector)
    if (!state) return page.click(selector)
    // While pointer-locked the native click target stays at the anchor.
    const b = await page.locator(selector).boundingBox()
    await mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  }
  const shot = name => page.screenshot({ path: output + '/' + name + '.jpg', quality: 92 })
  await click('[data-action=solo]')
  for (const id of [5, 6]) {
    await click('[data-room=bot-' + id + ']')
    const select = '[data-bot="' + id + '"][data-field=difficulty]'
    await page.selectOption(select, { label: '假人' })
    await page.waitForSelector(select + ':has(option[value="3"]:checked)')
  }
  await click('[data-room=confirm]')
  await click('[data-hero="6"]')
  await click('[data-room=lock]')
  await page.waitForSelector('[data-room=lock]:disabled')
  advanceDraft()
  await page.waitForSelector('#placeDummy')
  const view = createCamera(0, { zoom: 1 }, touch)
  view.resize(viewport.width, viewport.height)
  view.update(0, 0, me())
  const { x, y } = me()
  const aim = async (offset, high = 0) => {
    const p = view.project(x + offset, y, high)
    await mouse.move(p.x, p.y)
    return p
  }
  await click('#refill')
  await until(() => me().level === 9)
  await page.waitForSelector('#lv:text-is("9")')
  if (!touch) {
    await keyboard.press('KeyS')
    for (const i of [0, 3, 1, 2]) await click('[data-learn="' + i + '"]')
  }
  await until(() => me().ranks.every(rank => rank > 0))
  await click('#placeDummy')
  await page.waitForSelector('#placeDummy[aria-pressed=true]')
  const p = view.project(x + 6, y)
  if (touch) await page.touchscreen.tap(p.x, p.y)
  else await mouse.click(p.x, p.y)
  await until(() => !unit(5).hidden && Math.abs(unit(5).x - x - 6) < 0.12)
  if (touch) {
    await shot('touch')
  } else {
    await aim(10)
    await keyboard.press('KeyT')
    await until(() => !unit(6).hidden && Math.abs(unit(6).x - x - 10) < 0.12)
    await aim(6)
    await keyboard.press('KeyQ')
    await until(() => me().qTarget === 5)
    await keyboard.press('KeyQ')
    await until(() => events.some(e => e.kind === 'tideHit' && e.second && e.target === 5))
    await aim(6, 0.7)
    await keyboard.press('KeyR')
    await until(() => unit(5).airborne && unit(6).airborne)
    await shot('collision')
    await click('#refill')
    await until(() => me().cd.every(cd => !cd) && me().mana === 200)
    await aim(7)
    await keyboard.press('KeyT')
    await until(() => Math.abs(unit(5).x - x - 7) < 0.12 && !unit(5).airborne)
    const target = await aim(7, 0.7)
    const start = inputs.length
    await keyboard.press('KeyX')
    await page.waitForSelector('#field.hostile')
    await shot('attack')
    assert.ok(!inputs.slice(start).some(i => i.attack))
    await mouse.click(target.x, target.y)
    await until(() => events.some(e => e.kind === 'attack' && e.src === 0 && e.target === 5))
    await keyboard.press('KeyS')
    await aim(8.6)
    await keyboard.press('Digit4')
    await keyboard.press('KeyW')
    await until(() => me().shield && Math.abs(me().x - x - 8.6) < 0.2)
    await aim(7, 0.7)
    await keyboard.press('KeyR')
    await until(() => unit(5).airborne && unit(5).x < x + 6)
    await shot('ward-kick')
  }
  assert.deepEqual(errors, [])
  await page.close()
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await practice(false)
  await practice(true)
  console.log('Solo practice, dummy placement, Q-Q-R collision, refill, X confirmation, ward kick and touch placement OK.')
} finally {
  await browser.close()
  server.close()
}
