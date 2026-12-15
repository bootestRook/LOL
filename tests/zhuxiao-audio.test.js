import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Sound } from '../client/audio.js'
import { Simulation } from '../server/simulation.js'
import { castTime } from '../shared/data.js'

function record(t) {
  globalThis.document = { hidden: false }
  t.after(() => { delete globalThis.document })
  const sound = new Sound()
  sound.screen('game')
  sound.ctx = { currentTime: 0 }
  const notes = []
  sound.voice = (name, pitch, gain, at, pan) => {
    assert.ok([pitch, gain, at, pan].every(Number.isFinite))
    notes.push({ name, pitch, gain, at, pan })
  }
  const me = { id: 0, type: 5, team: 0, x: 60, y: 60 }
  function play(time, event) {
    sound.ctx.currentTime = time
    sound.event({ src: me.id, type: me.type, x: me.x, y: me.y, ...event }, me, [me])
  }
  return { play, notes, sound }
}

test('飞星 plays the release and contact on their server frames, both silent on cancellation', t => {
  const { play, notes } = record(t)
  for (const cancel of [true, false]) {
    notes.length = 0
    const seats = Array(10).fill(null)
    seats[0] = { hero: 5, bot: false }
    seats[5] = { hero: 0, bot: false }
    const sim = new Simulation(seats)
    const [me, target] = sim.heroes
    Object.assign(me, { x: 60, y: 60 })
    Object.assign(target, { x: 64, y: 60 })
    sim.input(me.id, { learn: 0 })
    sim.input(me.id, { cast: { skill: 0, x: 4, y: 0, target: target.id } })
    for (let i = 0; i < 13; i++) {
      if (cancel && i === 2) target.x = 90
      sim.tick()
      for (const e of sim.snapshot(0).events) play(sim.time, e)
    }
    const shots = notes.filter(n => n.name === 'flare')
    const hits = notes.filter(n => n.name === 'thump')
    assert.equal(shots.length, cancel ? 0 : 1)
    assert.equal(hits.length, shots.length)
    if (!cancel) {
      assert.equal(shots[0].at, 0.05 + castTime(5, 0))
      assert.ok(hits[0].at > shots[0].at && hits[0].pan > shots[0].pan)
    }
  }
})

test('连灯 separates placement, tap, denial and successive blasts without stacking branches', t => {
  const { play, notes } = record(t)
  play(0, { kind: 'cast', skill: 1, tx: 55 })
  assert.ok(notes.length && notes.every(n => n.pan < 0))
  play(0.5, { kind: 'lampHit', hp: 1 })
  assert.equal(notes.at(-1).name, 'brass')
  play(1, { kind: 'lampHit', hp: 0 })
  assert.ok(notes.every(n => n.name !== 'cinder'))
  play(2, { kind: 'burst', hop: 0 })
  play(2.35, { kind: 'burst', hop: 1 })
  play(2.35, { kind: 'burst', hop: 1 })
  const blasts = notes.filter(n => n.name === 'cinder')
  assert.deepEqual(blasts.map(n => n.at), [2, 2.35])
  assert.notEqual(blasts[0].pitch, blasts[1].pitch)
})

test('万灯落 follows three beats and 淬火 ticks stay quieter than ignition', t => {
  const { play, notes, sound } = record(t)
  play(0, { kind: 'rain' })
  assert.deepEqual(notes.filter(n => n.name === 'cinder').map(n => n.at), [0, 0.25, 0.5])
  play(1, { kind: 'burn' })
  const initial = notes.at(-1)
  play(1.25, { kind: 'damage', skill: -1 })
  assert.ok(notes.at(-1).gain < initial.gain)
  const count = notes.length
  sound.sfx = 0
  play(2, { kind: 'rain' })
  assert.equal(notes.length, count)
})

test('醒神露 chimes at the end of its windup without doubling the heal sound', t => {
  const { play, notes } = record(t)
  play(0, { kind: 'cast', skill: 3 })
  const n = notes.length
  const release = castTime(5, 3)
  assert.equal(notes.at(-1).at, release)
  play(release, { kind: 'heal', target: 0, value: 90 })
  assert.equal(notes.length, n)
})
