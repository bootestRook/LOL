// Run after npm run build. Only this server starts with the two teams in mid lane.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createGameServer } from '../server/index.js'
import { startSolo } from './draft-test.js'
import { Simulation } from '../server/simulation.js'
import { heroes } from '../shared/data.js'

const output = 'work/announcer-qa'
await mkdir(output, { recursive: true })
const { snapshot } = Simulation.prototype
let sim
Simulation.prototype.snapshot = function (team) {
  sim = this
  this.snapshot = snapshot
  for (const hero of this.heroes) this.setBot(hero.id, false)
  Object.assign(this.heroes[0], { x: 59, y: 61 })
  Object.assign(this.heroes[1], { x: 53, y: 65 })
  Object.assign(this.heroes[2], { x: 54, y: 59 })
  Object.assign(this.heroes[5], { x: 63, y: 60 })
  Object.assign(this.heroes[7], { x: 66, y: 56 })
  return snapshot.call(this, team)
}

// Resolve a burst inside a single tick so the next snapshot carries the events exactly once.
function kill(source, ...targets) {
  sim.after(0, () => {
    for (const target of targets) sim.damage(sim.heroes[source], sim.heroes[target], sim.heroes[target].hp)
  })
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
const server = createGameServer()
async function check(mobile) {
  const page = await browser.newPage({
    isMobile: mobile,
    hasTouch: mobile,
    viewport: mobile ? { width: 844, height: 390 } : { width: 1280, height: 720 },
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // Synth instruments use createBuffer. Only the actual spoken lines use decodeAudioData.
  await page.addInitScript(() => {
    const decoded = new Set()
    const { decodeAudioData } = AudioContext.prototype
    const { start } = AudioBufferSourceNode.prototype
    window.lines = []
    AudioContext.prototype.decodeAudioData = async function (bytes) {
      const clip = await decodeAudioData.call(this, bytes)
      decoded.add(clip)
      return clip
    }
    AudioBufferSourceNode.prototype.start = function (at) {
      if (decoded.has(this.buffer)) {
        const end = at + this.buffer.duration / this.playbackRate.value
        window.lines.push({ at, end })
      }
      return start.call(this, at)
    }
  })
  page.on('console', (msg) => {
    if (msg.text().includes('播报加载失败')) errors.push(msg.text())
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  await startSolo(page)
  if (!mobile) await page.mouse.move(685, 382)
  await page.waitForSelector('#alert', { state: 'hidden' })

  const side = mobile ? 'foe' : 'ally'
  async function capture(cue, title, label = cue) {
    const banner = page.locator(`#killBanner .${side}[data-cue="${cue}"]`)
    await banner.waitFor({ timeout: 8000 })
    assert.equal(await banner.locator('strong').textContent(), title)
    if (cue === 'first') {
      const foe = heroes[sim.heroes[5].type].name
      assert.deepEqual(await banner.locator('b').allTextContents(), mobile ? [foe, '你'] : ['你', foe])
      assert.equal(await banner.locator('img').count(), 2)
      assert.equal(await banner.evaluate((el) => getComputedStyle(el).pointerEvents), 'none')
      assert.equal(await page.locator(`#feed .${side}`).count(), 1)
    }
    await page.waitForTimeout(420)
    await page.screenshot({ path: `${output}/${label}.jpg`, quality: 95 })
  }
  if (mobile) kill(5, 0)
  else kill(0, 5)
  await capture('first', '第一滴血', mobile ? 'mobile' : 'desktop')
  if (!mobile) {
    kill(0, 6, 7, 8, 9)
    await capture('penta', '五杀')
    await capture('ace', '敌方团灭')
  }
  await page.waitForSelector('#killBanner:empty', { state: 'attached', timeout: 6000 })
  const lines = await page.evaluate(() => window.lines)
  assert.equal(lines.length, mobile ? 1 : 3)
  for (let i = 1; i < lines.length; i++) assert.ok(lines[i].at >= lines[i - 1].end)
  assert.deepEqual(errors, [])
  await page.close()
}

try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  await check(false)
  await check(true)
  console.log('Desktop and touch first blood, kill feed, pentakill, ace and banner cleanup OK.')
} finally {
  await browser.close()
  server.close()
}
