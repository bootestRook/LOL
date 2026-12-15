// Run after npm run build. Pause between inputs so slow rendering can't skip the chase.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createCamera } from '../client/camera.js'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { skillFor, skillKeys } from '../shared/data.js'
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
  const { touch, commands } = match
  const me = Object.assign(this.heroes[0], { x: 60, y: 60, spells: touch ? [6, 0] : [4, 5] })
  assert.equal(me.type, 5)
  this.input(me.id, { learn: 0 })
  const foe = Object.assign(this.heroes[5], { x: touch ? 52 : 68, y: 60 })
  // A closer champion must not steal a manually aimed Q. On touch both enemies
  // start beyond reach, so tapping Q without aiming must not start a chase.
  let other
  if (touch) {
    this.spawnMonster({ kind: 'small', x: 66, y: 60 })
    other = this.units.at(-1)
  } else other = Object.assign(this.heroes[6], { x: 55, y: 60 })
  const room = Object.assign(match, { sim: this, me, foe, other })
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
  match = { touch, commands: [], steps: 0 }
  const viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch })
  const { keyboard, mouse } = page
  const errors = [], events = []
  page.on('pageerror', (e) => errors.push(e.message))
  const connection = page.waitForEvent('websocket')
  await page.goto('http://127.0.0.1:' + server.address().port)
  const socket = await connection
  socket.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'error') errors.push(msg.message)
    if (msg.state) events.push(...msg.state.events.filter((e) => e.src === 0))
  })
  if (!touch) {
    await page.click('[data-action=settings]')
    await page.click('[data-page=cast]')
    await page.click('[data-cast-key=D]')
    await page.click('#modal .gold')
  }
  await startSolo(page, 5)
  const { sim, me, foe, other, commands } = match
  const view = createCamera(me.team, { zoom: 1 }, touch)
  view.resize(viewport.width, viewport.height)
  view.update(0, 0, me)
  const cdp = touch && await page.context().newCDPSession(page)
  const finger = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  const frame = () => page.evaluate(() => new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const until = (test) => socket.waitForEvent('framereceived', {
    predicate: ({ payload }) => {
      const { state } = JSON.parse(payload)
      return state && test(state)
    },
    timeout: 10000,
  })
  async function advance(steps) {
    const end = sim.time + steps * 0.05
    match.steps = steps
    await until((s) => s.time >= end - 1e-7)
    await frame()
  }
  async function issue(action, test) {
    const start = commands.length
    await action()
    await until(() => commands.slice(start).some(test))
  }
  async function chase(skill, target, cancel) {
    const { range, name } = skillFor(me, skill)
    const start = commands.length, before = events.length
    const distance = () => Math.hypot(target.x - me.x, target.y - me.y)
    const initial = distance()
    const casts = () => events.slice(before).filter((e) => e.kind === 'cast')
    const sent = () => commands.slice(start).filter((m) => m.cast).map(({ cast }) => [cast.skill, cast.target])
    const button = '[data-skill="' + skill + '"]'
    await issue(async () => {
      if (touch) {
        const b = await page.locator(button).boundingBox()
        const x = b.x + b.width / 2, y = b.y + b.height / 2
        await finger('touchStart', { x, y })
        await finger('touchMove', { x: x + 64 * (target.x - me.x) / range, y })
        await frame()
        if (skill === 0) await page.screenshot({ path: output + '/range-touch.jpg' })
        await finger('touchEnd')
      } else {
        const p = view.project(target.x, target.y, 0.8)
        await mouse.move(p.x, p.y)
        await keyboard.press('Key' + skillKeys[skill])
        if (skill === 4) {
          await page.waitForSelector(button + '.held')
          await page.screenshot({ path: output + '/range-normal.jpg' })
          assert.deepEqual(sent(), [])
          await mouse.click(p.x, p.y)
        }
      }
    }, (m) => m.cast)
    assert.deepEqual(sent(), [[skill, target.id]], name)
    await advance(3)
    assert.ok(distance() < initial && distance() > range + target.r, name)
    assert.equal(me.cd[skill], 0)
    if (skill === 0) assert.equal(me.mana, me.maxMana)
    assert.deepEqual(casts(), [])
    if (cancel) {
      await cancel()
      assert.deepEqual(casts(), [])
      assert.equal(me.cd[skill], 0)
      assert.equal(me.mana, me.maxMana)
      return
    }
    if (!touch && skill === 0) target.y -= 2 // Dodge away from the original cursor point.
    await advance(28)
    assert.deepEqual(sent(), [[skill, target.id]], name)
    assert.deepEqual(casts().map((e) => [e.skill, e.target]), [[skill, target.id]], name)
    const [cast] = casts()
    assert.ok(Math.hypot(cast.tx - cast.x, cast.ty - cast.y) <= range + target.r + 0.01, name)
    assert.ok(me.cd[skill] > 0)
    if (skill === 0) {
      assert.equal(events.slice(before).filter((e) => e.kind === 'shot' && e.target === target.id).length, 1)
      assert.ok(target.hp < target.maxHp && me.mana < me.maxMana)
    }
  }

  await page.waitForSelector('[data-skill="0"]:not(.untrained)')
  await frame()
  if (touch) {
    await page.tap('[data-skill="0"]')
    await advance(4)
    assert.equal(me.x, 60)
    assert.ok(!commands.some((m) => m.cast))
    await page.waitForSelector('#notice', { state: 'hidden' })
    await chase(0, foe)
    await chase(4, other)
    assert.ok(other.hp < other.maxHp)
    await cdp.detach()
  } else {
    for (const reason of ['stop', 'brush']) {
      await chase(0, foe, async () => {
        const x = me.x
        if (reason === 'stop') await issue(() => keyboard.press('KeyS'), (m) => m.stop)
        else {
          const { x, y } = map.brush[12]
          Object.assign(foe, { x, y })
          await advance(5)
          assert.ok(!sim.visible(me.team, foe))
        }
        // Returning to reach must not revive a cancelled order.
        Object.assign(foe, { x: x + 4, y: 60 })
        await advance(8)
        assert.equal(me.x, x, reason)
        foe.x = 68
        await advance(5)
      })
    }
    await chase(0, foe, async () => {
      const p = view.project(60, 60)
      const x = me.x
      await issue(() => mouse.click(p.x, p.y, { button: 'right' }), (m) => m.x < 0)
      await advance(16)
      assert.ok(me.x < x)
    })
    await chase(0, foe)
    await chase(4, other)
    assert.ok(other.buffs.ignite > 0)
    await chase(5, foe)
    assert.ok(foe.buffs.exhaust > 0)
  }
  assert.deepEqual(errors, [])
  await page.close()
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await play(false)
  await play(true)
  console.log('Out-of-range Q, ignite, exhaust, smite, stop, redirect and touch aiming OK.')
} finally {
  await browser.close()
  server.close()
}
