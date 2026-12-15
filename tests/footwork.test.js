import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { createOrders } from '../client/orders.js'
import { blocked, clearLine, map } from '../shared/map.js'

function duel() {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 6, bot: false }
  seats[5] = { hero: 0, bot: false }
  const sim = new Simulation(seats)
  const [me, foe] = sim.heroes
  Object.assign(me, { x: 60, y: 60, ranks: [1, 1, 0, 1] })
  Object.assign(foe, { x: 68, y: 60 })
  const send = packet => sim.input(me.id, packet)
  let units = sim.snapshot(0).units
  const packets = []
  const orders = createOrders(packet => {
    packets.push(packet)
    send(packet)
  }, () => units[0], () => units)
  const refresh = () => {
    units = sim.snapshot(0).units
    orders.update()
  }
  const step = (frames = 1) => {
    for (let i = 0; i < frames; i++) sim.tick()
  }
  const hit = Math.round(me.atk * 100 / (100 + foe.armor))
  return { sim, me, foe, hit, send, orders, packets, refresh, step }
}

test('short ground steps use full speed, clip at the click and wait there even if a snapshot is late', () => {
  for (const sweep of [true, false]) {
    const { me, orders, packets, refresh, step } = duel()
    const first = { x: 60.08, y: 60 }
    orders.issue(first, null, sweep)
    step(3)
    assert.equal(me.x, first.x)
    refresh()
    assert.equal(orders.destination(), null)
    const end = { x: 60.45, y: 60 }
    orders.issue({ x: 64, y: 60 }, null, sweep)
    orders.issue(end, null, sweep)
    orders.update(null, null, true)
    assert.deepEqual(packets.map(p => p.moveTo?.x), [first.x, undefined, 64, end.x])
    step()
    assert.ok(Math.abs(me.x - first.x - me.speed * 0.05) < 1e-7)
    step(4)
    assert.equal(me.x, end.x)
  }
})

test('stop, a stick reversal and a new attack-move target replace a ground endpoint', () => {
  const { me, foe, orders, refresh, step } = duel()
  const end = { x: 66, y: 60 }
  orders.issue(end, null, false)
  orders.stop(false, { stop: true })
  step()
  assert.equal(me.x, 60)
  orders.issue(end, null, false)
  orders.clear()
  orders.update({ x: -1, y: 0 }, null, true)
  step()
  const x = me.x
  assert.ok(x < 60)
  orders.issue(end, null, true)
  foe.x = 62
  refresh()
  step()
  assert.equal(me.x, x)
  assert.equal(me._swing.target.id, foe.id)
})

test('a chase tracks a turn, plants at the edge on cooldown and drops the target on sight loss', () => {
  const { me, foe, orders, step } = duel()
  me.attackCd = 0.8
  orders.issue(foe, foe, false)
  Object.assign(foe, { x: 60, y: 63.1 })
  step(5)
  assert.equal(me.x, 60)
  assert.ok(Math.abs(foe.y - me.y - me.range - foe.r) < 1e-7)
  assert.ok(me.attackCd > 0)
  const y = me.y
  const brush = map.brush[12]
  Object.assign(foe, { x: brush.x, y: brush.y })
  step()
  Object.assign(foe, { x: 60, y: 66 })
  step(20)
  assert.deepEqual([me.x, me.y, me.target], [60, y, null])
})

test('an explicit chase follows the client route around a ridge and starts attacking on arrival', () => {
  const { me, foe, orders, step, refresh } = duel()
  const mid = map.size / 2
  Object.assign(me, { x: mid - 21, y: mid })
  Object.assign(foe, { x: mid - 9, y: mid })
  assert.equal(clearLine(me, foe, me.r), false)
  refresh()
  orders.issue(foe, foe, false)
  for (let i = 0; i < 100 && !me._swing; i++) {
    step()
    assert.ok(!blocked(me.x, me.y, me.r))
    refresh()
  }
  assert.equal(me._swing?.target.id, foe.id)
})

test('a single touch attack at the edge plants before a retreat and releases the stick after the hit', () => {
  const { sim, me, foe, hit, orders, step } = duel()
  foe.x = 60 + me.range + foe.r
  const stick = { x: -1, y: 0 }
  orders.update(stick, 'hero', true)
  orders.update(stick, null, true)
  step()
  assert.equal(me.x, 60)
  assert.equal(me._swing?.target.id, foe.id)
  step(me._swing.duration * 20)
  assert.equal(foe.maxHp - foe.hp, hit)
  // Check events through the next attack opportunity. Passive regeneration
  // can change the target's HP during that interval.
  for (let i = 0; i < Math.ceil(me.interval * 20); i++) {
    step()
    assert.ok(!sim.events.some(e => e.kind === 'attack' && e.src === me.id))
  }
  assert.ok(me.x < 60)
})

test('turning away one tick before contact cancels the swing, turning after it keeps the hit and cooldown', () => {
  for (const landed of [false, true]) {
    const { me, foe, hit, orders, refresh, step } = duel()
    foe.x = 62
    refresh()
    orders.issue(foe, foe, false)
    step(6)
    assert.equal(me._swing?.target.id, foe.id)
    if (landed) step()
    refresh()
    orders.issue({ x: 58, y: 60 }, null, false)
    step()
    assert.ok(Math.abs(60 - me.x - me.speed * 0.05) < 1e-7)
    assert.equal(foe.maxHp - foe.hp, landed ? hit : 0)
    assert.equal(me.attackCd > 0, landed)
  }
})

test('weaving a skill after a basic hit speeds up the remaining interval without a reset or stacked haste', () => {
  const { me, foe, hit, send, step } = duel()
  foe.x = 62
  send({ attack: true, target: foe.id })
  step(7)
  assert.equal(foe.maxHp - foe.hp, hit)
  const progress = (me.attackCd - 0.05) / me.interval
  send({ cast: { skill: 3, x: 0, y: 0, target: me.id } })
  step()
  assert.ok(Math.abs(me.attackCd / me.interval - progress) < 1e-7)
  assert.ok(Math.abs(1 / me.interval - 0.9114) < 1e-7)
  const remaining = me.attackCd
  send({ cast: { skill: 3, x: 0, y: 0 } })
  step()
  assert.ok(me.buffs.omnivamp)
  assert.ok(Math.abs(me.attackCd - remaining + 0.05) < 1e-7)
})
