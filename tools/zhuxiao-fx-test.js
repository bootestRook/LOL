// npm run build, then npm test -- tools/zhuxiao-fx-test.js [--stats | --video]
// The simulation drives the match renderer and audio mixer without desktop input.
import { launchBrowser } from './testing/browser.js'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { createGameServer } from '../server/index.js'
import { Simulation } from '../server/simulation.js'
import { heroes } from '../shared/data.js'

const output = 'work/zhuxiao-fx'
const fps = 20 // Simulation snapshots per second
const videoFps = 60
const video = process.argv.includes('--video')
const shots = new Map([
  [7, 'e-place'], [15, 'e-preview'], [37, 'e-links'], [39, 'q-aim'], [43, 'q-windup'],
  [102, 'w-cleanse'], [149, 'r-windup'],
])

function replay() {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 5, bot: false, name: heroes[5].name }
  seats[5] = { hero: 3, bot: false, name: heroes[3].name }
  const sim = new Simulation(seats)
  const [me, foe] = sim.heroes
  for (const h of sim.heroes) while (h.level < 13) sim.gainXp(h, h.nextXp)
  Object.assign(me, { x: 75, y: 75, angle: 0, upgrades: [true, false, false] })
  Object.assign(foe, { x: 81.8, y: 74.2, angle: Math.PI })
  const send = cmd => sim.input(me.id, cmd)
  for (const learn of [1, 0, 3, 0, 0, 2, 0, 1, 0, 1, 2, 1, 1]) send({ learn })
  const lamps = () => sim.units.filter(u => u.kind === 'keg')
  const ground = (skill, x, y) => ({ skill, x: x - me.x, y: y - me.y, ground: { x, y } })
  const pick = u => ({ skill: 0, x: u.x - me.x, y: u.y - me.y, target: u.id })
  const points = [[78.8, 77.2], [80.8, 73.1], [75.9, 71.1]]
  const frames = [], bursts = [], hits = []
  let first, hp
  for (let f = 0; f < 205; f++) {
    let aim
    for (const [i, point] of points.entries()) {
      const place = 5 + i * 12
      if (f >= place - 5 && f < place) aim = ground(1, ...point)
      if (f === place) send({ cast: ground(1, ...point) })
    }
    if (f === 38) {
      assert.equal(lamps().length, 3)
      first = lamps()[0]
      assert.equal(first.hp, 1)
    }
    if (f === 38 || f === 39) aim = pick(first)
    if (f === 40) send({ cast: pick(first) })
    if (f === 73) {
      assert.equal(lamps().length, 0)
      assert.equal(bursts.length, 3)
      assert.ok(foe.hp < foe.maxHp)
      send({ x: 1, y: 0, target: foe.id, attack: true })
    }
    if (f === 96) {
      me.hp = hp = Math.round(me.maxHp * 0.55)
      me._combat = sim.time
      sim.stun(me, 2)
      sim.slow(me, 0.5, 2)
      send({ cast: { skill: 3, x: 0, y: 0 } })
    }
    if (f === 109) {
      assert.ok(me.hp > hp && !me.stun && !me._slow)
      send({ x: -1, y: 0, attack: false })
    }
    if (f === 120) send({ stop: true })
    if (f === 132) send({ cast: pick(foe) })
    if (f === 147) send({ cast: ground(2, foe.x, foe.y) })
    sim.tick()
    const state = sim.snapshot(0)
    for (const e of state.events) {
      if (e.src !== me.id) continue
      if (e.kind === 'shot') {
        const lamp = e.target === first.id
        shots.set(f + Math.floor(e.flight * fps / 2), lamp ? 'q-flight' : 'q-direct')
        if (!lamp) shots.set(f + Math.round(e.flight * fps) + 1, 'q-hit')
        hits.push(e.target)
      }
      if (e.kind === 'burst') {
        bursts.push(f)
        shots.set(f + 2, 'burst-' + bursts.length)
        if (bursts.length === 1) shots.set(f + 5, 'fuse')
      }
      if (e.kind === 'burn') {
        send({ stop: true })
        shots.set(f + 1, 'passive')
        shots.set(f + 5, 'burn')
      }
      if (e.kind === 'heal') shots.set(f + 4, 'w-heal')
      if (e.kind === 'rain' && f < 170) shots.set(f + 3, 'r-rain')
      if (e.kind === 'sun') shots.set(f + 1, 'r-sun')
    }
    frames.push(JSON.stringify({ state, aim }))
  }
  assert.deepEqual(hits, [first.id, foe.id])
  for (const shot of ['passive', 'w-heal', 'r-rain', 'r-sun']) assert.ok([...shots.values()].includes(shot), shot)
  console.log('Three lanterns, two Q shots, passive, dispel and upgraded rain OK. Burst frames:', bursts)
  return frames
}

