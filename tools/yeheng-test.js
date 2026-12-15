// Run after npm run build. Pause the match between real desktop and touch orders.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createCamera } from '../client/camera.js'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { heroes, manaCost, skillKeys } from '../shared/data.js'
import { advanceDraft } from './draft-test.js'

const output = 'work/star-qa'
// The two dash paths, ring and full fan fit on open ground between the river brushes.
const origin = { x: 53, y: 63 }
await mkdir(output, { recursive: true })
const { snapshot, tick, input } = Simulation.prototype
let match
Simulation.prototype.snapshot = function (team) {
  this.snapshot = snapshot
  for (const hero of this.heroes) this.setBot(hero.id, false)
  this.time = 5
  const me = Object.assign(this.byId.get(0), origin)
  while (me.level < 6) this.gainXp(me, me.nextXp)
  const foe = Object.assign(this.byId.get(5), { x: origin.x + 3.15, y: origin.y })
  assert.equal(me.type, 7)
  for (const learn of [0, 3, 1, 0, 0, 2]) this.input(me.id, { learn })
  const room = match = { sim: this, me, foe, steps: 0, commands: [] }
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

async function play(touch) {
  const viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch })
  const { mouse, keyboard } = page
  const errors = [], events = []
  page.on('pageerror', (e) => errors.push(e.stack))
  page.on('response', (r) => { if (r.status() >= 400) errors.push(r.url()) })
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const click = (selector) => touch ? page.tap(selector) : page.click(selector)
  const frame = () => page.evaluate(() => new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(done))))
  const shot = (name) => page.screenshot({
    path: output + '/' + (touch ? 'touch-' : '') + name + '.jpg', quality: 94, animations: 'disabled',
  })
  const connection = page.waitForEvent('websocket')
  await page.goto('http://127.0.0.1:' + server.address().port)
  const socket = await connection
  socket.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'error') errors.push(msg.message)
    if (msg.state) events.push(...msg.state.events.filter((e) => e.src === 0))
  })

  await click('[data-action=model]')
  await click('[data-view="7"]')
  await page.waitForSelector('.show-busy[hidden]', { state: 'attached' })
  assert.equal(await page.textContent('.show-title h2'), '夜衡')
  assert.deepEqual(await page.locator('.pose-spell b').allTextContents(), ['Q', 'Q3', 'W', 'E', 'R'])
  await frame()
  await shot('gallery')
  if (!touch) {
    await click('[data-viewmode=zoom]')
    await page.waitForTimeout(650)
    await shot('face')
    await click('[data-viewmode=reset]')
  }
  for (const pose of [3, 7, 4, 5, 6]) {
    await click(`[data-pose="${pose}"]`)
    await page.waitForSelector(`[data-pose="${pose}"].is-on`)
    await frame()
  }
  await click('.show-back')
  await click('[data-action=solo]')
  await click('[data-room=bot-5]')
  await page.selectOption('[data-bot="5"][data-field=hero]', '3')
  await click('[data-room=confirm]')
  await click('[data-hero="7"]')
  await page.waitForSelector('#splash img[src="/art/7.webp"]')
  await shot('draft')
  await click('[data-details="7"]')
  assert.deepEqual((await page.locator('.spell-list b').allTextContents()).slice(0, 6),
    ['连星', '星遁', '归轨', '晷界', '引星', '天轨五斩'])
  await shot('skills')
  await click('.dialog [data-action=close]')
  await click('[data-room=lock]')
  await page.waitForSelector('[data-room=lock]:disabled')
  advanceDraft()
  await page.waitForSelector('#heroBrief[aria-label*="夜衡"]')

  const { sim, me, foe, commands } = match
  const view = createCamera(me.team, { zoom: 1 }, touch)
  view.resize(viewport.width, viewport.height)
  view.update(0, 0, me)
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
  const press = (i) => touch ? page.tap(button(i)) : keyboard.press('Key' + skillKeys[i])
  const cast = (i, action = () => press(i)) => issue(action, (cmd) => cmd.cast?.skill === i)
  const cdp = touch && await page.context().newCDPSession(page)
  const dash = (dx, dy) => cast(0, async () => {
    if (touch) {
      const b = await page.locator(button(0)).boundingBox()
      const x = b.x + b.width / 2, y = b.y + b.height / 2
      const scale = 70 / Math.hypot(dx, dy)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * scale, y: y + dy * scale }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } else {
      const p = view.project(me.x + dx, me.y + dy)
      await mouse.move(p.x, p.y)
      await press(0)
    }
  })
  async function attack() {
    const p = view.project(foe.x, foe.y, 0.9)
    await issue(() => touch ? page.tap('#attack') : mouse.click(p.x, p.y, { button: 'right' }),
      (cmd) => cmd.attack && (touch || cmd.target === foe.id))
    await advance(4)
    if (!touch) await issue(() => keyboard.press('KeyS'), (cmd) => cmd.stop)
  }
  async function sealed(stacks) {
    const before = commands.length
    await page.waitForSelector(button(2) + '.sealed')
    assert.equal(await page.textContent(button(2) + ' span'), stacks + '/6')
    await press(2)
    await frame()
    assert.match(await page.textContent('#notice'), /星印不足/)
    assert.ok(!commands.slice(before).some((cmd) => cmd.cast))
  }
  // Disable automatic nearby attacks so every stack is earned by an explicit input.
  if (touch) await page.tap('#stick-area')
  else await issue(() => keyboard.press('KeyS'), (cmd) => cmd.stop)
  await sealed(0)
  await page.waitForSelector('#notice', { state: 'hidden' })
  await dash(5, 0)
  await advance(3)
  assert.deepEqual(me.anchor, origin)
  assert.equal(me.stars, 1)
  assert.equal(await page.textContent(button(0) + ' kbd'), 'Q2')
  assert.equal(await page.isVisible(button(0) + ' small'), false)
  await shot('dash')
  await advance(2)
  await attack()
  assert.equal(me.stars, 2)

  // Pass through the target again, ending outside normal attack range.
  await dash(-5, -2.5)
  await advance(4)
  assert.ok(me.returning && me.stars === 3)
  assert.deepEqual(me.anchor, origin)
  assert.equal(await page.textContent(button(0) + ' kbd'), 'Q3')
  await page.waitForSelector(button(0) + '.recast img[src="/art/s7-0b.webp"]')
  assert.ok(Math.hypot(foe.x - me.x, foe.y - me.y) > me.range + foe.r)
  assert.ok(me.attackCd > 0)
  await cast(1)
  await advance(1)
  assert.ok(me.empower && me.range === 4.2 && me.attackCd === 0)
  await page.waitForSelector(button(1) + '.empowered')
  await shot('empowered')
  await attack()
  assert.equal(events.filter((e) => e.kind === 'attack' && e.empowered).length, 1)
  assert.ok(me.stars === 4 && !me.empower && me.range === heroes[me.type].range)
  assert.equal(await page.textContent('#stars'), '4')
  await sealed(4)
  await shot('sealed')
  // The opener and rim each give one mark against the same foe.
  const damageCount = () => events.filter((e) => e.kind === 'damage' && e.target === foe.id).length
  const beforeRing = damageCount()
  if (!touch) await mouse.move(880, 320)
  await cast(3)
  await advance(4)
  assert.ok(me.untargetable && me.field && foe._slow > 0)
  assert.equal(damageCount() - beforeRing, 2)
  assert.equal(me.stars, 6)
  assert.equal(await page.textContent('#stars'), '6')
  await page.waitForSelector(button(2) + '.aligned')
  await page.waitForSelector('#notice', { state: 'hidden' })
  await shot('ring')
  await advance(4)
  assert.ok(!me.untargetable && me.field.guard)
  await shot('field')

  const before = damageCount()
  if (touch) await cast(2)
  else {
    const p = view.project(foe.x, foe.y)
    await mouse.move(p.x, p.y)
    await keyboard.down('Shift')
    await keyboard.down('KeyR')
    await frame()
    await shot('aim')
    await cast(2, () => keyboard.up('KeyR'))
    await keyboard.up('Shift')
  }
  // Each cut lands six ticks apart. Inspect the trails 100 ms after impact.
  const cuts = ['first-cut', 'ultimate', 'third-cut', null, 'last-cut']
  for (const [i, name] of cuts.entries()) {
    await advance(i === 0 ? 3 : 6)
    assert.ok(me.untargetable)
    assert.equal(damageCount() - before, i + 1)
    assert.equal(me.stars, i + 1)
    assert.equal(await page.textContent('#stars'), String(i + 1))
    if (name) await shot(name)
  }
  await advance(3)
  assert.ok(me.untargetable, 'R still protects the caster at 1.45 s')
  await advance(1)
  assert.equal(me.untargetable, 0, 'R releases the caster at 1.50 s')
  assert.equal(damageCount() - before, 5)
  await page.waitForSelector(button(2) + '.sealed.waiting')
  await cast(0)
  await advance(2)
  assert.deepEqual([me.x, me.y, me.anchor], [origin.x, origin.y, null])
  assert.ok(!me.returning && !me.recast[0] && me.cd[0] > 8)
  await page.waitForSelector(button(0) + '.waiting:not(.recast)')
  assert.equal(await page.textContent(button(0) + ' small'), String(manaCost(me, 0)))
  const casts = events.filter((e) => e.kind === 'cast')
  assert.deepEqual(casts.map((e) => skillKeys[e.skill]), ['Q', 'Q', 'E', 'W', 'R', 'Q'])
  assert.ok(casts.at(-1).second)
  await shot('return')
  if (touch) await cdp.detach()
  assert.deepEqual(errors, [])
  await page.close()
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await play(false)
  await play(true)
  console.log('Yeheng gallery, draft, two dashes, empowered attack, six-hit unlock, five new marks and return OK on desktop and touch.')
} finally {
  await browser.close()
  server.close()
}
