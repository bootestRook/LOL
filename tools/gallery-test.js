// Run against the local build. This page uses the same character and terrain data as a match.
import { launchBrowser } from './testing/browser.js'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createGameServer } from '../server/index.js'
import { heroes } from '../shared/data.js'

const server = createGameServer()
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const out = 'work/gallery'
await mkdir(out, { recursive: true })
const browser = await launchBrowser()
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  p.setDefaultTimeout(45000)
  const errors = []
  const models = new Set()
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push('HTTP ' + r.url())
    if (r.ok() && r.url().includes('/heroes/')) models.add(r.url())
  })
  p.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e)
  })
  p.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text())
    }
  })
  const shot = async (name) => p.screenshot({ path: out + '/' + name + '.jpg', quality: 94 })
  const click = (s) => p.locator(s).click()
  const frames = async (n = 2) =>
    p.evaluate(
      (n) =>
        new Promise((done) => {
          function f() {
            if (--n <= 0) done()
            else requestAnimationFrame(f)
          }
          requestAnimationFrame(f)
        }),
      n,
    )
  await p.goto(url)
  await p.waitForTimeout(1100)
  await shot('home')
  await click('[data-action=atlas]')
  await p.waitForSelector('.atlas-busy[hidden]', { state: 'attached' })
  await frames(4)
  await shot('atlas')
  for (const index of [3, 5, 4, 2, 6, 7, 1]) {
    await click('[data-region="' + index + '"]')
    await p.waitForTimeout(750)
    await frames(5)
    await shot('region' + index)
  }
  await p.mouse.move(650, 330)
  await p.mouse.down({ button: 'right' })
  await p.mouse.move(810, 275, { steps: 5 })
  await p.mouse.up({ button: 'right' })
  await frames(3)
  await shot('orbit')
  await click('[data-camera=tilt]')
  await p.mouse.move(720, 450)
  await p.mouse.wheel(0, -330)
  await p.mouse.down()
  await p.mouse.move(860, 400, { steps: 4 })
  await p.mouse.up()
  await p.keyboard.press('Escape')
  await click('[data-action=model]')
  for (const i of heroes.keys()) {
    if (i) await click('[data-view="' + i + '"]')
    await p.waitForSelector('.show-busy[hidden]', { state: 'attached' })
    await p.waitForTimeout(510)
    await frames(4)
    await shot('hero' + i)
    await click('[data-viewmode=zoom]')
    await p.waitForTimeout(640)
    await frames(4)
    await shot('face' + i)
    await click('[data-viewmode=reset]')
    await click('[data-pose="1"]')
    await frames(4)
    await p.mouse.move(950, 430)
    await p.mouse.down()
    await p.mouse.move(1212, 430, { steps: 4 })
    await p.mouse.up()
    await frames(4)
    await shot('run' + i)
    await click('[data-viewmode=reset]')
    await click('[data-pose="6"]')
    await p.waitForTimeout(365)
    await shot('ult' + i)
    if (i === 7) {
      const back = p.locator('.pose-recast[aria-label="归轨"]')
      assert.equal(await back.textContent(), 'Q3')
      await back.click()
      await frames(3)
      await shot('return7')
    }
    if (i === 8) {
      const swap = p.locator('.pose-recast')
      assert.equal(await swap.textContent(), 'R2')
      assert.equal(await swap.getAttribute('aria-label'), heroes[i].skills[2].recast.name)
      await swap.click()
      await frames(3)
      await shot('swap8')
    }
    if (heroes[i].puppetSkills) {
      await click('[data-hero-form="puppet"]')
      await p.waitForSelector('.show-busy[hidden]', { state: 'attached' })
      assert.deepEqual(await p.locator('.pose-spell b').allTextContents(), ['Q', 'W', 'E', 'E2', 'R'])
      assert.equal(await p.locator('.pose-recast').getAttribute('aria-label'), heroes[i].puppetSkills[1].recast.name)
      await click('.pose-recast')
      await frames(3)
      await shot('puppet' + i)
      await click('[data-hero-form="body"]')
      await p.waitForSelector('.show-busy[hidden]', { state: 'attached' })
      assert.deepEqual(await p.locator('.pose-spell b').allTextContents(), ['Q', 'W', 'E', 'R'])
    }
  }
  assert.equal(models.size, heroes.length)
  await click('[data-action=close]')
  await p.setViewportSize({ width: 844, height: 390 })
  await frames()
  await shot('landscape')
  await click('[data-action=model]')
  await p.waitForSelector('.show-busy[hidden]', { state: 'attached' })
  await frames(4)
  await shot('model-small')
  await p.setViewportSize({ width: 390, height: 844 })
  await frames(4)
  await shot('model-portrait')
  await click('[data-action=close]')
  await p.waitForTimeout(680)
  await shot('portrait')
  await p.goto(url + '/?test=atlas#atlas')
  await p.waitForSelector('.atlas-busy[hidden]', { state: 'attached' })
  await p.keyboard.press('Escape')
  await p.goto(url + '/?test=heroes#heroes')
  await p.waitForSelector('.show-busy[hidden]', { state: 'attached' })
  await p.evaluate(() => {
    for (const i of [1, 3, 1, 2, 0]) document.querySelector('[data-view="' + i + '"]').click()
  })
  await p.waitForSelector('.show-busy[hidden]', { state: 'attached' })
  assert.equal(await p.locator('.show-title h2').textContent(), '霁锋')
  await p.keyboard.press('Escape')
  await p.waitForSelector('[data-action=solo]')
  assert.deepEqual(errors, [])
  console.log('Atlas, 7 viewpoints, all heroes, zoom, rotation, motion and layout OK')
} finally {
  await browser.close()
  server.close()
}
