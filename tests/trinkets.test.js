import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { farLocation, trinkets, ward } from '../shared/vision.js'
import { map } from '../shared/map.js'

function match() {
  const seats = Array(10).fill(null)
  for (const i of [0, 1, 5, 6]) seats[i] = { hero: 6, bot: false }
  const sim = new Simulation(seats)
  const [h, ally, foe, other] = sim.heroes
  const step = (frames = 1) => {
    for (let i = 0; i < frames; i++) sim.tick()
  }
  const view = (team = h.team) => sim.snapshot(team).units.find(u => u.id === h.id)
  return { sim, h, ally, foe, other, step, view }
}

test('a trinket has its own free shop slot, with level and fountain checks on the host', () => {
  const { sim, h, foe, step, view } = match()
  const full = [0, 1, 2, 3, 4, 5]
  Object.assign(h, { items: full.slice(), gold: 0, level: 8 })
  for (const trinket of ['far', '__proto__', 'constructor', 'toString', ['sweep'], {}, null, 1]) {
    sim.input(h.id, { trinket, level: 9 })
    assert.equal(view().trinket, 'ward')
  }
  sim.input(h.id, { trinket: 'sweep' })
  assert.equal(view().trinket, 'sweep')
  assert.equal(view(1).trinket, undefined)
  assert.equal(h.gold, 0)
  assert.deepEqual(h.items, full)
  Object.assign(h, { x: 60, y: 60, level: 9 })
  sim.input(h.id, { trinket: 'far' })
  assert.equal(view().trinket, 'sweep')
  sim.damage(foe, h, h.hp, true)
  sim.input(h.id, { trinket: 'far', ward: { x: 55, y: 54 } })
  assert.equal(view().trinket, 'far')
  step()
  assert.equal(view().wardCd, 0)
  assert.equal(view().far, undefined)
})

test('swaps preserve recharge progress, keep deployed wards and never re-aim an old use', () => {
  const { sim, h, step, view } = match()
  h.level = 9
  const aim = { x: 10, y: 110 }
  sim.input(h.id, { ward: aim })
  sim.input(h.id, { trinket: 'sweep' })
  step()
  assert.equal(h.sweep, 0)
  assert.equal(h.wardCd, 0)
  sim.input(h.id, { trinket: 'ward' })
  sim.input(h.id, { ward: aim })
  step()
  const deployed = h.ward
  assert.ok(deployed)
  h.wardCd = ward.cooldown / 2
  for (const trinket of ['sweep', 'far', 'ward', 'far']) {
    sim.input(h.id, { trinket, wardCd: 0, ward: aim })
    assert.equal(view().wardCd, trinkets[trinket].cooldown / 2)
  }
  step()
  assert.equal(h.ward, deployed)
  assert.equal(view().far, undefined)
  assert.equal(view().wardCd, 49.95)
})

test('sweep follows its caster, removes only nearby enemy wards and keeps the event private', () => {
  const { sim, h, ally, foe, other, step, view } = match()
  sim.input(h.id, { trinket: 'sweep' })
  Object.assign(h, { x: 60, y: 60 })
  Object.assign(ally, { x: 58, y: 61 })
  Object.assign(foe, { x: 62, y: 60 })
  Object.assign(other, { x: 67, y: 61 })
  const point = { x: 66, y: 60 }
  sim.input(foe.id, { ward: point })
  sim.input(ally.id, { ward: point })
  sim.input(other.id, { ward: { x: 67, y: 60 } })
  sim.input(h.id, { ward: { x: 100, y: 90 } })
  step()
  assert.equal(view().sweep, 6)
  assert.equal(view().wardCd, trinkets.sweep.cooldown)
  assert.equal(view(1).sweep, undefined)
  assert.equal(foe.ward, null)
  assert.ok(ally.ward && other.ward)
  const events = team => sim.snapshot(team).events.filter(e => e.kind === 'sweep')
  assert.deepEqual(events(0).map(({ src, x, y }) => ({ src, x, y })), [{ src: h.id, ...point }])
  assert.deepEqual(events(1), [])
  sim.input(h.id, { x: 1 })
  step(6)
  assert.equal(other.ward, null)
  assert.ok(ally.ward)
  sim.input(h.id, { stop: true })
  step(114)
  assert.equal(view().sweep, undefined)
  assert.ok(ally.ward)
})

test('far sight crosses brush and terrain, uses the preview cap and expires after four seconds', () => {
  const { sim, h, foe, step, view } = match()
  h.level = 9
  sim.input(h.id, { trinket: 'far' })
  Object.assign(h, { x: 55, y: 79 })
  Object.assign(foe, { x: 55, y: 54 })
  const aim = { x: 55, y: 51 }
  assert.deepEqual(farLocation(h, { x: 55, y: 0 }), { x: 55, y: 47 })
  const spawn = map.spawns[0]
  assert.deepEqual(farLocation(spawn, { x: -10, y: spawn.y }), { x: 0, y: spawn.y })
  assert.equal(sim.visible(h.team, foe), false)
  sim.input(h.id, { ward: aim })
  step()
  assert.deepEqual(view().far, { ...aim, remaining: 4 })
  assert.equal(view(1).far, undefined)
  assert.equal(sim.visible(h.team, foe), true)
  assert.deepEqual(sim.snapshot(h.team).reveals, [{ ...aim, radius: 5 }])
  assert.deepEqual(sim.snapshot(foe.team).reveals, [])
  assert.deepEqual(sim.snapshot(h.team).wards, [])
  step(79)
  assert.equal(view().far.remaining, 0.05)
  step()
  assert.equal(view().far, undefined)
  assert.equal(sim.visible(h.team, foe), false)
  assert.deepEqual(sim.snapshot(h.team).reveals, [])
})

test('only the real ward accepts a same-step W lock, including after changing back', () => {
  for (const trinket of ['sweep', 'far', 'ward']) {
    const { sim, h, step } = match()
    h.level = 9
    h.ranks[3] = 1
    sim.input(h.id, { trinket: 'far' })
    sim.input(h.id, { trinket })
    Object.assign(h, { x: 60, y: 60 })
    const ground = { x: 64, y: 60 }
    sim.input(h.id, { ward: ground })
    sim.input(h.id, { cast: { skill: 3, target: -1 - h.id, ground } })
    step()
    assert.equal(!!h._dash, trinket === 'ward')
    assert.equal(!!h.ward, trinket === 'ward')
    assert.equal(h.wardCd, trinkets[trinket].cooldown)
  }
})

test('W can still jump to allied wards with a different trinket, but stops if swept mid-dash', () => {
  const { sim, h, ally, foe, step } = match()
  sim.input(h.id, { trinket: 'sweep' })
  sim.input(foe.id, { trinket: 'sweep' })
  h.ranks[3] = 1
  Object.assign(h, { x: 60, y: 60 })
  Object.assign(ally, { x: 64, y: 62 })
  Object.assign(foe, { x: 68, y: 60 })
  const ground = { x: 65, y: 60 }
  sim.input(ally.id, { ward: ground })
  step()
  sim.input(h.id, { cast: { skill: 3, target: -1 - ally.id, ground } })
  step()
  assert.ok(h._dash)
  sim.input(foe.id, { ward: ground })
  step()
  assert.equal(ally.ward, null)
  step(8)
  assert.ok(h.x > 60 && h.x < ground.x)
  assert.equal(h._dash, null)
  assert.equal(h.shield, 0)
})
