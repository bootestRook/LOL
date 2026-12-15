// Browser regression test. Run after npm run build with npx playwright install chromium.
import { chromium } from 'playwright'
import { WebSocket } from 'ws'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { createGameServer } from '../server/index.js'
import { map } from '../shared/map.js'
import { heroes } from '../shared/data.js'
import { advanceDraft, startSolo } from './draft-test.js'

const output = 'work/qa2'
await mkdir(output, { recursive: true })
// Only accelerate in this private test process. Keep the production simulation step unchanged.
let speed = 1
const tick = Simulation.prototype.tick
Simulation.prototype.tick = function (dt) {
  for (let n = 0; n < speed && this.winner === null; n++) tick.call(this, dt)
}
const server = createGameServer()
server.listen(0, '0.0.0.0')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH,
  args: [
    '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
  ],
})
const errors = []
const guests = []
async function client(touch = false) {
  const page = await browser.newPage({
    isMobile: touch,
    hasTouch: touch,
    viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 },
  })
  page.setDefaultTimeout(30000)
  const data = { page, events: [], packets: [], signals: [], models: new Set() }
  page.on('websocket', (ws) => {
    ws.on('framesent', (m) => {
      data.packets.push(JSON.parse(m.payload))
    })
    ws.on('framereceived', (m) => {
      const msg = JSON.parse(m.payload)
      if (msg.op === 'state') {
        data.state = msg.state
        data.events.push(...msg.state.events)
      }
      if (msg.op === 'room') data.room = msg
      if (msg.op === 'signal') data.signals.push(msg)
      if (msg.op === 'error') errors.push(msg.message)
    })
  })
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(String(e))
  })
  page.on('response', (r) => {
    const hero = new URL(r.url()).pathname.match(/^\/heroes\/(\d+)\.glb$/)
    if (hero && r.ok()) data.models.add(+hero[1])
    if (r.status() >= 400) {
      console.error('HTTP', r.status(), r.url())
      errors.push(r.url())
    }
  })
  data.shot = async (label) => page.screenshot({ path: output + '/' + label + '.jpg', quality: 94 })
  data.click = async (s) => {
    const element = page.locator(s)
    if (!await page.evaluate(() => !!document.pointerLockElement)) return element.click()
    // Playwright's locator checks use frozen OS coordinates during pointer lock.
    await element.scrollIntoViewIfNeeded()
    const r = await element.boundingBox()
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2)
  }
  data.me = () => data.state.units.find((u) => u.id === data.room.id)
  data.cast = (skill) =>
    data.events.find((e) => e.kind === 'cast' && e.src === data.room.id && e.skill === skill)
  data.frame = () =>
    page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  return data
}
async function until(predicate, timeout = 11000) {
  const end = Date.now() + timeout
  while (!predicate()) {
    if (Date.now() > end) throw Error('Timeout ' + String(predicate))
    await wait(60)
  }
}
async function desktop(a) {
  const { page } = a
  const { keyboard, mouse } = page
  const lock = page.locator('#cameraLock')
  assert.equal(await lock.getAttribute('aria-pressed'), 'false')
  assert.equal(await page.locator('#stick-area').isVisible(), false)
  assert.equal(await page.locator('#attack').isVisible(), false)
  assert.equal(a.me().autoLearn, false)
  assert.equal(a.me().ranks[0], 0)
  await keyboard.press('Control+KeyQ')
  await until(() => a.me().ranks[0] === 1)
  await page.waitForSelector('[data-skill="0"]:not(.untrained)')
  await keyboard.down('Tab')
  await page.waitForSelector('.yp-board')
  assert.equal(await page.locator('.yp-board [data-seat]').count(), 10)
  await a.shot('scores')
  await keyboard.up('Tab')
  await page.waitForSelector('.yp-board', { state: 'hidden' })

  await keyboard.press('KeyP')
  await a.click('[data-item="0"]')
  await a.click('[data-op=buy]')
  await until(() => a.me().items.includes(0))
  await a.click('.yp-bag [data-gear="0"]')
  assert.match(await page.locator('[data-op=sell]').textContent(), /245/)
  await a.shot('shop')
  await a.click('[data-op=sell]')
  await until(() => !a.me().items.includes(0))
  await a.click('[data-op=auto]')
  await until(() => a.me().auto && a.me().items.includes(0))
  await keyboard.press('KeyP')
  await page.waitForSelector('.yp-shop', { state: 'hidden' })
  await a.click('[data-signal=group]')
  await until(() => a.signals.some((m) => m.kind === 'group'))
  await a.click('[data-ally="2"]')
  await page.waitForSelector('[data-ally="2"].watch')
  await a.frame()
  await a.shot('scout')
  await a.click('[data-ally="2"]')

  // Check the world coordinate under the screen centre via the actual ping command.
  async function checkCamera(x, y) {
    await a.frame()
    const start = a.packets.length
    await keyboard.press('KeyG')
    await mouse.click(640, 360)
    const ping = () => a.packets.slice(start).find((p) => p.op === 'signal' && p.kind === 'here')
    await until(ping)
    assert.ok(Math.hypot(ping().x - x, ping().y - y) < 1, 'camera centre ' + JSON.stringify(ping()))
  }
  await a.click('#mini')
  await checkCamera(map.size / 2, map.size / 2)
  await a.shot('river')

  // Pan to a visible idle camp. Right-clicking its occupant must send a unit ID
  // and an attack order even from beyond basic attack range.
  const camp = a.state.units.findLast((u) => u.kind === 'monster' && u.hp && u.target == null)
  assert.ok(camp)
  const mini = await page.locator('#mini').boundingBox()
  await mouse.click(
    Math.round(mini.x + (mini.width * camp.x) / map.size),
    Math.round(mini.y + (mini.height * camp.y) / map.size),
  )
  await a.frame()
  await mouse.move(640, 340)
  await page.waitForSelector('#field.hostile')
  await mouse.click(640, 340, { button: 'right' })
  await until(() => a.packets.some((p) => p.input?.target === camp.id && p.input.attack))
  await keyboard.press('KeyS')
  await until(() => a.packets.some((p) => p.input?.stop))
  await a.frame()
  await keyboard.down('Space')
  await checkCamera(a.me().x, a.me().y)
  await keyboard.up('Space')
  await mouse.click(640, 340)
  await page.waitForSelector('#hud-target[data-unit="0"]')
  await keyboard.press('KeyY')
  assert.equal(await lock.getAttribute('aria-pressed'), 'true')

  await mouse.move(758, 319)
  await keyboard.down('Shift')
  await keyboard.down('Digit4')
  await page.waitForSelector('#ward.held')
  await a.frame()
  await a.shot('vision')
  await keyboard.up('Digit4')
  await keyboard.up('Shift')
  await until(() => a.me().wardCd > 0 && a.state.wards.some((lamp) => lamp.id === a.room.id))
  const lamp = a.state.wards.find((l) => l.id === a.room.id)
  assert.ok(Math.hypot(lamp.x - a.me().x, lamp.y - a.me().y) <= 6.03)
  await a.frame()
  await a.shot('lantern')

  const origin = a.me()
  await mouse.click(842, 202, { button: 'right' })
  await until(() => a.me().x > origin.x + 2 && a.me().y < origin.y - 2)
  const preStop = a.packets.length
  await keyboard.press('KeyS')
  await until(() => a.packets.slice(preStop).some((p) => p.input?.stop))
  await mouse.move(842, 202)
  await keyboard.down('Shift')
  await keyboard.down('KeyQ')
  await page.waitForSelector('[data-skill="0"].held')
  await a.frame()
  await a.shot('aim')
  assert.ok(!a.cast(0))
  await keyboard.up('KeyQ')
  await keyboard.up('Shift')
  await until(() => a.cast(0))
  assert.ok(a.cast(0).tx > a.cast(0).x && a.cast(0).ty < a.cast(0).y)
  await keyboard.press('KeyD')
  await until(() => a.cast(4))
  assert.ok(Math.hypot(a.cast(4).x - a.cast(4).tx, a.cast(4).y - a.cast(4).ty) > 3)
  await keyboard.press('KeyF')
  await until(() => a.cast(5) && a.me().cd[4] > 0 && a.me().cd[5] > 0)
  await until(() => !a.me().canShop)
  await a.click('#shop')
  await a.click('.yp-bag [data-gear="0"]')
  assert.equal(await page.locator('[data-op=sell]').isDisabled(), true)
  await a.click('[data-op=close]')
  await keyboard.press('KeyB')
  await until(() => a.me().recall > 0)
  await until(() => a.me().canShop && a.me().recall === 0)
  await keyboard.press('KeyA')
  await a.click('#mini')
  await until(() => a.me().x > 25, 18000)
  await until(() => a.events.some((e) => e.kind === 'attack' && e.src === a.room.id), 30000)
  await a.shot('combat')
}

