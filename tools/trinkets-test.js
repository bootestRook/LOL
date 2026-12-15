// Run after npm run build. Advance the private match one tick per trinket action.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { placeWard } from '../server/items/vision.js'
import { map } from '../shared/map.js'
import { trinkets } from '../shared/vision.js'
import { startSolo } from './draft-test.js'

const output = 'work/trinkets-qa'
await mkdir(output, { recursive: true })
const gear = [1001, 1027, 1033, 1036, 1042, 1052]
const { snapshot, tick, input } = Simulation.prototype
let match
Simulation.prototype.snapshot = function (team) {
  this.snapshot = snapshot
  for (const hero of this.heroes) this.setBot(hero.id, false)
  this.time = 5
  const me = Object.assign(this.heroes[0], { level: 8, gold: 20000, spells: [0, 1] })
  for (const item of gear) this.buy(me, item)
  me.gold = 0
  const foe = Object.assign(this.heroes[5], { x: 41.7, y: 59.65 }) // West river brush
  match = { sim: this, me, foe }
  let advance = false
  this.input = (id, data) => {
    if (id === me.id && (data.trinket || data.ward)) advance = true
    input.call(this, id, data)
  }
  this.tick = (dt) => {
    if (advance) tick.call(this, dt)
    else this.events = []
    advance = false
  }
  return snapshot.call(this, team)
}

const server = createGameServer()
const browser = await launchBrowser()
async function play(touch) {
  const viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.stack))
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.url()) })
  const connection = page.waitForEvent('websocket')
  await page.goto('http://127.0.0.1:' + server.address().port)
  const socket = await connection
  socket.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'error') errors.push(msg.message)
  })
  await startSolo(page, 6)
  const { sim, me, foe } = match
  const { keyboard, mouse } = page
  const shot = (name) => page.screenshot({ path: output + '/' + name + '.jpg', quality: 94 })
  const choice = (id) => `.yp-shop [data-trinket="${id}"]`
  const hud = (id) => `#ward[aria-label*="${trinkets[id].name}"]`
  const shop = (open) => touch ? page.tap(open ? '#shop' : '.yp-shop [data-op="close"]') : keyboard.press('KeyP')
  async function equip(id) {
    const selector = choice(id) + ':enabled'
    await page.waitForSelector(selector)
    if (touch) await page.tap(selector)
    else {
      const b = await page.locator(selector).boundingBox()
      await mouse.click(b.x + b.width / 2, b.y + b.height / 2)
    }
    await page.waitForSelector(hud(id))
    await page.waitForSelector(choice(id) + '[aria-pressed="true"]:disabled')
    assert.equal(me.trinket, id)
    assert.equal(me.gold, 0)
    assert.deepEqual(me.items, gear)
  }
  await page.waitForSelector(hud('ward'))
  await shop(true)
  await page.waitForSelector(choice('far') + ':disabled')
  assert.match(await page.textContent(choice('sweep')), /免费/)
  assert.match(await page.textContent(choice('far')), /9/)
  assert.equal(await page.locator('.yp-bag .yp-slots [data-gear]').count(), 6)
  for (const id of Object.keys(trinkets)) {
    const b = await page.locator(choice(id)).boundingBox()
    assert.ok(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= viewport.width &&
      b.y + b.height <= viewport.height, id + ' outside shop viewport')
  }
  await shot(touch ? 'touch-shop' : 'shop')
  await equip('sweep')
  if (!touch) {
    me.level = 9
    await equip('far')
  }
  await shop(false)
  await page.waitForSelector('#panels', { state: 'hidden' })

  Object.assign(me, { x: 60, y: 60 })
  await page.waitForSelector('#shop:not(.available)')
  await shop(true)
  await page.waitForSelector(choice('ward') + ':disabled')
  await shop(false)
  await page.waitForSelector('#panels', { state: 'hidden' })
  if (touch) {
    placeWard(foe, { id: foe.id, x: 64, y: 60, remaining: 90 })
    await page.tap('#ward')
    await page.waitForSelector('#ward.waiting')
    assert.equal(me.sweep, trinkets.sweep.duration)
    assert.ok(foe.ward.disabled && foe.ward.revealed)
    assert.equal(foe.ward.hp, 3)
    await shot('touch-sweep')
  } else {
    assert.ok(!sim.visible(me.team, foe))
    const b = await page.locator('#mini').boundingBox()
    const x = b.x + b.width * foe.x / map.size, y = b.y + b.height * foe.y / map.size
    await mouse.move(x, y)
    await keyboard.press('Digit4')
    await page.waitForSelector('#ward.waiting')
    assert.ok(me.far && Math.hypot(me.far.x - foe.x, me.far.y - foe.y) < 1.5)
    assert.ok(sim.visible(me.team, foe))
    await mouse.click(x, y)
    await shot('far')
  }
  assert.equal(me.ward, null)
  assert.equal(me.wardCharges, 0)
  assert.ok(me.wardCd > me.wardCooldown - 1 && me.wardCd <= me.wardCooldown)
  Object.assign(me, map.spawns[me.team])
  await page.waitForSelector('#shop.available')
  await shop(true)
  await equip('ward')
  assert.ok(me.wardCd > me.wardCooldown - 1, 'Swapping must preserve cooldown progress')
  assert.deepEqual(errors, [])
  await page.close()
}

try {
  server.listen(5248, '127.0.0.1')
  await once(server, 'listening')
  await play(false)
  await play(true)
  console.log('Free trinket swaps, full inventory, restrictions, cooldown, minimap scouting and touch sweep OK.')
} finally {
  await browser.close()
  server.close()
}
