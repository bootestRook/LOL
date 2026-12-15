// Run after npm run build. Only the simulation in this process gets a fixed opening position.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createCamera } from '../client/camera.js'
import { createGameServer } from '../server/index.js'
import { startSolo } from './draft-test.js'
import { Simulation } from '../server/simulation.js'

const snapshot = Simulation.prototype.snapshot
let me, near, far
Simulation.prototype.snapshot = function (team) {
  if (!me) {
    for (const hero of this.heroes) this.setBot(hero.id, false)
    me = Object.assign(this.heroes[0], { x: 60, y: 60 })
    far = Object.assign(this.heroes[5], { x: 66, y: 60 })
    near = this.add({
      kind: 'minion', type: 'super', team: 1, lane: 1,
      x: 57, y: 60, hp: 1600, r: 0.65, range: 1.5, stun: 60,
    })
  }
  return snapshot.call(this, team)
}

const browser = await launchBrowser({ virtual: true })
const server = createGameServer()
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const viewport = { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const connection = page.waitForEvent('websocket')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const socket = await connection
  await startSolo(page)
  const { keyboard, mouse } = page
  const stopped = socket.waitForEvent('framesent', ({ payload }) => JSON.parse(payload).input?.stop)
  await keyboard.press('KeyS')
  await stopped
  const orders = []
  socket.on('framesent', ({ payload }) => {
    const { input } = JSON.parse(payload)
    if (input?.attack || input?.x || input?.y) orders.push(input)
  })
  // Read the brief confirmation in the same event, even on a slow renderer.
  await page.evaluate(() => {
    const field = document.querySelector('#field')
    const pointer = document.querySelector('#matchPointer')
    window.readCursor = () => {
      const { backgroundImage, left, top } = getComputedStyle(pointer)
      return { image: backgroundImage, left, top, native: getComputedStyle(field).cursor }
    }
    field.addEventListener('pointerdown', () => { window.atPress = window.readCursor() })
  })
  async function checkCursor(name, atPress = false) {
    const { image, left, top, native } = await page.evaluate(down => down ? window.atPress : window.readCursor(), atPress)
    const aiming = name === 'attack-aim' || name === 'engage'
    assert.ok(image.endsWith(`/art/${name}.svg")`), `Expected ${name}, got ${image}`)
    assert.deepEqual([left, top], aiming ? ['-16px', '-16px'] : ['-4px', '-3px'])
    assert.ok(native.startsWith(image + (aiming ? ' 16 16,' : ' 4 3,')), native)
  }
  const view = createCamera(0, { zoom: 1 }, false)
  view.resize(viewport.width, viewport.height)
  view.update(0, 0, me)
  const point = (u) => view.project(u.x, u.y, 0.8)
  const p = point(near)
  await mouse.move(p.x, p.y)
  await page.waitForSelector('#matchPointer.hostile:not(.attack-aim)')
  await checkCursor('hostile')
  await mouse.click(p.x, p.y)
  await checkCursor('hostile', true)
  const title = page.locator(`#hud-target[data-unit="${near.id}"] .hud-target-title`)
  assert.match(await title.textContent(), /超级兵/)
  await keyboard.press('KeyA')
  await checkCursor('engage')
  await mouse.click(p.x, p.y, { button: 'right' })
  await checkCursor('hostile', true)
  assert.deepEqual(orders, [], 'inspection or cancellation issued an order')

  async function attack(button, { x, y }, expected, ground = false) {
    await mouse.move(x, y)
    if (button === 'left') {
      await keyboard.press('KeyA')
      await checkCursor(ground ? 'attack-aim' : 'engage')
    }
    const sent = socket.waitForEvent('framesent', {
      predicate: ({ payload }) => JSON.parse(payload).input?.attack,
      timeout: 4000,
    })
    const damage = socket.waitForEvent('framereceived', {
      predicate: ({ payload }) => JSON.parse(payload).state?.events.some(
        (e) => e.kind === 'damage' && e.src === me.id && e.target === expected.id && e.value > 0,
      ),
      timeout: 4000,
    })
    await mouse.down({ button })
    if (button === 'left') await checkCursor(ground ? 'order' : 'attack-press', true)
    await mouse.up({ button })
    assert.equal(JSON.parse((await sent).payload).input.target, expected.id)
    await damage
  }
  await attack('right', point(near), near)
  // The super minion is nearer to the hero, but the other enemy is nearer to the click.
  await attack('left', view.project(69, 60), far, true)
  await attack('left', point(near), near)
  await page.waitForSelector('#matchPointer.hostile:not(.attack-aim,.attack-press)')
  await checkCursor('hostile')
  assert.deepEqual(errors, [])
  console.log('Hover, A aim, cancel, press, recovery, right-click, A + ground, A + unit and super minion selection OK.')
} finally {
  await browser.close()
  server.close()
}
