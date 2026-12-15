// Run after npm run build. Drive only an isolated headless page on a loopback server.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createCamera } from '../client/camera.js'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { heroes, skillKeys } from '../shared/data.js'
import { advanceDraft } from './draft-test.js'

const output = 'work/lingyuan-qa'
await mkdir(output, { recursive: true })
const origin = { x: 70, y: 75 }
const hero = heroes[8]
const { snapshot, tick, input } = Simulation.prototype
let match

// Keep the 20 Hz simulation and pause between orders so rendering time cannot
// consume a recast. The player still has to level up and learn through the HUD.
Simulation.prototype.snapshot = function (team) {
  this.snapshot = snapshot
  this.time = 5
  Object.assign(this.byId.get(0), origin)
  Object.assign(this.byId.get(5), { x: origin.x + 3, y: origin.y })
  const room = match = { commands: [], steps: 0 }
  this.input = (id, packet) => {
    if (id === 0) room.commands.push(packet)
    input.call(this, id, packet)
  }
  this.tick = dt => {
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
  const errors = [], events = []
  page.on('pageerror', e => errors.push(e.stack))
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()) })
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  const frame = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))))
  const shot = name => page.screenshot({
    path: output + '/' + (touch ? 'touch-' : '') + name + '.jpg', quality: 94, animations: 'disabled',
  })
  const click = selector => touch ? page.tap(selector) : page.click(selector)
  const connection = page.waitForEvent('websocket')
  await page.goto('http://127.0.0.1:' + server.address().port)
  const socket = await connection
  let me, time
  socket.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'error') errors.push(msg.message)
    if (!msg.state) return
    time = msg.state.time
    me = msg.state.units.find(u => u.id === 0)
    events.push(...msg.state.events.filter(e => e.src === 0))
  })
  async function until(check) {
    if (!check()) await socket.waitForEvent('framereceived', { predicate: check, timeout: 30000 })
    await frame()
  }

  await click('[data-action=model]')
  await click('[data-view="8"]')
  await page.waitForSelector('.show-busy[hidden]', { state: 'attached' })
  assert.equal(await page.textContent('.show-title h2'), '绫鸢')
  assert.deepEqual(await page.locator('.pose-spell b').allTextContents(), ['Q', 'W', 'E', 'R', 'R2'])
  await frame()
  await shot('gallery')
  await click('.show-back')

  await click('[data-action=solo]')
  await click('[data-room=bot-5]')
  await page.selectOption('[data-bot="5"][data-field=hero]', '3')
  await page.waitForSelector('[data-bot="5"][data-field=hero] option[value="3"]:checked', { state: 'attached' })
  await page.selectOption('[data-bot="5"][data-field=difficulty]', { label: '假人' })
  await page.waitForSelector('[data-bot="5"][data-field=difficulty]:has(option[value="3"]:checked)')
  await click('[data-room=confirm]')
  await click('[data-lane="1"]')
  for (const query of ['绫鸢', 'ly', 'lingyuan']) {
    await page.fill('.ds-filter input', query)
    assert.ok(await page.isVisible('[data-hero="8"]'))
  }
  assert.equal(await page.locator('[data-hero]:visible').count(), 1)
  await click('[data-hero="8"]')
  await page.waitForSelector('#splash img[src="/art/8.webp"]')
  await shot('draft')
  await click('[data-details="8"]')
  const [q, e, r, w] = hero.skills
  assert.deepEqual((await page.locator('.spell-list b').allTextContents()).slice(0, 6),
    [hero.passive, q, w, e, r, r.recast].map(s => s.name))
  await shot('skills')
  await click('.dialog [data-action=close]')
  await click('[data-room=lock]')
  await page.waitForSelector('[data-room=lock]:disabled')
  advanceDraft()
  await page.waitForSelector('#heroBrief[aria-label*="绫鸢"]', { state: 'attached' })
  await click('#refill')
  await until(() => me.level === 9)
  assert.equal(me.type, 8)
  if (touch) await page.tap('#stick-area')
  else {
    await page.keyboard.press('KeyS')
    for (const index of [0, 3, 2]) await click(`[data-learn="${index}"]`)
  }
  await until(() => me.ranks[0] && me.ranks[3] && me.ranks[2])
  await click('#refill')
  await until(() => me.swaps === 2)
  await page.waitForSelector('[data-skill="1"].sealed img[src="/art/s8-1b.webp"]')

  async function inspect(button, skill) {
    await page.hover(button)
    await page.keyboard.down('Shift')
    const tip = page.locator('#hud .skill-tip.expanded')
    await tip.waitFor()
    const text = await tip.innerText()
    assert.ok(text.includes(skill.name), text)
    assert.doesNotMatch(text, /NaN|Infinity|undefined/)
    assert.equal(await tip.locator('img').first().getAttribute('src'), await page.getAttribute(button + ' img', 'src'))
    await page.keyboard.up('Shift')
  }
  if (!touch) {
    await inspect('#passive', hero.passive)
    for (const [i, skill] of hero.skills.slice(0, 4).entries()) await inspect(`[data-skill="${i}"]`, skill)
  }

  const view = createCamera(me.team, { zoom: 1 }, touch)
  view.resize(viewport.width, viewport.height)
  view.update(0, 0, me)
  const cdp = touch && await page.context().newCDPSession(page)
  async function cast(key, steps, offset) {
    const i = skillKeys.indexOf(key)
    const start = match.commands.length
    const button = `[data-skill="${i}"]`
    if (!touch) {
      if (offset != null) {
        const p = view.project(origin.x + offset, origin.y)
        await page.mouse.move(p.x, p.y)
      }
      await page.keyboard.press('Key' + key)
    } else if (offset == null) await page.tap(button)
    else {
      const rect = await page.locator(button).boundingBox()
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2
      const dx = (origin.x + offset - me.x) * 64 / hero.skills[i].range
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y }] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await until(() => match.commands.slice(start).some(c => c.cast?.skill === i))
    const first = events.length
    const end = time + steps * 0.05
    match.steps = steps
    await until(() => time >= end - 1e-7)
    const hits = events.slice(first)
    assert.ok(hits.some(ev => ev.kind === 'cast' && ev.skill === i), key + ' failed to cast')
    if (key === 'Q' || key === 'W') assert.ok(hits.some(ev => ev.kind === 'damage' && ev.target === 5), key + ' missed')
    return hits
  }

  // Split the dummy between the two field endpoints. Both spins should reach it.
  const first = await cast('Q', 5, 4.5)
  assert.ok(me.kite && me.kiteTime > 0 && me.kiteEmpower > 0)
  assert.ok(first.some(ev => ev.kind === 'weave') && me.weaveCd > 0 && !me.cd[0])
  await page.waitForSelector('[data-skill="1"]:not(.sealed) #charges:text-is("2")')
  await shot('kite')
  await cast('Q', 5, 1.5)
  assert.ok(me.cd[0] > 0)
  await cast('R', 9, 4.5)
  assert.ok(me.kiteField && me.recast[2] > 9 && !me.weaveCd && me.cd[0] > 0)
  await page.waitForSelector('[data-skill="2"].recast img[src="/art/s8-1b.webp"]')
  if (!touch) await inspect('[data-skill="2"]', r.recast)
  await shot('field')

  async function swaps(n) {
    assert.equal(me.swaps, n)
    assert.ok(me.kite && me.kiteField && me.recast[2] > 0)
    for (const badge of ['#charges', '[data-skill="2"] .swap-count'])
      await page.waitForSelector(`${badge}:text-is("${n}")`, { state: 'attached' })
  }
  async function exchange(key, remaining) {
    const to = me.kite
    const swap = await cast(key, 9)
    assert.ok(swap.some(ev => ev.kind === 'cast' && !!ev.second === (key === 'R')))
    assert.ok(Math.hypot(me.x - to.x, me.y - to.y) < 0.1)
    await swaps(remaining)
  }
  await swaps(2)
  await exchange('R', 1)
  await shot('swap')
  await exchange('E', 0)
  assert.ok(me.cd[1] > 0 && me.cd[2] === me.cd[1])

  // Each attack refills the shared pool, even with the passive on cooldown.
  const spin = await cast('W', 4)
  assert.ok(spin.some(ev => ev.kind === 'kite' && ev.skill === 3))
  assert.ok(spin.some(ev => ev.kind === 'weave') && !me.cd[0] && !me.cd[3])
  await swaps(1)
  await shot('weave')
  await exchange('E', 0)
  const again = await cast('W', 4)
  assert.ok(!again.some(ev => ev.kind === 'weave') && me.cd[3] > 0)
  await swaps(1)
  await shot('spin')
  await exchange('R', 0)
  await cast('Q', 5, 1.5)
  await swaps(1)
  await exchange('E', 0)
  await shot('fifth-swap')
  await click('#refill')
  await until(() => !me.kite && !me.kiteField && me.swaps === 2 && me.cd.every(cd => !cd))
  assert.deepEqual(errors, [])
  await page.close()
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await play(false)
  await play(true)
  console.log('Lingyuan gallery, draft, Q/W reset, shared E/R charges and five swaps in one field OK on desktop and touch.')
} finally {
  await browser.close()
  server.close()
}
