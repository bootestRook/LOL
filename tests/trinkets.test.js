import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { friendlyWard, hitWard, itemWards, placeWard, refillTrinket, wardTarget } from '../server/items/vision.js'
import { farLocation, trinkets, sweepRadius, ward } from '../shared/vision.js'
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
  const full = [1001, 1027, 1033, 1036, 1042, 1052]
  Object.assign(h, { items: full.slice(), stacks: full.map(() => 1), gold: 0, level: 8 })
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
  for (const hero of sim.heroes) hero.level = 18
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
  h.wardRecharge = h.wardCooldown / 2
  for (const trinket of ['sweep', 'far', 'ward', 'far']) {
    sim.input(h.id, { trinket, wardCd: 0, ward: aim })
    assert.equal(view().wardCd, trinkets[trinket].endCooldown / 2)
    assert.equal(view().wardCharges, 0)
  }
  step()
  assert.equal(h.ward, deployed)
  assert.equal(view().far, undefined)
  assert.equal(view().wardCd, 49.45)
})

test('sweep follows its caster, reveals and disables nearby enemy wards and then wears off', () => {
  const { sim, h, ally, foe, other, step, view } = match()
  sim.input(h.id, { trinket: 'sweep' })
  Object.assign(h, { x: 60, y: 60 })
  Object.assign(ally, { x: 58, y: 61 })
  Object.assign(foe, { x: 62, y: 60 })
  Object.assign(other, { x: 67, y: 61 })
  const point = { x: 64, y: 60 }
  sim.input(foe.id, { ward: point })
  sim.input(ally.id, { ward: point })
  sim.input(other.id, { ward: { x: 67, y: 60 } })
  sim.input(h.id, { ward: { x: 100, y: 90 } })
  step()
  assert.equal(view().sweep, 8)
  assert.equal(view().wardCd, trinkets.sweep.cooldown - 0.05)
  assert.equal(view(1).sweep, undefined)
  assert.ok(foe.ward.disabled)
  assert.ok(!ally.ward.disabled && !other.ward.disabled)
  step(21)
  const exposed = () => sim.snapshot(h.team).wards.filter(w => w.enemy)
  assert.deepEqual(exposed().map(w => w.id), [-1 - foe.id])
  h.x = 64
  step()
  assert.ok(other.ward.disabled)
  assert.equal(exposed().length, 2)
  step(138)
  assert.equal(view().sweep, undefined)
  assert.equal(exposed().length, 0)
  assert.ok(foe.ward.disabled)
  step(40)
  assert.ok(!foe.ward.disabled && !other.ward.disabled)
  assert.equal(sweepRadius(1), 4.8)
  assert.equal(sweepRadius(18), 6)
})

test('far sight illuminates for two seconds and leaves a lamp which expires three seconds after detection', () => {
  const { sim, h, foe, step, view } = match()
  h.level = 9
  sim.input(h.id, { trinket: 'far' })
  Object.assign(h, { x: 55, y: 79 })
  Object.assign(foe, { x: 55, y: 56 })
  const aim = { x: 55, y: 51 }
  assert.deepEqual(farLocation(h, { x: 55, y: 0 }), { x: 55, y: 47 })
  const spawn = map.spawns[0]
  assert.deepEqual(farLocation(spawn, { x: -10, y: spawn.y }), { x: 0, y: spawn.y })
  assert.equal(sim.visible(h.team, foe), false)
  sim.input(h.id, { ward: aim })
  step()
  assert.deepEqual(view().far, { ...aim, remaining: 2 })
  assert.equal(view(1).far, undefined)
  assert.equal(sim.visible(h.team, foe), true)
  assert.deepEqual(sim.snapshot(h.team).reveals, [{ ...aim, radius: 6.4 }])
  assert.deepEqual(sim.snapshot(foe.team).reveals, [])
  assert.equal(sim.snapshot(h.team).wards[0].radius, 4)
  assert.equal(friendlyWard(sim, h, -1 - h.id), undefined)
  step(39)
  assert.equal(view().far.remaining, 0.05)
  step()
  assert.equal(view().far, undefined)
  assert.equal(sim.visible(h.team, foe), false)
  assert.deepEqual(sim.snapshot(h.team).reveals, [])
  foe.y = 54
  step()
  assert.equal(sim.snapshot(h.team).wards[0].radius, 6.4)
  foe.y = 56
  step(59)
  assert.ok(sim.visible(h.team, foe))
  step()
  assert.equal(sim.visible(h.team, foe), false)
  assert.deepEqual(sim.snapshot(h.team).wards, [])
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
    assert.equal(h.wardCharges, 0)
    assert.ok(Math.abs(h.wardCd - h.wardCooldown) <= .051)
  }
})

