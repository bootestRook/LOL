// Exercise a renamed copy with no sibling assets, HTTP server or network access.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { copyFile, mkdtemp, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { heroes } from '../shared/data.js'
import { tide } from '../shared/skill-values.js'
import { startSolo } from './draft-test.js'

const dir = await mkdtemp(join(tmpdir(), 'yun-que-'))
const copy = join(dir, '云阙 离线.html')
const url = pathToFileURL(copy).href
const errors = []
let browser
try {
  await copyFile(process.argv[2] ?? 'release/云阙之战.html', copy)
  browser = await launchBrowser()
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 720 } })
  const click = (selector) => page.locator(selector).click()
  const press = (key) => page.keyboard.press(key)
  page.context().on('request', (request) => {
    const resource = request.url()
    if (resource !== url && !/^(blob|data):/.test(resource)) errors.push(resource)
  })
  page.on('websocket', (ws) => errors.push(ws.url()))
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.clock.install()
  await page.goto(url)
  await page.waitForSelector('[data-action=solo]')
  assert.equal(await page.locator('[data-action=create]:visible, [data-action=join]:visible').count(), 0)
  await click('[data-action=atlas]')
  await page.waitForSelector('.atlas-busy[hidden]', { state: 'attached' })
  await press('Escape')
  await click('[data-action=model]')
  for (const i of heroes.keys()) {
    await click(`[data-view="${i}"]`)
    await page.waitForSelector('.show-busy[hidden]', { state: 'attached' })
  }
  await press('Escape')

  async function start(index, name) {
    await startSolo(page, index)
    assert.ok((await page.locator('#heroBrief').getAttribute('aria-label')).includes(name))
    await page.waitForSelector('#shop.available')
    await page.evaluate(() => Promise.all(Array.from(document.images, (img) => img.decode())))
  }
  async function exitMatch() {
    await press('Escape')
    await click('[data-action=exit]')
    await click('#modal .gold')
    await page.waitForSelector('[data-action=solo]')
  }
  await start(1, '绯羽')
  await page.waitForSelector('#matchPointer', { state: 'attached' })
  await press('KeyP')
  await page.locator('.ys-search input').fill('熊罴腰带')
  await page.locator('.yp-stock [data-item="1011"]').dblclick()
  await page.waitForSelector('.yp-bag [data-gear="1028"]')
  assert.equal(await page.textContent('.ys-tree [data-item="1011"] b'), '500')
  await click('.yp-shop [data-op="undo"]')
  await page.waitForSelector('.yp-bag [data-gear]', { state: 'detached' })
  await click('.yp-shop [data-op="close"]')
  console.log('Offline shop: double-click, recipe credit and undo passed.')
  await press('Escape')
  await page.waitForSelector('#modal [data-action=exit]')
  await press('Escape')
  assert.equal(await page.isVisible('#modal'), false)
  assert.equal(await page.evaluate(() => !!document.pointerLockElement || !!document.fullscreenElement), false)
  await page.keyboard.down('Tab')
  await page.waitForSelector('.yp-board')
  assert.equal(await page.locator('.yp-board [data-seat]').count(), 10)
  await page.keyboard.up('Tab')
  await page.waitForSelector('.yp-board', { state: 'hidden' })
  await press('KeyY')
  await page.waitForSelector('#cameraLock[aria-pressed="true"]')
  await press('Control+KeyQ')
  await page.waitForSelector('[data-skill="0"]:not(.untrained)')
  // Walk past the 8.5 m shopping radius, staying clear of the core.
  await page.mouse.click(972, 191, { button: 'right' })
  await page.waitForSelector('#shop:not(.available)')
  await press('KeyD')
  await page.waitForSelector('[data-skill="4"].waiting')
  await exitMatch()
  await start(5, '烛霄')
  await page.waitForSelector('[data-skill="4"]:not(.waiting)')
  await press('Control+KeyE')
  await page.waitForSelector('#charges:text-is("3")')
  await page.mouse.move(715, 330)
  await press('KeyE')
  await page.waitForSelector('#charges:text-is("2")')
  assert.equal(await page.textContent('#stardust b'), '0')
  await page.waitForFunction(() => document.querySelector('#gameTime').textContent !== '00:00')
  await exitMatch()
  await start(7, '夜衡')
  await press('Control+KeyE')
  await page.waitForSelector('[data-skill="1"]:not(.untrained)')
  await press('KeyE')
  await page.waitForSelector('[data-skill="1"].empowered.waiting')
  await page.waitForSelector('#attack.empowered', { state: 'attached' })
  await exitMatch()
  await start(8, '绫鸢')
  // A level-one W creates a double. Its swap is available without investing a point in E.
  await press('Control+KeyW')
  await page.waitForSelector('[data-skill="3"]:not(.untrained)')
  await page.waitForSelector('[data-skill="1"].sealed #charges:text-is("1")')
  await page.locator('[data-skill="1"] img').evaluate(icon => icon.decode())
  await press('KeyW')
  await page.waitForSelector('[data-skill="1"]:not(.sealed):not(.waiting) #charges:text-is("1")')
  await press('KeyE')
  await page.waitForSelector('[data-skill="1"].waiting #charges:text-is("0")')
  await exitMatch()
  await start(6, '沧律')
  await page.waitForSelector('#matchPointer', { state: 'attached' })
  assert.equal(await page.textContent('#mymana b'), '200 / 200')
  await press('Control+KeyW')
  await page.waitForSelector('[data-skill="3"]:not(.untrained)')
  await page.hover('[data-skill="3"]')
  const tip = page.locator('#hud .skill-tip')
  assert.match(await tip.innerText(), /借渡[\s\S]*Shift/)
  const shield = Number(await tip.locator('.skill-shield b').textContent())
  assert.equal(shield, tide.W.shield.base)
  await page.keyboard.down('Shift')
  assert.match(await tip.innerText(), /归元[\s\S]*基础护盾/)
  await page.keyboard.up('Shift')
  await page.keyboard.down('Space')
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.mouse.move(930, 180)
  await press('Alt+KeyW')
  await page.keyboard.up('Space')
  await page.waitForSelector('[data-skill="3"] small:text-is("25")', { state: 'attached' })
  assert.equal(await page.textContent('#myhealth small'), '+' + shield)
  assert.equal(await page.locator('.hud-W .hud-ranks i.on').count(), 1)
  assert.ok(await page.isVisible('#shop.available'))
  await page.locator('[data-skill="3"] img').evaluate((icon) => icon.decode())
  await press('KeyW')
  await page.waitForSelector('[data-skill="3"].waiting')
  assert.equal(await page.textContent('[data-skill="3"] small'), '50')
  assert.deepEqual(errors, [])
  console.log('Offline file OK: standalone assets, atlas, all heroes, 5v5, controls, exit and new match.')
} catch (error) {
  if (errors.length) console.error(errors)
  throw error
} finally {
  await browser?.close()
  await rm(copy, { force: true })
  await rmdir(dir)
}
