import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Sound } from '../client/audio.js'
import { Simulation } from '../server/simulation.js'

function practice(t) {
  globalThis.document = { hidden: false }
  t.after(() => { delete globalThis.document })
  const sim = new Simulation([{ hero: 9 }, null, null, null, null, { hero: 3, dummy: true }])
  const sound = new Sound()
  sound.screen('game')
  sound.ctx = { currentTime: 0 }
  const notes = []
  function play(data, frames = 1) {
    sim.input(0, data)
    for (let i = 0; i < frames; i++) {
      sim.tick()
      const { time, units, events } = sim.snapshot(0)
      sound.ctx.currentTime = time
      for (const e of events) {
        sound.voice = (name, pitch, gain, at, pan) => {
          assert.ok([pitch, gain, at, pan].every(Number.isFinite))
          notes.push({ e, name, pitch, gain, at, pan })
        }
        sound.event(e, units.find(u => u.id === 0), units)
      }
    }
  }
  const cast = (skill, frames = 5) => play({ cast: { skill, x: 4, y: 0 } }, frames)
  play({ autoLearn: true, stop: true })
  play({ refill: true })
  Object.assign(sim.heroes[0], { x: 70, y: 75 })
  cast(0)
  return { play, cast, notes }
}

test('both mask changes stay centred on the controlled puppet and recall retains local volume', t => {
  const { play, cast, notes } = practice(t)
  play({ mask: 5 }, 3)
  play({ mask: null }, 3)
  cast(0)
  const masks = notes.filter(n => n.e.kind === 'mask' && n.name === 'thread')
  assert.deepEqual(masks.map(n => n.pan), [0, 0])
  const recall = notes.find(n => n.e.kind === 'cast' && n.e.puppet && n.name === 'wood')
  assert.ok(recall.pan > 0 && recall.gain > 0.2)
})

test('缚魂 plays only the pulses that occur before the puppet is recalled', t => {
  for (const cancel of [false, true]) {
    const { play, cast, notes } = practice(t)
    cast(1)
    cast(1, 9)
    if (cancel) cast(0)
    play({}, 16)
    const start = notes.find(n => n.e.second).at
    const pulses = notes.filter(n => n.e.kind === 'knot')
    assert.deepEqual(pulses.map(n => Math.round((n.at - start) * 1000)), cancel ? [350] : [350, 650, 950])
  }
})
