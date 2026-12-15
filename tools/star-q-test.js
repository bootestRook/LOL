// Run after npm run build. --stats checks both crossings without rendering.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { destination } from '../shared/aim.js'
import { heroes, skillFor } from '../shared/data.js'
import { blocked, clearLine } from '../shared/map.js'

const output = 'work/star-q-qa'
const fps = 20
const start = { x: 35.23, y: 54.76 }
const shots = new Map([[4, 'before'], [13, 'aim'], [17, 'crossing'], [29, 'camp'], [46, 'river'], [64, 'return']])

function replay() {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 7, bot: false, name: heroes[7].name }
  const sim = new Simulation(seats)
  const [me] = sim.heroes
  const boar = sim.units.find(u => u.kind === 'monster' && u.x === 23.75 && u.y === 56.875)
  Object.assign(me, start, { angle: Math.atan2(boar.y - start.y, boar.x - start.x) })
  sim.gainXp(me, me.nextXp)
  sim.input(me.id, { learn: 0 })
  sim.input(me.id, { learn: 3 })
  assert.ok(!blocked(me.x, me.y, me.r) && sim.visible(0, boar))

  // Angle the second jump upstream so the third cast has a visible return.
  const casts = new Map([[16, boar], [36, { x: 36.75, y: 51.5 }], [54, start]])
  const frames = []
  for (let f = 0; f < 70; f++) {
    const point = casts.get(f)
    const from = { x: me.x, y: me.y }
    let end
    if (point) {
      end = destination(me, skillFor(me, 0), point.x - me.x, point.y - me.y)
      sim.input(me.id, { cast: { skill: 0, ground: { x: point.x, y: point.y } } })
    }
    sim.tick()
    const state = sim.snapshot(0)
    if (point) {
      const event = state.events.find(e => e.kind === 'cast' && e.src === me.id && e.skill === 0)
      assert.ok(event)
      assert.deepEqual({ x: me.x, y: me.y }, end)
      assert.ok(!blocked(me.x, me.y, me.r))
      if (point === start) {
        assert.deepEqual(end, start)
        assert.ok(me.cd[0] && !me.anchor)
      } else {
        assert.ok(!clearLine(from, end, 0), 'Q must cross solid terrain')
        assert.ok(point === boar ? me.x < 31 : me.x > 33)
        assert.deepEqual(me.anchor, start)
      }
      console.log('Q', f / fps, 's', from, '->', end)
    }
    const aim = f >= 8 && f < 16 ? { skill: 0, x: boar.x - me.x, y: boar.y - me.y } : null
    frames.push(JSON.stringify({ state, aim }))
  }
  return frames
}

async function capture(frames) {
  const { outputFiles } = await build({
    stdin: {
      contents: "export { createWorld } from './client/world.js'; export { loadHero } from './client/heroes.js'",
      resolveDir: process.cwd(),
    },
    bundle: true, write: false, format: 'iife', globalName: 'game',
    define: { 'import.meta.offline': 'false' }, target: 'es2022',
  })
  const browser = await launchBrowser()
  const server = createGameServer()
  const images = []
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    const page = await browser.newPage({ viewport: { width: 1280, height: 608 }, deviceScaleFactor: 1.75 })
    const errors = []
    page.on('pageerror', e => errors.push(e.stack))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await page.route(origin + '/', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><canvas id="field"></canvas><canvas id="labels"></canvas>',
    }))
    await page.goto(origin + '/')
    await page.addScriptTag({ content: outputFiles[0].text })
    await page.evaluate(async ({ fps, start }) => {
      await game.loadHero(7)
      const field = document.getElementById('field'), labels = document.getElementById('labels')
      const world = game.createWorld(field, labels, 0, { zoom: 1.24, quality: 1 })
      const canvas = document.createElement('canvas')
      canvas.width = innerWidth
      canvas.height = innerHeight
      const ctx = canvas.getContext('2d', { alpha: false })
      const dt = 1 / fps
      window.paint = json => {
        const { state, aim } = JSON.parse(json)
        state.sampleMs = state.time * 1000
        const t = state.time + dt / 2
        world.receive(state)
        const me = world.prepare(t, dt, start, null, null, { x: 0, y: 0, attack: false })
        world.draw(t, dt, state, me, aim, null, null, null, null)
        // Keep the original camera projection and crop around both landings.
        for (const layer of [field, labels]) {
          const w = layer.width, h = layer.height
          ctx.drawImage(layer, w * .14, h * .23, w * .5, h * .5, 0, 0, canvas.width, canvas.height)
        }
        return canvas.toDataURL('image/jpeg', .99).split(',')[1]
      }
    }, { fps, start })
    await mkdir(output, { recursive: true })
    for (const [f, frame] of frames.entries()) {
      const image = Buffer.from(await page.evaluate(json => window.paint(json), frame), 'base64')
      if (shots.has(f)) await writeFile(output + '/' + shots.get(f) + '.jpg', image)
      images.push(image)
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
    server.close()
  }
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps),
    '-vcodec', 'mjpeg', '-i', 'pipe:0', '-an', '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-crf', '14', '-movflags', '+faststart', output + '/star-q.mp4',
  ], { input: Buffer.concat(images), windowsHide: true })
  console.log('Q replay saved in', output)
}

const frames = replay()
if (!process.argv.includes('--stats')) await capture(frames)
