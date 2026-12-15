// Run after npm run build. --stats checks the replay without starting a browser.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { heroes } from '../shared/data.js'

const output = 'work/star-w-qa'
const fps = 20
const shots = new Map([[6, 'inside'], [20, 'edge'], [30, 'slow'], [41, 'recovered']])

function replay() {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 7, bot: false }
  seats[5] = { hero: 3, bot: false }
  const sim = new Simulation(seats)
  sim.time = 3
  const [me, foe] = sim.heroes
  for (const h of sim.heroes) h.name = heroes[h.type].name
  Object.assign(me, { x: 62, y: 63, angle: 0 })
  Object.assign(foe, { x: 64.1, y: 63.1, angle: Math.PI })
  sim.input(me.id, { learn: 3 })

  const frames = [], hits = []
  let edgeX
  for (let f = 0; f < 2.5 * fps; f++) {
    if (f === 5) sim.input(me.id, { cast: { skill: 3, x: 0, y: 0 } })
    if (f === 17) sim.input(foe.id, { x: 1, y: 0.15, attack: false })
    sim.tick()
    const state = sim.snapshot(0)
    for (const event of state.events) {
      if (event.kind === 'damage' && event.src === me.id && event.target === foe.id) {
        assert.equal(event.skill, 3)
        assert.ok(event.value > 0)
        hits.push(f)
      }
    }
    const target = state.units.find(u => u.id === foe.id)
    const remaining = f >= 19 && f < 19 + fps ? (19 + fps - f) / fps : undefined
    assert.equal(target.ringSlow, remaining, 'W slow timer at frame ' + f)
    assert.equal(foe._slow, remaining ? 0.9 : 0)
    if (f === 6) assert.ok(me.untargetable)
    if (f === 20) edgeX = foe.x
    if (f === 30) assert.ok(foe.x > edgeX)
    if (f === 41) assert.ok(target.buffs.fracture && me.field)
    if (shots.has(f)) console.log(shots.get(f), f / fps, 's', { x: target.x, ringSlow: target.ringSlow })
    // Freeze each network sample before ticking again.
    frames.push(JSON.stringify(state))
  }
  assert.deepEqual(hits, [5, 19])
  assert.equal(me.stars, 2)
  return frames
}

async function capture(frames) {
  // Only load the match renderer and models. No desktop input or lobby automation.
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
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
    const errors = []
    page.on('pageerror', e => errors.push(e.stack))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await page.route(origin + '/', route => route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><canvas id="field"></canvas><canvas id="labels"></canvas>',
    }))
    await page.goto(origin + '/')
    await page.addScriptTag({ content: outputFiles[0].text })
    await page.evaluate(async fps => {
      await Promise.all([game.loadHero(7), game.loadHero(3)])
      const field = document.getElementById('field'), labels = document.getElementById('labels')
      const world = game.createWorld(field, labels, 0, { zoom: 0.74, quality: 1.5 })
      const canvas = document.createElement('canvas')
      canvas.width = innerWidth
      canvas.height = innerHeight
      const ctx = canvas.getContext('2d', { alpha: false })
      ctx.imageSmoothingQuality = 'high'
      const focus = { x: 62.85, y: 62.05 }
      const dt = 1 / fps
      window.paint = json => {
        const state = JSON.parse(json)
        state.sampleMs = state.time * 1000
        const t = state.time + dt / 2
        world.receive(state)
        const me = world.prepare(t, dt, focus, null, null, { x: 0, y: 0, attack: false })
        world.draw(t, dt, state, me, null, null, null, null, null)
        for (const layer of [field, labels]) {
          // Crop both layers equally around the W field and the moving target.
          const w = layer.width, h = layer.height
          ctx.drawImage(layer, w * 0.12, h * 0.12, w * 0.76, h * 0.76, 0, 0, canvas.width, canvas.height)
        }
        return canvas.toDataURL('image/jpeg', 0.99).split(',')[1]
      }
    }, fps)
    await mkdir(output, { recursive: true })
    for (const [f, state] of frames.entries()) {
      const encoded = await page.evaluate(json => window.paint(json), state)
      const image = Buffer.from(encoded, 'base64')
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
    '-c:v', 'libx264', '-crf', '14', '-movflags', '+faststart', output + '/star-w.mp4',
  ], { input: Buffer.concat(images), windowsHide: true })
  console.log('W replay saved in', output)
}

const frames = replay()
if (!process.argv.includes('--stats')) await capture(frames)
