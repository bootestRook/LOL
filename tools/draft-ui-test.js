import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createGameServer } from '../server/index.js'
import { heroes } from '../shared/data.js'
import { advanceDraft } from './draft-test.js'

const output = 'work/draft-art'
await mkdir(output, { recursive: true })
const server = createGameServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  const errors = []
  page.setDefaultTimeout(9000)
  page.on('pageerror', (error) => { errors.push(error.message); console.error(error) })
  page.on('response', (res) => { if (res.status() >= 400) errors.push(res.url()) })
  page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'error') errors.push(msg.message)
  }))
  const click = (sel) => page.locator(sel).click()
  async function shot(stage) {
    await page.mouse.move(1, 1)
    await page.waitForTimeout(600)
    for (const [width, height] of [[844, 390], [390, 844], [1440, 810]]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all([...document.images].map((i) => i.decode()))
      })
      await page.screenshot({ path: output + '/' + stage + '-' + width + '.jpg', quality: 89 })
    }
  }
  await page.goto(url)
  await page.waitForSelector('[data-action=solo]')
  await shot('home')
  await click('[data-action=solo]')
  await page.waitForSelector('[data-room=confirm]:disabled')
  await click('[data-room=seat-1]')
  await click('[data-room=bot-0]')
  await page.selectOption('[data-bot="0"][data-field=hero]', '3')
  const firstBot = page.locator('[data-bot="0"][data-field=difficulty]')
  assert.deepEqual(await firstBot.locator('option').allTextContents(), ['简单', '普通', '地狱'])
  assert.equal(await firstBot.inputValue(), '1')
  await firstBot.selectOption({ label: '简单' })
  await page.waitForSelector('[data-bot="0"][data-field=difficulty]:has(option[value="0"]:checked)')
  await click('[data-room=bot-5]')
  await page.selectOption('[data-bot="5"][data-field=hero]', '1')
  const enemy = page.locator('[data-bot="5"][data-field=difficulty]')
  assert.deepEqual(await enemy.locator('option').allTextContents(), ['简单', '普通', '地狱', '假人'])
  await enemy.selectOption({ label: '假人' })
  await page.waitForSelector('[data-bot="5"][data-field=difficulty]:has(option[value="3"]:checked)')
  await page.selectOption('[data-bot="5"][data-field=difficulty]', { label: '地狱' })
  await page.waitForFunction(() => document.querySelector('[data-bot="5"][data-field=difficulty]').value === '2')
  await shot('lobby')
  await click('[data-room=fill]')
  await page.waitForFunction(() => document.querySelectorAll('.computer').length === 9)
  assert.deepEqual(await page.locator('[data-field=difficulty] option:checked').allTextContents(),
    ['简单', '普通', '普通', '普通', '地狱', '普通', '普通', '普通', '普通'])
  await shot('full')
  await click('[data-room=confirm]')
  await page.waitForSelector('[data-hero="3"]:disabled')
  assert.equal(await page.locator('[data-hero="1"]').isEnabled(), true)
  assert.equal(await page.locator('button[data-hero]').count(), heroes.length)
  await shot('draft')
  await click('[data-lane="3"]')
  assert.equal(await page.locator('[data-hero]:visible').count(), 1)
  await click('[data-lane="-1"]')
  await page.selectOption('.ds-filter select', '战士')
  assert.deepEqual(await page.locator('button[data-hero]:visible strong').allTextContents(), ['霁锋', '烛霄', '沧律'])
  await page.selectOption('.ds-filter select', '刺客')
  assert.deepEqual(await page.locator('button[data-hero]:visible strong').allTextContents(), ['夜衡'])
  await page.selectOption('.ds-filter select', '')
  const search = page.locator('.ds-filter input')
  for (const q of ['Fy', '绯', 'fei yu', 'fyu', '射手']) {
    await search.fill(q)
    assert.deepEqual(await page.locator('button[data-hero]:visible strong').allTextContents(), ['绯羽'])
  }
  for (const q of ['烛霄', 'Zx', 'zhu xiao', '天灯匠']) {
    await search.fill(q)
    assert.deepEqual(await page.locator('button[data-hero]:visible strong').allTextContents(), ['烛霄'])
  }
  for (const lane of [0, 2]) {
    await click(`[data-lane="${lane}"]`)
    assert.ok(await page.isVisible('button[data-hero="5"]'))
  }
  await click('[data-lane="-1"]')
  for (const q of ['沧律', 'Cl', 'cang lv', '踏潮客']) {
    await search.fill(q)
    assert.deepEqual(await page.locator('button[data-hero]:visible strong').allTextContents(), ['沧律'])
  }
  for (const lane of [0, 1]) {
    await click(`[data-lane="${lane}"]`)
    assert.ok(await page.isVisible('button[data-hero="6"]'))
  }
  await click('[data-lane="-1"]')
  for (const q of ['夜衡', 'Yh', 'ye heng', '司辰使']) {
    await search.fill(q)
    assert.deepEqual(await page.locator('button[data-hero]:visible strong').allTextContents(), ['夜衡'])
  }
  for (const lane of [0, 1]) {
    await click(`[data-lane="${lane}"]`)
    assert.ok(await page.isVisible('button[data-hero="7"]'))
  }
  await click('[data-lane="-1"]')
  await search.fill('xyz')
  assert.ok(await page.isVisible('.ds-grid p'))
  await search.clear()
  await click('button[data-hero="5"]')
  await click('[data-details="5"]')
  const details = await page.locator('.spell-list').innerText()
  assert.match(details, /50 → 30 法力/)
  assert.match(details, /60 → 100 法力/)
  assert.match(details, /充能 17 → 13 秒/)
  await click('.dialog [data-action=close]')
  await click('button[data-hero="6"]')
  await page.waitForSelector('#splash img[src="/art/6.webp"]')
  await shot('canglv')
  await click('[data-details="6"]')
  const tide = (await page.locator('.spell-list small').allTextContents()).join('\n')
  assert.deepEqual(await page.locator('.spell-recast b').allTextContents(), ['逐浪', '归元', '缚流'])
  assert.equal(tide.match(/50 能量/g)?.length, 3)
  assert.equal(tide.match(/25 能量/g)?.length, 3)
  assert.doesNotMatch(tide, /法力/)
  await shot('canglv-skills')
  const kick = page.locator('.spell-list > div', { hasText: '翻江' })
  await kick.scrollIntoViewIfNeeded()
  const box = await kick.boundingBox()
  const dialog = await page.locator('.dialog').boundingBox()
  assert.ok(box.y >= dialog.y && box.y + box.height <= dialog.y + dialog.height)
  await click('.dialog [data-action=close]')
  await click('button[data-hero="7"]')
  await page.waitForSelector('#splash img[src="/art/7.webp"]')
  await click('[data-details="7"]')
  const skills = await page.locator('.spell-list b').allTextContents()
  assert.deepEqual(skills.slice(0, 6), ['连星', '星遁', '归轨', '晷界', '引星', '天轨五斩'])
  assert.match(await page.locator('.spell-recast small').innerText(), /Q 三段\s+5 秒内\s+无消耗/)
  const stars = (await page.locator('.spell-list small').allTextContents()).join('\n')
  for (const cd of ['11 → 7', '17 → 13', '13 → 9', '36 → 24']) assert.ok(stars.includes(cd + ' 秒'))
  await click('.dialog [data-action=close]')
  await page.selectOption('.ds-bottom select', '3')
  await click('button[data-hero="1"]')
  await page.waitForSelector('#splash img[src="/art/1.webp"]')
  await shot('pick')
  assert.ok(Number(await page.textContent('[role=timer]')) > 10)
  await click('[data-room=lock]')
  await page.waitForSelector('[data-room=lock]:disabled')
  const remaining = Number(await page.textContent('[role=timer]'))
  assert.ok(remaining > 0 && remaining <= 10)
  assert.ok(await page.isDisabled('[data-hero="0"]'))
  await click('[data-slot="0"]')
  await shot('spells')
  await click('[data-spell="4"]')
  await page.waitForSelector('[data-slot="0"][aria-label*="点燃"]')
  await click('[data-slot="1"]')
  await click('[data-spell="4"]')
  await page.waitForSelector('[data-slot="1"][aria-label*="点燃"]')
  assert.ok(await page.isVisible('[data-slot="0"][aria-label*="治疗术"]'))
  await shot('lock')
  assert.ok(!await page.isVisible('#field'))
  advanceDraft()
  await page.waitForSelector('#field', { timeout: 30000 })
  await page.waitForSelector('[data-skill="5"] img[src*="spell-4"]')
  assert.deepEqual(errors, [])
  console.log('OK: menu, solo room, lane, search, team uniqueness, timer, D/F swap and in-game HUD')
} finally {
  await browser.close()
  server.close()
}