async function mobile(b) {
  await until(() => b.me().autoLearn && b.me().ranks.some(Boolean))
  const skill = b.me().ranks.findIndex(Boolean)
  const cast = '[data-skill="' + skill + '"]'
  await b.page.waitForSelector(cast + ':not(.untrained)')
  await b.page.waitForSelector('#stick-area')
  const cdp = await b.page.context().newCDPSession(b.page)
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const from = { x: 144, y: 282, id: 1 },
    to = { x: 111, y: 315, id: 1 }
  const btn = await b.page.locator(cast).boundingBox()
  const thumb = { x: Math.round(btn.x + btn.width / 2), y: Math.round(btn.y + btn.height / 2), id: 2 }
  const start = b.me()
  await touch('touchStart', from)
  await touch('touchMove', to)
  await touch('touchStart', to, thumb)
  await touch('touchMove', to, { ...thumb, x: thumb.x - 32, y: thumb.y + 32 })
  await until(() => b.me().x < start.x - 1 && b.me().y > start.y + 1)
  await b.page.waitForSelector(cast + '.dragging')
  await b.shot('multi')
  await touch('touchEnd')
  await until(() => b.cast(skill))
  await cdp.detach()
  await b.page.locator('#attack').tap()
  await until(() => b.packets.some((p) => p.input?.attack && p.input.priority === 'hero'))
}

