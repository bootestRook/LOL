// Run after npm run build. Only these two private rooms use a paused simulation clock.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createCamera } from '../client/camera.js'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { manaCost } from '../shared/data.js'
import { map } from '../shared/map.js'
import { startSolo } from './draft-test.js'

const output = 'work/lantern-qa'
await mkdir(output, { recursive: true })
const { tick, snapshot, input } = Simulation.prototype
let match
Simulation.prototype.snapshot = function (team) {
  this.snapshot = snapshot
  for (const h of this.heroes) this.setBot(h.id, false)
  this.time = 5
  const me = Object.assign(this.heroes[0], { silver: 500, gold: 3350 })
  while (me.level < 13) this.gainXp(me, me.nextXp)
  assert.equal(me.type, 5)
  this.buy(me, 1001)
  assert.equal(me.gold, 3050)
  Object.assign(me, { x: 60, y: 60 })
  for (const learn of [1, 0, 3, 0, 0, 2, 0, 1, 0, 1, 2, 1, 1]) this.input(me.id, { learn })
  const foe = Object.assign(this.heroes[5], { x: 68, y: 60 })
  Object.assign(this.heroes[6], { x: 66.8, y: 58.3, hp: 20, _combat: this.time })
  const commands = []
  const room = match = { sim: this, me, foe, commands, steps: 0 }
  this.input = (id, msg) => {
    if (id === me.id) commands.push(msg)
    input.call(this, id, msg)
  }
  this.tick = (dt) => {
    if (room.steps) {
      room.steps--
      tick.call(this, dt)
    } else this.events = []
  }
  return snapshot.call(this, team)
}

