// Run after npm run build. Only the clock and initial match setup are controlled here.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createCamera } from '../client/camera.js'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { skillKeys } from '../shared/data.js'
import { effectValue, tide } from '../shared/skill-values.js'
import { startSolo } from './draft-test.js'

const output = 'work/tide-qa'
await mkdir(output, { recursive: true })
const { snapshot, tick, input } = Simulation.prototype
let match
Simulation.prototype.snapshot = function (team) {
  this.snapshot = snapshot
  for (const hero of this.heroes) this.setBot(hero.id, false)
  this.time = 5
  // Leave a point available so a mistaken upgrade on Alt+W is observable.
  const me = Object.assign(this.heroes[0], { x: 60, y: 60 })
  while (me.level < 7) this.gainXp(me, me.nextXp)
  assert.equal(me.type, 6)
  for (const learn of [0, 3, 1, 0, 0, 2]) this.input(me.id, { learn })
  const foe = Object.assign(this.heroes[5], { x: 65.5, y: 60 })
  const other = Object.assign(this.heroes[6], { x: 58.5, y: 60 })
  const ally = Object.assign(this.heroes[1], { x: 63, y: 64 })
  const room = match = { sim: this, me, ally, foe, other, commands: [], steps: 0 }
  this.input = (id, data) => {
    if (id === me.id) room.commands.push(data)
    input.call(this, id, data)
  }
  this.tick = (dt) => {
    if (!room.steps) this.events = []
    else {
      room.steps--
      tick.call(this, dt)
    }
  }
  return snapshot.call(this, team)
}

