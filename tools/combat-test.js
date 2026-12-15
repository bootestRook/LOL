// Run after npm run build. Only this process advances its match one 50 ms step at a time.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { createCamera } from '../client/camera.js'
import { createGameServer } from '../server/index.js'
import { startSolo } from './draft-test.js'
import { Simulation } from '../server/simulation.js'

const { snapshot, tick, input } = Simulation.prototype
const commands = []
let sim, me, foe, advance = false
Simulation.prototype.snapshot = function (team) {
  if (!sim) {
    sim = this
    for (const hero of sim.heroes) sim.setBot(hero.id, false)
    me = Object.assign(sim.heroes[0], { x: 60, y: 60, level: 2, points: 0, ranks: [1, 0, 0, 1] })
    foe = Object.assign(sim.heroes[5], { x: 66, y: 60 })
    sim.input = (id, data) => {
      if (id === me.id) commands.push(data)
      input.call(sim, id, data)
    }
    sim.tick = (dt) => {
      if (advance) tick.call(sim, dt)
      else sim.events = []
      advance = false
    }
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
  const { keyboard, mouse } = page
  const errors = [], events = []
  page.on('pageerror', (e) => errors.push(e.message))
  const connection = page.waitForEvent('websocket')
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  const socket = await connection
  await startSolo(page)

  async function receive(ready) {
    const { payload } = await socket.waitForEvent('framereceived', {
      predicate: ({ payload }) => {
        const { state } = JSON.parse(payload)
        return state && ready(state)
      },
      timeout: 5000,
    })
    return JSON.parse(payload).state
  }
  // Wait for server receipt before allowing the next tick, even on a slow GPU.
  async function issue(action, match) {
    const start = commands.length
    await action()
    await receive(() => commands.slice(start).some(match))
  }
  async function step() {
    const before = sim.time
    advance = true
    const state = await receive((s) => s.time > before)
    for (const e of state.events) if (e.src === me.id) events.push({ ...e, time: state.time })
    return state.units[me.id]
  }
  const stop = () => issue(() => keyboard.press('KeyS'), (cmd) => cmd.stop)
  await stop()
  const view = createCamera(0, { zoom: 1 }, false)
  view.resize(viewport.width, viewport.height)
  view.update(0, 0, me)
  const p = view.project(foe.x, foe.y, 0.8)
  await mouse.move(p.x, p.y)
  await page.waitForSelector('#field.hostile')
  async function attack() {
    await issue(() => mouse.click(p.x, p.y, { button: 'right' }), (cmd) => cmd.target === foe.id)
    assert.ok((await step()).windup > 0)
    assert.equal(foe.hp, foe.maxHp)
  }

  await attack()
  await stop()
  for (let i = 0; i < 12; i++) assert.ok(!(await step()).windup)
  assert.ok(!events.some((e) => e.kind === 'attack' || e.kind === 'damage'))

  await attack()
  for (let i = 0; i < 10 && !events.some((e) => e.kind === 'attack'); i++) await step()
  const shot = events.find((e) => e.kind === 'attack')
  assert.ok(shot?.flight > 0 && shot.target === foe.id && foe.hp === foe.maxHp)
  await issue(() => mouse.click(440, 360, { button: 'right' }), (cmd) => cmd.x < 0 && !cmd.attack)
  assert.ok((await step()).x < 60)
  for (let i = 0; i < 12 && foe.hp === foe.maxHp; i++) await step()
  const hit = events.find((e) => e.kind === 'damage' && e.target === foe.id)
  assert.ok(hit?.value > 0 && hit.time > shot.time)
  assert.ok(Math.abs(hit.time - shot.time - shot.flight) < 0.051)
  await stop()

  me.cd[0] = 0.15
  await page.waitForSelector('[data-skill="0"].waiting')
  await issue(() => keyboard.press('KeyQ'), (cmd) => cmd.cast?.skill === 0)
  const casts = () => events.filter((e) => e.kind === 'cast').map((e) => e.skill)
  await step()
  await step()
  assert.deepEqual(casts(), [])
  await step()
  assert.deepEqual(casts(), [0])

  me.cd[0] = 0
  await page.waitForSelector('[data-skill="0"]:not(.waiting)')
  await keyboard.down('Shift')
  await keyboard.down('KeyQ')
  await keyboard.press('KeyR') // Unlearned. Q must still be held.
  assert.ok(await page.isVisible('[data-skill="0"].held'))
  await issue(() => keyboard.press('KeyW'), (cmd) => cmd.cast?.skill === 3)
  await keyboard.up('KeyQ')
  await keyboard.up('Shift')
  for (let i = 0; i < 8; i++) await step()
  assert.deepEqual(commands.filter((c) => c.cast).map((c) => c.cast.skill), [0, 0, 3])
  assert.deepEqual(casts(), [0, 0, 3])
  assert.deepEqual(errors, [])
  console.log('Windup cancellation, movement after release, projectile hit and buffered Q/W casts OK.')
} finally {
  await browser.close()
  server.close()
}