const server = createGameServer()
const browser = await launchBrowser()
async function play(touch) {
  const viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch })
  const { keyboard, mouse } = page
  const errors = [], events = []
  page.on('pageerror', (error) => errors.push(error.stack))
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(response.url())
  })
  const connection = page.waitForEvent('websocket')
  await page.goto('http://127.0.0.1:' + server.address().port)
  const socket = await connection
  socket.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'error') errors.push(msg.message)
    if (msg.state) events.push(...msg.state.events.filter((e) => e.src === 0))
  })
  await startSolo(page, 5)
  const { sim, me, foe, commands } = match
  const view = createCamera(me.team, { zoom: 1 }, touch)
  view.resize(viewport.width, viewport.height)
  view.update(0, 0, me)
  const lamps = () => sim.units.filter((u) => u.kind === 'keg')
  const screenshot = (name) => page.screenshot({ path: output + '/' + name + '.jpg', quality: 94 })
  const frame = () => page.evaluate(() => new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))))
  async function until(test) {
    await socket.waitForEvent('framereceived', {
      predicate: ({ payload }) => {
        const { state } = JSON.parse(payload)
        return state && test(state)
      },
      timeout: 10000,
    })
  }
  async function issue(action, test) {
    const start = commands.length
    await action()
    await until(() => commands.slice(start).some(test))
  }
  async function advance(count) {
    const target = sim.time + count * 0.05
    match.steps = count
    await until((s) => s.time >= target - 1e-7)
    await frame()
  }
  const center = async (selector) => {
    const b = await page.locator(selector).boundingBox()
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  }
  const mini = await page.locator('#mini').boundingBox()
  const onMap = (x, y) => ({
    x: mini.x + mini.width * x / map.size,
    y: mini.y + mini.height * y / map.size,
  })
  const cast = (i) => (cmd) => cmd.cast?.skill === i
  await page.waitForSelector('#charges:text-is("5")')
  assert.equal(me.ranks[0], 5)
  assert.equal(await page.textContent('[data-skill="0"] small'), String(manaCost(me, 0)))
  if (touch) {
    const cdp = await page.context().newCDPSession(page)
    const finger = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    async function drag(i, end) {
      const start = await center('[data-skill="' + i + '"]')
      await finger('touchStart', start)
      await finger('touchMove', end)
      await frame()
      if (i === 2) await screenshot('touch-aim')
      await issue(() => finger('touchEnd'), cast(i))
    }
    const pos = await center('[data-skill="1"]')
    await drag(1, { x: pos.x + 16, y: pos.y })
    await advance(7)
    const [lamp] = lamps()
    assert.ok(lamp && Math.abs(lamp.x - me.x - 2) < 0.2)
    const p = view.project(lamp.x, lamp.y, 0.7)
    await issue(() => page.touchscreen.tap(p.x, p.y), (cmd) => cmd.target === lamp.id)
    await advance(7)
    assert.ok(events.some((e) => e.kind === 'attack' && e.target === lamp.id))
    await screenshot('touch')
    await drag(2, onMap(90, 30))
    await advance(7)
    const rain = events.find((e) => e.kind === 'rain')
    assert.ok(rain && Math.hypot(rain.x - 90, rain.y - 30) < 1.5)
    await cdp.detach()
    Object.assign(me, map.spawns[me.team])
    await page.waitForSelector('#shop.available')
    await page.tap('#stardust')
    await page.waitForSelector('[data-upgrade="1"]:enabled')
    await screenshot('touch-shop')
    await issue(() => page.tap('[data-upgrade="1"]'), (cmd) => cmd.upgrade === 1)
    await advance(1)
    assert.deepEqual(me.upgrades, [false, true, false])
    assert.equal(me.silver, 0)
  } else {
    async function place(dx) {
      const p = view.project(me.x + dx, me.y)
      await mouse.move(p.x, p.y)
      await issue(() => keyboard.press('KeyE'), cast(1))
      await advance(11)
    }
    await place(2)
    await place(6.5)
    const [first, next] = lamps()
    assert.equal(first.hp, 1)
    assert.equal(next.hp, 2)
    assert.equal(await page.textContent('#charges'), '3')
    const p = view.project(first.x, first.y, 0.7)
    await mouse.move(p.x, p.y)
    await keyboard.down('Shift')
    await keyboard.down('KeyQ')
    await frame()
    await screenshot('linked')
    await issue(() => keyboard.up('KeyQ'), cast(0))
    await keyboard.up('Shift')
    await advance(16)
    assert.ok(events.some((e) => e.kind === 'shot' && e.target === first.id))
    assert.equal(events.filter((e) => e.kind === 'burst').length, 2)
    assert.equal(lamps().length, 0)
    assert.ok(foe.hp < foe.maxHp && foe._slow > 0)
    assert.equal(me.silver, 508)
    await screenshot('burst')

    await place(2)
    const [third] = lamps()
    await issue(() => mouse.click(p.x, p.y, { button: 'right' }), (cmd) => cmd.target === third.id)
    await advance(6)
    assert.ok(events.some((e) => e.kind === 'attack' && e.target === third.id))
    assert.equal(third.hp, 1)
    await issue(() => keyboard.press('KeyS'), (cmd) => cmd.stop)
    me.hp = 300
    me._combat = sim.time
    sim.stun(me, 3)
    sim.slow(me, 0.5, 3)
    await page.waitForSelector('[data-skill="3"].dispel')
    await issue(() => keyboard.press('KeyW'), cast(3))
    await advance(7)
    assert.equal(me.stun, 0)
    assert.equal(me._slow, 0)
    assert.ok(me.hp > 400)

    Object.assign(me, map.spawns[me.team])
    await page.waitForSelector('#shop.available')
    await keyboard.press('KeyP')
    async function click(selector) {
      await page.waitForSelector(selector)
      const pos = await center(selector)
      await mouse.click(pos.x, pos.y)
    }
    await click('[data-op="upgrades"]')
    await page.waitForSelector('[data-upgrade="0"]:enabled')
    await screenshot('shop')
    await issue(() => click('[data-upgrade="0"]'), (cmd) => cmd.upgrade === 0)
    await advance(1)
    assert.deepEqual(me.upgrades, [true, false, false])
    assert.equal(me.silver, 8)
    await click('.ys-cards [data-item="3508"]')
    await page.waitForSelector('[data-op="buy"]:enabled')
    assert.match(await page.locator('[data-op="buy"]').textContent(), /3050/)
    await screenshot('item')
    await issue(() => click('[data-op="buy"]'), (cmd) => cmd.buy === 3508)
    await advance(1)
    assert.deepEqual(me.items, [1001, 3508])
    assert.equal(me.crit, 0.25)
    assert.equal(me.gearStats.atk, 50)
    assert.equal(me.gearStats.abilityHaste, 20)
    await keyboard.press('KeyP')
    await page.waitForSelector('#panels', { state: 'hidden' })
    const spot = onMap(foe.x, foe.y)
    await mouse.move(spot.x, spot.y)
    await issue(() => keyboard.press('KeyR'), cast(2))
    await advance(22)
    const sun = events.find((e) => e.kind === 'sun')
    assert.ok(sun && Math.hypot(sun.x - foe.x, sun.y - foe.y) < 1.5)
    assert.ok(sim.visible(me.team, foe))
    await screenshot('rain')
  }
  assert.deepEqual(errors, [])
  await page.close()
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await play(false)
  await play(true)
  console.log('Lantern chains, targeting, cleanse, upgrades, desktop and touch minimap casts OK.')
} finally {
  await browser.close()
  server.close()
}
