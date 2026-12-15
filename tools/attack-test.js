// Run after npm run build. Only the simulation in this process gets a fixed opening position.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright'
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

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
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
  await page.keyboard.press('KeyS')
  const view = createCamera(0, { zoom: 1 }, false)
  view.resize(viewport.width, viewport.height)
  view.update(0, 0, me)
  const point = (u) => view.project(u.x, u.y, 0.8)
  const p = point(near)
  await page.mouse.move(p.x, p.y)
  await page.waitForSelector('#field.hostile')
  await page.mouse.click(p.x, p.y)
  const title = page.locator(`#hud-target[data-unit="${near.id}"] .hud-target-title`)
  assert.match(await title.textContent(), /超级兵/)

  async function attack(button, { x, y }, expected) {
    if (button === 'left') await page.keyboard.press('KeyA')
    const sent = socket.waitForEvent('framesent', {
      predicate: ({ payload }) => JSON.parse(payload).input?.attack,
      timeout: 4000,
    })
    await page.mouse.click(x, y, { button })
    assert.equal(JSON.parse((await sent).payload).input.target, expected.id)
    await socket.waitForEvent('framereceived', {
      predicate: ({ payload }) => JSON.parse(payload).state?.events.some(
        (e) => e.kind === 'damage' && e.src === me.id && e.target === expected.id && e.value > 0,
      ),
      timeout: 4000,
    })
  }
  await attack('right', point(near), near)
  // The super minion is nearer to the hero, but the other enemy is nearer to the click.
  await attack('left', view.project(69, 60), far)
  await attack('left', point(near), near)
  assert.deepEqual(errors, [])
  console.log('Right-click, A + ground, A + unit and super minion selection OK.')
} finally {
  await browser.close()
  server.close()
}