// Suspend the offline mixer at event times. It never opens a playback device.
async function mixAudio({ frames, fps }) {
  const ctx = new OfflineAudioContext(2, 48000 * frames.length / fps, 48000)
  const sound = new game.Sound()
  sound.setVolume(.72, 0)
  sound.screen('game')
  const Audio = window.AudioContext
  window.AudioContext = function () { return ctx }
  sound.unlock()
  window.AudioContext = Audio
  const events = []
  for (const [f, json] of frames.entries()) {
    const { state } = JSON.parse(json)
    if (state.events.length) events.push({ state, pause: ctx.suspend(f / fps) })
  }
  const done = ctx.startRendering()
  for (const { state, pause } of events) {
    await pause
    const me = state.units.find(u => u.id === 0)
    for (const e of state.events) sound.event(e, me, state.units)
    await ctx.resume()
  }
  const audio = await done
  const raw = new Int16Array(audio.length * 2)
  for (let ch = 0; ch < 2; ch++) {
    const samples = audio.getChannelData(ch)
    for (let i = 0; i < audio.length; i++)
      raw[2 * i + ch] = Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767)
  }
  const bytes = new Uint8Array(raw.buffer)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(binary)
}

async function capture(frames) {
  const { outputFiles } = await build({
    stdin: {
      contents: `
        export { createWorld } from './client/world.js'
        export { loadHero } from './client/heroes.js'
        export { Sound } from './client/audio.js'
      `,
      resolveDir: process.cwd(),
    },
    bundle: true, write: false, format: 'iife', globalName: 'game',
    define: { 'import.meta.offline': 'false' }, target: 'es2022',
  })
  await mkdir(output, { recursive: true })
  const browser = await launchBrowser()
  const server = createGameServer()
  const images = []
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const origin = 'http://127.0.0.1:' + server.address().port
    for (const touch of [false, true]) {
      const viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 }
      const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch })
      const errors = []
      page.on('pageerror', e => errors.push(e.stack))
      page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
      await page.route(origin + '/', route => route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
          <link rel="icon" href="data:,"><style>canvas{position:absolute;inset:0;width:100%;height:100%}</style>
          <canvas id="field"></canvas><canvas id="labels"></canvas>`,
      }))
      await page.goto(origin + '/')
      await page.addScriptTag({ content: outputFiles[0].text })
      await page.evaluate(async ({ fps, steps }) => {
        await Promise.all([game.loadHero(5), game.loadHero(3)])
        const field = document.getElementById('field'), labels = document.getElementById('labels')
        const world = game.createWorld(field, labels, 0, { zoom: 0.6, quality: 1.3 })
        const canvas = document.createElement('canvas')
        canvas.width = innerWidth
        canvas.height = innerHeight
        const ctx = canvas.getContext('2d', { alpha: false })
        ctx.imageSmoothingQuality = 'high'
        const focus = { x: 78.7, y: 74.3 }
        window.paint = ({ json, draw, save }) => {
          const { state, aim } = JSON.parse(json)
          state.sampleMs = state.time * 1000
          world.receive(state)
          if (!draw) return
          const frames = [], dt = 1 / (fps * steps)
          for (let i = 0; i < steps; i++) {
            const t = state.time + (i + .5) * dt
            const me = world.prepare(t, dt, focus, null, null, { x: 0, y: 0, attack: false })
            world.draw(t, dt, state, me, aim, null, null, null, null)
            if (!save) continue
            for (const layer of [field, labels]) ctx.drawImage(layer, 0, 0, canvas.width, canvas.height)
            frames.push(canvas.toDataURL('image/jpeg', 0.97).split(',')[1])
          }
          return frames
        }
      }, { fps, steps: video && !touch ? videoFps / fps : 1 })
      assert.deepEqual(await page.evaluate(() => ({ width: innerWidth, height: innerHeight })), viewport)
      const take = f => shots.has(f) && (!touch || ['e-links', 'q-flight', 'burst-2', 'r-rain'].includes(shots.get(f)))
      for (const [f, json] of frames.entries()) {
        const save = take(f) || (video && !touch)
        const encoded = await page.evaluate(args => window.paint(args), { json, draw: save || take(f + 1), save })
        if (!save) continue
        const samples = encoded.map(frame => Buffer.from(frame, 'base64'))
        if (take(f)) await writeFile(output + '/' + (touch ? 'touch-' : '') + shots.get(f) + '.jpg', samples[Math.floor(samples.length / 2)])
        if (video && !touch) images.push(...samples)
      }
      if (video && !touch) {
        const pcm = Buffer.from(await page.evaluate(mixAudio, { frames, fps }), 'base64')
        assert.ok(pcm.some(v => v), 'game sound is silent')
        execFileSync('ffmpeg', [
          '-v', 'error', '-y', '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', 'pipe:0',
          '-c:a', 'aac', '-b:a', '192k', output + '/zhuxiao.m4a',
        ], { input: pcm, windowsHide: true })
      }
      assert.deepEqual(errors, [])
      await page.close()
    }
  } finally {
    await browser.close()
    server.close()
  }
  if (video) execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(videoFps),
    '-vcodec', 'mjpeg', '-i', 'pipe:0', '-i', output + '/zhuxiao.m4a', '-c:a', 'copy',
    '-vf', 'scale=in_range=full:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-threads', '4', '-crf', '14', '-movflags', '+faststart', output + '/zhuxiao.mp4',
  ], { input: Buffer.concat(images), windowsHide: true })
  console.log('Desktop and touch replay saved in', output)
}

const frames = replay()
if (!process.argv.includes('--stats')) await capture(frames)
