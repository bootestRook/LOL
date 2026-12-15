// Run after npm run build. All input stays in an isolated headless browser.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { heroes, skillKeys, cooldown, manaCost } from '../shared/data.js'
import { effectBase, stars } from '../shared/skill-values.js'
import { startSolo } from './draft-test.js'

const output = 'work/skill-qa'
await mkdir(output, { recursive: true })

// Keep Q at rank three and R unlearned while inspecting the same live HUD.
let player
const { snapshot } = Simulation.prototype
Simulation.prototype.snapshot = function (team) {
  this.snapshot = snapshot
  this.time = 5
  const me = this.byId.get(0)
  while (me.level < 5) this.gainXp(me, me.nextXp - me.xp)
  player = me
  for (const learn of [0, 3, 1, 0, 0]) this.input(me.id, { learn })
  assert.deepEqual(me.ranks, [3, 1, 0, 1])
  this.tick = () => { this.events = [] }
  return snapshot.call(this, team)
}

const server = createGameServer()
const browser = await launchBrowser()

async function play(touch) {
  const viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }
  const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch })
  const errors = [], commands = []
  page.on('pageerror', (e) => errors.push(e.stack))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  const connection = page.waitForEvent('websocket')
  await page.goto('http://127.0.0.1:' + server.address().port)
  const socket = await connection
  await startSolo(page, 7)
  await page.waitForSelector('#heroBrief[aria-label*="夜衡"]')
  // Start after the client has synced its initial auto-learn preference.
  socket.on('framesent', ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'input') commands.push(msg.input)
  })
  const tip = page.locator('#hud .skill-tip[role=tooltip]')
  const button = (key) => key === 'P' ? '#passive' : `#hud [data-skill="${skillKeys.indexOf(key)}"]`
  const shot = (name) => page.screenshot({
    path: output + '/' + name + '.jpg', quality: 94, animations: 'disabled',
  })

  async function inspect(key, expanded) {
    const target = page.locator(button(key))
    const skill = key === 'P' ? heroes[7].passive : heroes[7].skills[skillKeys.indexOf(key)]
    await page.waitForSelector('#hud .skill-tip' + (expanded ? '.expanded' : ':not(.expanded)'))
    const text = await tip.innerText()
    assert.ok(text.includes(skill.name), text)
    assert.doesNotMatch(text, /NaN|undefined|Infinity/)
    if (!expanded) assert.match(text, /Shift/i)
    assert.equal(await tip.locator('img').first().getAttribute('src'), await target.locator('img').getAttribute('src'))
    assert.equal(await page.locator('#hud [role=tooltip]:visible').count(), 1)
    assert.equal(await tip.evaluate((el) => getComputedStyle(el).pointerEvents), 'none')
    const box = await tip.boundingBox(), size = page.viewportSize()
    assert.ok(box.x >= 0 && box.x + box.width <= size.width && box.y >= 0 &&
      box.y + box.height <= (await target.boundingBox()).y, JSON.stringify({ key, box, size }))
    return text
  }

  if (!touch) {
    for (const key of 'PQWERDF') {
      await page.hover(button(key))
      const basic = await inspect(key, false)
      if (key === 'P' || key === 'Q') await shot(key === 'P' ? 'passive' : 'q')
      if (key === 'Q' || key === 'R') {
        const i = skillKeys.indexOf(key)
        assert.ok(basic.includes(cooldown(player, i) + ' 秒'), basic)
        assert.ok(basic.includes(manaCost(player, i) + ' 法力'), basic)
      }
      if (key === 'R') assert.match(basic, /未学习/)
      await page.keyboard.down('Shift')
      const details = await inspect(key, true)
      assert.notEqual(details, basic)
      if (key === 'Q') {
        assert.ok(details.includes(stars.Q.damage.ratio * 100 + '%'))
        const q = heroes[7].skills[0]
        const ranks = [1, 2, 3, 4, 5]
        assert.match(details, new RegExp(ranks.map(n => effectBase(stars.Q.damage, n)).join('\\D+')))
        assert.match(details, new RegExp(ranks.map(n => q.cd - (n - 1) * q.cdPerRank).join('\\D+')))
        await shot('q-expanded')
      }
      await page.keyboard.up('Shift')
      assert.equal(await inspect(key, false), basic)
      if (key === 'Q') {
        player.recast[0] = 3
        player.returning = true
        await tip.getByText('[Q] 归轨').waitFor()
        assert.doesNotMatch(await tip.innerText(), /法力/)
        player.recast[0] = 0
        player.returning = false
        await tip.getByText('[Q] 星遁').waitFor()
        assert.equal(await tip.innerText(), basic)
      }
    }
    await page.mouse.move(450, 210)
    await tip.waitFor({ state: 'hidden' })
    await page.hover('[data-stat-name="攻击力"]')
    assert.doesNotMatch(await page.locator('.hud-tip').innerText(), /NaN|undefined/)
    await page.hover('#heroInfo')
    assert.match(await tip.innerText(), /英雄信息[\s\S]*\[C\]/)
    await shot('hero-info')
    await page.click('#heroInfo')
    const sheet = page.locator('#heroSheet')
    await sheet.waitFor()
    assert.doesNotMatch(await sheet.innerText(), /undefined|NaN|Infinity/)
    assert.match(await sheet.innerText(), /冷却缩减/)
    await shot('hero-stats')
    await page.keyboard.press('c')
    await sheet.waitFor({ state: 'hidden' })
    await page.hover('#runeInfo')
    assert.match(await tip.innerText(), /符文面板/)
    await page.click('#runeInfo')
    assert.match(await page.locator('#runeSheet').innerText(), /符文未配置/)
    await page.mouse.move(450, 210)
    await page.hover('#runeInfo')
    await shot('runes')
    await page.keyboard.press('c')
    await sheet.waitFor()
    assert.equal(await page.locator('#runeSheet').isVisible(), false)
    await page.keyboard.press('c')
    await page.setViewportSize({ width: 960, height: 540 })
    await page.keyboard.down('ShiftRight')
    await page.hover(button('W'))
    await inspect('W', true)
    await shot('compact-w-expanded')
    await page.keyboard.down('ShiftLeft')
    await page.keyboard.up('ShiftRight')
    await inspect('W', true)
    await page.keyboard.up('ShiftLeft')
    await inspect('W', false)
    await page.mouse.move(600, 200)
    await tip.waitFor({ state: 'hidden' })
    // Start the cast chord separately. Playwright clears its Shift modifier on either keyup.
    await page.keyboard.down('ShiftRight')
    await page.keyboard.down('KeyQ')
    await page.waitForSelector(button('Q') + '.held')
  }
  assert.deepEqual(commands, [], 'Hover, Shift and preview must not issue orders')
  const cast = socket.waitForEvent('framesent', ({ payload }) => JSON.parse(payload).input?.cast?.skill === 0)
  if (touch) await page.tap(button('Q'))
  else {
    await page.keyboard.up('KeyQ')
    await page.keyboard.up('ShiftRight')
  }
  await cast
  assert.equal(await tip.isVisible(), false)
  assert.deepEqual(errors, [])
  await page.close()
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await play(false)
  await play(true)
  console.log('Passive, QWER, recast, DF, Shift, hero info, runes, compact layout, keyboard and touch casting OK.')
} finally {
  await browser.close()
  server.close()
}