try {
  const a = await client(),
    b = await client(true)
  await a.page.goto(url)
  await a.page.waitForTimeout(1000)
  await a.shot('home')
  assert.equal(await a.page.locator('[data-hero]').count(), 0)
  await a.click('[data-action=create]')
  await a.click('[data-room=invite]')
  const invite = await a.page.inputValue('#url')
  assert.equal(new URL(invite).searchParams.get('room'), a.room.code)
  await a.click('[data-action=close]')
  await b.page.goto(invite)
  await b.click('.dialog .gold')
  await until(() => b.room?.id === 5)
  await b.click('[data-room=seat-1]')
  await until(() => b.room.id === 1)
  assert.equal(b.room.seats[1].hero, null)
  await b.click('[data-room=seat-5]')
  await until(() => b.room.id === 5)
  // LAN never fills empty seats. Eight extra clients leave their picks to the
  // deadline and hand over to AI in battle, keeping the 5v5 control checks.
  for (let i = 0; i < 8; i++) {
    const ws = new WebSocket(url.replace('http:', 'ws:') + '/ws', { origin: url })
    guests.push(ws)
    await once(ws, 'open')
    ws.send(JSON.stringify({ op: 'join', code: a.room.code, name: '访客' + i }))
  }
  await until(() => a.room.seats.every((s) => s?.connected && s.hero === null))
  assert.equal(await a.page.locator('[data-hero]').count(), 0)
  await a.shot('room')
  await a.click('[data-room=confirm]')
  await until(() => a.room.phase === 'draft' && b.room.phase === 'draft')
  // Preview the entire roster, ending on the archer for the control checks.
  for (const i of [...heroes.keys()].filter((i) => i !== 1).concat(1)) {
    await a.click('button[data-hero="' + i + '"]')
    await a.page.waitForSelector('#splash img[src="/art/' + i + '.webp"]')
  }
  // The opposing team may pick the same hero.
  await b.click('[data-hero="1"]')
  await a.click('[data-room=lock]')
  await b.click('[data-room=lock]')
  await until(() => a.room.seats[0].locked && a.room.seats[5].locked)
  assert.equal(a.room.phase, 'draft')
  assert.equal(a.state, undefined)
  await a.shot('draft')
  await b.shot('draft-mobile')
  advanceDraft()
  await Promise.all([a.page.waitForSelector('#field'), b.page.waitForSelector('#field')])
  for (const c of [a, b]) {
    const team = c.state.units.filter((u) => u.kind === 'hero' && u.team === c.me().team)
    assert.equal(new Set(team.map((u) => u.type)).size, 5)
    assert.equal(c.me().type, 1)
  }
  for (const guest of guests) guest.send(JSON.stringify({ op: 'leave' }))
  await until(() => a.room.seats.filter(Boolean).length === 2)
  await Promise.all([a.frame(), b.frame()])
  assert.equal(await b.page.evaluate(() => !!document.pointerLockElement), false)
  for (const c of [a, b]) assert.deepEqual(c.models, new Set(heroes.keys()))
  await a.shot('spawn')
  await b.shot('red-mobile')
  assert.equal(b.me().team, 1)
  await desktop(a)
  await mobile(b)
  assert.equal(b.signals.length, 0)
  const before = b.state.time
  await b.page.reload()
  await b.page.waitForSelector('#field')
  await until(() => b.state.time > before && !b.me().bot)
  assert.equal(b.room.id, 5)
  assert.ok(b.packets.some((p) => p.op === 'resume' && p.code === a.room.code))
  console.log('Controls, two teams, shop, powers, reload OK. Fast-forwarding battle.')
  speed = 46
  await until(() => a.state.winner !== null && b.state.winner !== null, 110000)
  speed = 1
  assert.equal(a.state.winner, b.state.winner)
  assert.deepEqual(a.state.kills, b.state.kills)
  console.log('time', a.state.time, 'winner', a.state.winner, 'kills', a.state.kills)
  await a.page.waitForSelector('[data-op=again]')
  await b.page.waitForSelector('[data-op=again]')
  assert.equal(await a.page.evaluate(() => !!document.pointerLockElement), false)
  await wait(520)
  await a.shot('results')
  await b.shot('mobile-results')
  await a.click('[data-op=again]')
  await until(() => b.room.phase === 'lobby')
  await a.click('[data-room=confirm]')
  await a.click('[data-hero="1"]')
  await until(() => b.room.phase === 'draft' && b.room.seats[0].hero === 1)
  assert.equal(b.room.seats[0].locked, false)
  advanceDraft()
  await until(() => a.state.winner === null && b.state.winner === null && a.state.time < 5)
  await a.page.waitForSelector('#field')
  assert.equal(a.state.units.filter((u) => u.kind === 'hero').length, 2)
  assert.equal(a.me().type, 1)
  assert.equal(a.me().points, 1)
  assert.deepEqual(a.me().ranks, [0, 0, 0, 0])
  await a.click('[data-learn="3"]')
  await until(() => a.me().ranks[3] === 1)
  await a.page.mouse.move(834, 205)
  await a.page.keyboard.press('KeyW')
  await until(() => a.cast(3) && a.me().cd[3] > 0)
  await a.click('#gameSettings')
  await a.click('[data-action=exit]')
  await a.click('.dialog .gold')
  await startSolo(a.page)
  await wait(800)
  assert.deepEqual(errors, [])
  console.log('1v1 rematch and solo lobby OK. No page or HTTP errors.')
} finally {
  for (const guest of guests) guest.terminate()
  await browser.close()
  server.close()
}
