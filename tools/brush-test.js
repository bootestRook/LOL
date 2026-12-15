// Run after npm run build. The fixed river encounter exists only in this process.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { chromium } from 'playwright'
import { createCamera } from '../client/camera.js'
import { brushAt, map } from '../shared/map.js'
import { createGameServer } from '../server/index.js'
import { startSolo } from './draft-test.js'
import { Simulation } from '../server/simulation.js'
import { troops } from '../server/minions.js'

const { x, y } = map.brush[12]
const grass = { x, y }
const openGround = { x, y: y + 5 }
const snapshot = Simulation.prototype.snapshot
let sim, me, enemy, minion
Simulation.prototype.snapshot = function (team) {
  if (!sim) {
    sim = this
    for (const hero of sim.heroes) sim.setBot(hero.id, false)
    me = Object.assign(sim.heroes[0], openGround)
    enemy = Object.assign(sim.heroes[5], { x: x + 4, y: openGround.y })
    // Both the open ground and the warded spot are within caster range.
    const post = { x: x + 2, y: y + 2 }
    assert.equal(brushAt(post.x, post.y), -1)
    minion = sim.add({
      kind: 'minion', type: 'ranged', team: 1, lane: 1,
      ...post, hp: 500, r: 0.4, range: troops.ranged.range, atk: 12, interval: 1.6,
      speed: 1, _path: [post], _step: 0,
    })
  }
  return snapshot.call(this, team)
}

const output = 'work/brush-qa'
await mkdir(output, { recursive: true })
const server = createGameServer()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const viewport = { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  const shot = (name) => page.screenshot({ path: output + '/' + name + '.jpg', quality: 96 })
  async function until(condition) {
    const start = performance.now()
    while (!condition()) {
      if (performance.now() - start > 5000) throw Error(String(condition) + ' ' + errors.join())
      await wait(20)
    }
  }
  await page.goto('http://127.0.0.1:' + server.address().port)
  await startSolo(page)
  await page.keyboard.press('KeyS')
  const view = createCamera(0, { zoom: 1 }, false)
  view.resize(viewport.width, viewport.height)
  view.update(0, 0, me)
  const click = (p, button = 'left') => page.mouse.click(p.x, p.y, { button })
  const away = () => sim.snapshot(1).units[me.id]

  await until(() => minion.target === me.id && !away().hidden)
  await wait(2200)
  const p = view.project(enemy.x, enemy.y, 0.9)
  await page.keyboard.press('KeyA')
  await click(p)
  await shot('attack')
  await until(() => enemy.hp < enemy.maxHp)
  await wait(520)
  assert.equal(me._input.target, enemy.id)
  await shot('after-pulse')

  await click(view.project(grass.x, grass.y), 'right')
  await until(() => me.y < grass.y + 0.3 && away().hidden && minion.target === null)
  await wait(450)
  assert.equal(me._input.attack, false)
  assert.equal(away().x, -1)
  await shot('in-brush')
  sim.input(enemy.id, { ward: grass })
  await until(() => !away().hidden && minion.target === me.id)
  await wait(170)
  await shot('ward')
  enemy.ward.remaining = 0.1
  await until(() => away().hidden && minion.target === null)

  await click(view.project(openGround.x, openGround.y), 'right')
  await until(() => me.y > openGround.y - 0.3 && !away().hidden)
  await page.keyboard.press('KeyS')
  await click(p)
  await page.waitForSelector('#hud-target[data-unit="5"]')
  Object.assign(enemy, grass)
  await page.waitForSelector('#hud-target[data-unit="5"]', { state: 'hidden' })
  assert.equal(sim.snapshot(0).units[5].hidden, true)
  await shot('lost-sight')
  assert.deepEqual(errors, [])
  console.log('A-click, entering brush, losing minions, ward vision, expiry and target removal OK.')
} finally {
  await browser.close()
  server.close()
}
