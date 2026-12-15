// Run after npm run build. Advance the private server between browser inputs so
// a slow WebGL frame cannot consume a recast window or a mask's duration.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createCamera } from '../client/camera.js'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { heroes, skillKeys } from '../shared/data.js'
import { advanceDraft } from './draft-test.js'

const output = 'work/silk-qa'
await mkdir(output, { recursive: true })
const origin = { x: 53, y: 63 }
const { snapshot, tick, input } = Simulation.prototype
let match
Simulation.prototype.snapshot = function (team) {
  this.snapshot = snapshot
  Object.assign(this.byId.get(0), origin)
  const room = match = { steps: 0, commands: [] }
  this.input = (id, data) => {
    if (id === 0) room.commands.push(data)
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

async function play(touch) {
  const viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch })
  await page.addInitScript(() => {
    if (location.protocol === 'http:') {
      localStorage.settings = JSON.stringify({ locked: true, autoLearn: true, shake: false, teamOffset: false })
    }
  })
  const { mouse, keyboard } = page
  const errors = [], events = []
  let state
  page.on('pageerror', e => errors.push(e.stack))
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()) })
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  const click = selector => touch ? page.tap(selector) : page.click(selector)
  const frame = () => page.evaluate(() => new Promise(done =>
    requestAnimationFrame(() => requestAnimationFrame(done))))
  const shot = name => page.screenshot({
    path: output + '/' + (touch ? 'touch-' : '') + name + '.jpg', quality: 93,
  })
  const connection = page.waitForEvent('websocket')
  await page.goto('http://127.0.0.1:' + server.address().port)
  assert.equal(await page.evaluate(() => typeof document.documentElement.requestPointerLock), 'undefined')
  const socket = await connection
  socket.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'error') errors.push(msg.message)
    if (msg.state) {
      state = msg.state
      events.push(...state.events)
    }
  })
  const until = async test => {
    if (!test()) await socket.waitForEvent('framereceived', { predicate: test, timeout: 10000 })
    await frame()
    assert.deepEqual(errors, [])
  }
  const unit = id => state.units.find(u => u.id === id)
  const body = () => unit(0)
  const puppet = () => unit(body().puppetId)
  const enemy = () => unit(5)
  async function advance(steps) {
    const end = state.time + steps * 0.05
    match.steps = steps
    await until(() => state.time >= end - 1e-7)
  }
  async function issue(action, test) {
    const { commands } = match
    const start = commands.length
    await action()
    await until(() => commands.slice(start).some(test))
    return commands.slice(start).find(test)
  }
  const button = i => `[data-skill="${i}"]`
  const view = createCamera(0, { zoom: 1, locked: true }, touch)
  view.resize(viewport.width, viewport.height)
  function project(x, y) {
    view.update(0, 0, puppet() || body())
    return view.project(x, y)
  }
  async function cast(i, steps = 4) {
    if (!touch) {
      const aim = project(enemy().x, enemy().y)
      await mouse.move(aim.x, aim.y)
    }
    const src = (puppet() || body()).id
    const before = events.length
    await issue(() => touch ? page.tap(button(i)) : keyboard.press('Key' + skillKeys[i]),
      cmd => cmd.cast?.skill === i)
    await advance(steps)
    assert.ok(events.slice(before).some(e => e.kind === 'cast' && e.src === src && e.skill === i),
      'Missing ' + skillKeys[i] + ' from unit ' + src)
  }
  async function checkIcons(type, puppet = false) {
    for (const i of [0, 1, 2, 3]) {
      const url = `/art/s${type}-${i}${puppet ? 'b' : ''}.webp`
      await page.locator(button(i) + ` img[src="${url}"]`).evaluate(img => img.decode())
    }
    if (touch) return
    await page.hover(button(0))
    const tip = page.locator('.skill-tip:visible')
    const skills = puppet ? heroes[type].puppetSkills : heroes[type].skills
    assert.ok((await tip.innerText()).includes(skills[0].name))
    assert.doesNotMatch(await tip.innerText(), /NaN|undefined/)
    await mouse.move(viewport.width / 2, viewport.height / 2)
  }
  async function refill() {
    await issue(() => click('#refill'), cmd => cmd.refill)
    await until(() => body().level === 9 && body().shards === heroes[9].passive.cost &&
      body().ranks.every(Boolean) && body().cd.every(cd => !cd))
  }

  await click('[data-action=solo]')
  await click('[data-room=bot-5]')
  await page.selectOption('[data-bot="5"][data-field=hero]', '3')
  await page.waitForSelector('[data-bot="5"][data-field=hero] option[value="3"]:checked', { state: 'attached' })
  await page.selectOption('[data-bot="5"][data-field=difficulty]', { label: '假人' })
  await page.waitForSelector('[data-bot="5"][data-field=difficulty] option[value="3"]:checked', { state: 'attached' })
  await click('[data-room=confirm]')
  await click('[data-hero="9"]')
  await page.locator('#splash img[src="/art/9.webp"]').evaluate(img => img.decode())
  await page.waitForSelector('[data-room=lock]:enabled')
  await shot('draft')
  await click('[data-room=lock]')
  await page.waitForSelector('[data-room=lock]:disabled')
  advanceDraft()
  await page.waitForSelector('#heroBrief[aria-label*="绛离"]')
  await refill()
  assert.equal(body().type, 9)
  assert.equal(enemy().type, 3)
  await checkIcons(9)
  await click('#placeDummy')
  const position = project(origin.x + 5.5, origin.y)
  await issue(() => touch ? page.touchscreen.tap(position.x, position.y) : mouse.click(position.x, position.y),
    cmd => !!cmd.dummy)
  await until(() => !enemy().hidden && Math.abs(enemy().x - origin.x - 5.5) < 0.15)

  await cast(0)
  assert.ok(puppet()?.owner === 0 && puppet().type === 9 && enemy().airborne > 0)
  assert.ok(Math.abs(puppet().x - enemy().x) < 1)
  await checkIcons(9, true)
  await page.waitForSelector('#puppethealth')
  await shot('puppet')
  if (!touch) {
    // The new camera centre, move origin and server recipient must all follow the puppet.
    const { x, y } = puppet()
    const goal = project(x, y + 2.5)
    const move = await issue(() => mouse.click(goal.x, goal.y, { button: 'right' }), cmd => !!cmd.moveTo)
    assert.ok(Math.abs(move.moveTo.x - x) < 0.2)
    await advance(6)
    assert.ok(puppet().y > y + 0.6)
    assert.deepEqual([body().x, body().y], [origin.x, origin.y])
    await issue(() => keyboard.press('KeyS'), cmd => cmd.stop)
    await keyboard.down('Tab')
    await page.waitForSelector('.yp-board')
    assert.equal(await page.locator('.yp-board [data-seat]').count(), 2)
    await keyboard.up('Tab')
  }
  await cast(1)
  assert.ok(puppet().recast[1] > 0)
  await cast(1, 9)
  assert.ok(puppet().binding > 0 && enemy().stun > 0)
  await shot('binding')
  await cast(3)
  assert.equal(body().puppetId, null)
  assert.ok(body().x > origin.x + 3)
  await checkIcons(9)
  const hp = enemy().hp
  await cast(3)
  await cast(1)
  assert.ok(enemy().hp < hp && body().cd[1] && body().cd[3])
  await advance(15)
  assert.ok(!state.units.some(u => u.owner === 0 && u.kind === 'hero'))

  // An ordinary swap puts W on cooldown. Returning from a copied form must not reset it.
  await refill()
  await cast(0)
  await cast(3)
  assert.ok(puppet().cd[3] > 0)
  const id = puppet().id, shards = body().shards
  await click('#maskToggle')
  await page.waitForSelector('#maskList [data-mask="5"]')
  await shot('mask-list')
  await issue(() => click('#maskList [data-mask="5"]'), cmd => cmd.mask === 5)
  await advance(4)
  assert.ok(puppet().type === 3 && puppet().id === id && puppet().maskTime > 0)
  assert.equal(body().shards, shards - heroes[9].passive.cost)
  await checkIcons(3)
  await cast(1)
  assert.ok(puppet().shield > 0)
  await shot('mask')
  await issue(() => click('#maskToggle'), cmd => cmd.mask === null)
  await advance(4)
  assert.ok(puppet().type === 9 && puppet().id === id && puppet().cd[3] > 0)
  await checkIcons(9, true)
  await cast(0)
  assert.ok(!unit(id) && body().puppetId == null && body().shield > 0)
  await checkIcons(9)
  await page.waitForSelector('#puppethealth', { state: 'hidden' })
  await shot('return')
  if (!touch) {
    // Selecting a form from the body reserves it. Only a successful summon pays for it.
    await refill()
    const stored = body().shards
    // Choosing the same hero twice clears the selection without spending shards.
    for (const target of [5, null, 5]) {
      await keyboard.press('KeyV')
      await issue(() => keyboard.press('Digit1'), cmd => cmd.mask === 5)
      await advance(1)
      assert.equal(body().maskTarget, target)
      assert.equal(body().shards, stored)
    }
    await cast(0)
    assert.equal(puppet().type, 3)
    assert.equal(body().shards, stored - heroes[9].passive.cost)
    await issue(() => keyboard.press('KeyV'), cmd => cmd.mask === null)
    await advance(4)
    await cast(0)
    assert.equal(body().puppetId, null)
  }
  assert.deepEqual(errors, [])
  await page.close()
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await play(false)
  await play(true)
  console.log('Jiangli draft, practice, puppet control, binding combo, mask, cooldown and return OK on desktop and touch.')
} finally {
  await browser.close()
  server.close()
}