test('W can jump to allied wards with a different trinket but stops when its lamp is destroyed mid-dash', () => {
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
  assert.ok(ally.ward.disabled)
  const target = wardTarget(sim, foe, -1 - ally.id)
  for (let i = 0; i < 3; i++) hitWard(sim, foe, target)
  assert.equal(ally.ward, null)
  step(8)
  assert.ok(h.x > 60 && h.x < ground.x)
  assert.equal(h._dash, null)
  assert.equal(h.shield, 0)
})

test('two charges are separated by a short lock and support lamps share the three-lamp limit', () => {
  const { sim, h, step, view } = match()
  for (const hero of sim.heroes) hero.level = 18
  h.wardRecharge = .05
  step()
  assert.equal(view().wardCharges, 2)
  const point = { x: h.x + 1, y: h.y }
  sim.input(h.id, { ward: point })
  step()
  assert.equal(h.ward.duration, 120)
  assert.equal(h.wardCd, ward.lock)
  assert.equal(h.wardCharges, 1)
  sim.input(h.id, { ward: point })
  step(Math.round(20 * ward.lock))
  assert.equal(h.wardCharges, 1)
  const id = view().nextWardId
  sim.input(h.id, { ward: point })
  step()
  assert.equal(h.ward.id, id)
  assert.equal(h.wardCharges, 0)
  assert.ok(h.wardCd > 88 && h.wardCd < 89)
  assert.ok(friendlyWard(sim, h, -1 - id))
  assert.ok(friendlyWard(sim, h, -1 - h.id))
  placeWard(h, { id: 20, ...point, support: true, remaining: 150 })
  placeWard(h, { id: 21, ...point, support: true, remaining: 150 })
  assert.equal(friendlyWard(sim, h, -1 - h.id), undefined)
  assert.equal(itemWards(h).length, 3)
  assert.ok(friendlyWard(sim, h, -21))
  assert.equal(view(1).wardCharges, undefined)
})

test('control wards suppress vision, regenerate after six seconds and can be destroyed by direct attacks', () => {
  const { sim, h, foe, step } = match()
  Object.assign(h, { x: 64, y: 60 })
  const point = { x: 65, y: 60 }
  placeWard(foe, { ...point, id: foe.id, remaining: 90 })
  placeWard(h, { ...point, id: 10, control: true })
  step(21)
  assert.equal(foe.ward.disabled, true)
  assert.equal(sim.inSight(foe.team, point), false)
  const control = wardTarget(sim, foe, -11)
  hitWard(sim, foe, control)
  assert.equal(h.controlWard.hp, 3)
  step(119)
  assert.equal(h.controlWard.hp, 3)
  step()
  assert.equal(h.controlWard.hp, 4)
  sim.input(h.id, { attack: true, target: -1 - foe.id })
  for (let i = 0; i < 100 && foe.ward; i++) step()
  assert.equal(foe.ward, null)
  assert.equal(sim.snapshot(h.team).events.filter(e => e.kind === 'sweep').length, 1)
  assert.equal(sim.snapshot(foe.team).events.filter(e => e.kind === 'sweep').length, 0)
})

test('spending a second charge targets the new lamp for a same-step hop', () => {
  const { sim, h, step } = match()
  Object.assign(h, { x: 60, y: 60 })
  h.ranks[3] = 1
  refillTrinket(h)
  sim.input(h.id, { ward: { x: 58, y: 60 } })
  step(27)
  const ground = { x: 64, y: 60 }
  sim.input(h.id, { ward: ground, cast: { skill: 3, ground, target: -1 - h.nextWardId } })
  step(12)
  assert.equal(h.x, 64)
  assert.equal(itemWards(h).length, 2)
})
