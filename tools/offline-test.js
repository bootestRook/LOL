// Exercise a renamed copy with no sibling assets, HTTP server or network access.
import assert from 'node:assert/strict'
import { copyFile, mkdtemp, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { heroes } from '../shared/data.js'
import { startSolo } from './draft-test.js'

const dir = await mkdtemp(join(tmpdir(), 'yun-que-'))
const copy = join(dir, '云阙 离线.html')
const url = pathToFileURL(copy).href
const errors = []
let browser
try {
  await copyFile(process.argv[2] ?? 'release/云阙之战.html', copy)
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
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
  await start(1, '绯羽')
  await page.waitForSelector('#matchPointer')
  await page.keyboard.down('Tab')
  await page.waitForSelector('.yp-board')
  assert.equal(await page.locator('.yp-board [data-seat]').count(), 10)
  await page.keyboard.up('Tab')
  await page.waitForSelector('.yp-board', { state: 'hidden' })
  await press('KeyY')
  await page.waitForSelector('#cameraLock[aria-pressed="true"]')
  await press('Alt+KeyQ')
  await page.waitForSelector('[data-skill="0"]:not(.untrained)')
  await page.mouse.click(842, 202, { button: 'right' })
  await page.waitForSelector('#shop:not(.available)')
  await press('KeyD')
  await page.waitForSelector('[data-skill="4"].waiting')
  await press('Escape')
  assert.equal(await page.evaluate(() => !!document.pointerLockElement), true)
  await press('Escape')
  await page.waitForFunction(() => !document.pointerLockElement)
  await press('Escape')
  await click('[data-action=exit]')
  await click('#modal .gold')
  await page.waitForSelector('[data-action=solo]')
  await start(5, '烛霄')
  await page.waitForSelector('[data-skill="4"]:not(.waiting)')
  await press('Alt+KeyE')
  await page.waitForSelector('#charges:text-is("3")')
  await page.mouse.move(715, 330)
  await press('KeyE')
  await page.waitForSelector('#charges:text-is("2")')
  assert.equal(await page.textContent('#stardust b'), '0')
  await page.waitForFunction(() => document.querySelector('#gameTime').textContent !== '00:00')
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