const server = createGameServer()
const browser = await launchBrowser()
async function play(touch, earlyRecasts = false) {
  const viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch })
  const errors = [], events = []
  page.on('pageerror', (e) => errors.push(e.stack))
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.url()) })
  const connection = page.waitForEvent('websocket')
  await page.goto('http://127.0.0.1:' + server.address().port)
  const socket = await connection
  socket.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'error') errors.push(msg.message)
    if (msg.state) events.push(...msg.state.events.filter((e) => e.src === 0))
  })
  await startSolo(page, 6)
  const { sim, me, ally, foe, other, commands } = match
  const { keyboard, mouse } = page
  const view = createCamera(0, { zoom: 1 }, touch)
  view.resize(viewport.width, viewport.height)
  view.update(0, 0, me)
  const aim = async (x, y, height = 0) => {
    const p = view.project(x, y, height)
    await mouse.move(p.x, p.y)
  }
  const shot = (name) => page.screenshot({ path: output + '/' + name + '.jpg', quality: 94 })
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
  const button = (i) => `[data-skill="${i}"]`
  const cast = (i) => (cmd) => cmd.cast?.skill === i
  const use = (i) => issue(() => touch ? page.tap(button(i)) : keyboard.press('Key' + skillKeys[i]), cast(i))
  async function recast(i) {
    assert.ok(me.recast[i] > 0 && me.recast[i] <= 3)
    await page.waitForSelector(`${button(i)}.recast img[src="/art/s6-${i}b.webp"]`)
    assert.equal(await page.textContent(button(i) + ' small'), '25')
    await use(i)
    await advance(2)
    await page.waitForSelector(button(i) + '.waiting:not(.recast)')
    assert.equal(await page.textContent(button(i) + ' small'), '50')
    assert.ok(events.some((e) => e.kind === 'cast' && e.skill === i && e.second))
  }

  await page.waitForSelector('#heroBrief[aria-label*="沧律"]')
  assert.equal(await page.textContent('#mymana.energy b'), '200 / 200')
  await frame()
  if (earlyRecasts) {
    // A fresh keyboard match keeps the normal recast/HUD checks independent.
    await issue(() => keyboard.press('KeyS'), cmd => cmd.stop)
    await aim(foe.x, foe.y)
    await use(0)
    await advance(8)
    assert.ok(me._wave && !me.recast[0] && me.cd[0] > 1)
    await use(0)
    assert.equal(foe.hp, foe.maxHp)
    await advance(3)
    assert.ok(me._dash && me.qTarget === foe.id)
    await advance(8)
    assert.ok(!me._dash && Math.hypot(foe.x - me.x, foe.y - me.y) < 1.5)
    await until(() => commands.some(c => c.attack && c.target === foe.id))
    await advance(5)
    assert.ok(events.some(e => e.kind === 'attack' && e.target === foe.id))

    const hp = foe.hp
    await use(1)
    await advance(4)
    assert.ok(me._windup && !me.recast[1] && me.cd[1] > 1)
    await use(1)
    assert.equal(foe.hp, hp)
    await advance(2)
    assert.ok(foe.hp < hp && !foe._slow)
    await advance(2)
    assert.ok(foe._slow > 0)
    assert.deepEqual(events.filter(e => e.kind === 'cast').map(e => [e.skill, !!e.second]),
      [[0, false], [0, true], [1, false], [1, true]])
    assert.deepEqual(errors, [])
    await page.close()
    return
  }
  if (!touch) {
    // The secondary kick target is in passive guard range at the start.
    await issue(() => keyboard.press('KeyS'), (cmd) => cmd.stop)
    await aim(foe.x, foe.y)
    await use(0)
    await advance(8)
    assert.equal(me.qTarget, null)
    await shot('wave')
    await advance(6)
    assert.equal(me.qTarget, foe.id)
    assert.equal(await page.textContent('#flurry'), '2')
    assert.equal(await page.textContent('#mymana b'), Math.floor(me.mana) + ' / 200')
    const hp = foe.hp
    assert.ok(hp < foe.maxHp && me.mana < 160)
    await shot('marked')
    await recast(0)
    assert.equal(me.qTarget, foe.id)
    const landings = () => events.filter(e => e.kind === 'tideHit' && e.skill === 0 && e.second)
    assert.equal(landings().length, 0)
    await advance(4)
    assert.equal(landings().length, 1)
    assert.equal(landings()[0].target, foe.id)
    assert.equal(me.qTarget, null)
    assert.ok(foe.hp < hp && me.x > 63 && me.x < foe.x)
    await shot('q2-impact')
    await advance(2)
    await shot('q2-splash')
    await advance(3)
    assert.equal(landings().length, 1)
    await use(1)
    await advance(9)
    await recast(1)
    assert.ok(foe._slow > 0)

    // Start the kick from the left, flash through the target before impact.
    await aim(foe.x, foe.y, 0.8)
    const before = commands.length
    await keyboard.press('Alt+KeyR')
    await frame()
    assert.ok(!commands.slice(before).some(cmd => cmd.cast || cmd.learn != null),
      'A self-cast shortcut must not fire an enemy-only spell or spend a skill point')
    await keyboard.down('Shift')
    await keyboard.down('KeyR')
    await frame()
    await shot('kick-aim')
    await issue(() => keyboard.up('KeyR'), cast(2))
    await keyboard.up('Shift')
    await advance(1)
    assert.ok(foe.root > 0 && me.x < foe.x)
    await aim(foe.x + 2, foe.y)
    await use(4)
    await advance(1)
    assert.ok(foe.root > 0 && me.x > foe.x)
    await advance(18)
    assert.ok(foe.x < 60 && foe.airborne > 0)
    assert.ok(other.hp < other.maxHp && other.airborne > 0)
    await shot('kick')
  }

  // Withhold the next server tick so W cannot use a pre-existing ward snapshot.
  const x = me.x
  await issue(async () => {
    if (touch) {
      const cdp = await page.context().newCDPSession(page)
      for (const [selector, range] of [['#ward', 6], [button(3), 5.6]]) {
        const b = await page.locator(selector).boundingBox()
        const start = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
        const end = { x: start.x + 64 * 4.5 / range, y: start.y }
        for (const [type, touchPoints] of [['touchStart', [start]], ['touchMove', [end]], ['touchEnd', []]])
          await cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
      }
      await cdp.detach()
    } else {
      await aim(x - 4.5, me.y)
      await keyboard.press('Digit4')
      await keyboard.press('KeyW')
    }
  }, cast(3))
  assert.equal(me.ward, null)
  assert.equal(commands.find(cast(3)).cast.target, -1 - me.id)
  await advance(9)
  assert.ok(me.shield > 0 && Math.abs(me.ward.x - me.x) < 0.2 && Math.abs(x - me.x) > 4)
  await shot(touch ? 'touch' : 'ward')
  await recast(3)
  assert.ok(me.buffs.omnivamp > 0)
  if (touch) {
    await use(1)
    await advance(9)
    await recast(1)
    assert.ok(foe._slow > 0)
    await use(2)
    await advance(10)
    assert.ok(foe.airborne > 0 && foe.x > 66)
  } else {
    // Wait out the ward hop. The mouse points at an in-range ally, so a
    // normal W would move the hero and share the shield with that ally.
    await advance(Math.ceil(me.cd[3] * 20))
    assert.equal(me.shield, 0)
    assert.equal(me.points, 1)
    const start = commands.length
    const position = [me.x, me.y]
    await aim(ally.x, ally.y, 0.8)
    await issue(() => keyboard.press('Alt+KeyW'), cast(3))
    await advance(1)
    assert.equal(commands.slice(start).some(cmd => cmd.learn != null), false)
    assert.equal(events.filter(e => e.kind === 'cast' && e.skill === 3).at(-1).target, me.id)
    const shield = Math.round(effectValue(me, tide.W.shield, 1))
    assert.deepEqual([me.points, me.ranks[3], me.shield, ally.shield], [1, 1, shield, 0])
    assert.ok(!me._dash)
    await advance(8)
    assert.deepEqual([me.x, me.y], position)
  }
  assert.deepEqual(errors, [])
  await page.close()
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await play(false)
  await play(true)
  await play(false, true)
  console.log('Tide energy, recasts, buffered Q/E, R-flash collision, Alt self-cast, desktop and touch ward hops OK.')
} finally {
  await browser.close()
  server.close()
}
