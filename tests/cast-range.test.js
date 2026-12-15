import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { createOrders } from '../client/orders.js'
import { cast } from '../server/abilities.js'
import { hitKeg } from '../server/lanterns.js'
import { inside, spellTarget } from '../shared/aim.js'
import { manaCost, skillFor } from '../shared/data.js'
import { blocked, clearLine, map } from '../shared/map.js'

function setup(spells = [4, 5]) {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 5, bot: false, spells }
  seats[5] = { hero: 1, bot: false }
  seats[6] = { hero: 0, bot: false }
  const sim = new Simulation(seats)
  const [me, foe, other] = sim.heroes
  Object.assign(me, { x: 60, y: 60 })
  Object.assign(foe, { x: 68, y: 60 })
  const send = data => sim.input(me.id, data)
  send({ learn: 0 })
  const lock = (unit, skill = 0) => send({ cast: {
    skill, x: unit.x - me.x, y: unit.y - me.y, target: unit.id,
  } })
  const events = []
  function advance(n) {
    for (let i = 0; i < n; i++) {
      sim.tick()
      events.push(...sim.events.filter(e => e.src === me.id))
    }
  }
  return { sim, me, foe, other, send, lock, advance, events }
}

test('only a deliberate pick can acquire a distant unit, and cast still enforces range', () => {
  const { sim, me, foe, send, advance } = setup()
  const q = skillFor(me, 0)
  const visible = u => sim.visible(me.team, u)
  assert.equal(spellTarget(sim.units, me, q, visible, foe), foe)
  assert.equal(spellTarget(sim.units, me, q, visible), undefined)
  assert.equal(cast(sim, me, 0, 8, 0, false, foe.id), false)
  send({ cast: { skill: 0, x: 0, y: 0 } })
  advance(5)
  assert.equal(me.x, 60)
  assert.equal(me.mana, me.maxMana)
  send({ cast: { skill: 0, ground: { x: foe.x, y: foe.y } } })
  advance(1)
  assert.ok(me.x > 60)
})

test('Q, ignite, exhaust and smite walk into range and cast exactly once on the picked unit', () => {
  for (const [skill, spells] of [[0], [4], [5], [4, [6, 0]]]) {
    const { sim, me, foe, other, lock, send, advance, events } = setup(spells)
    let unit = foe
    if (spells) {
      sim.spawnMonster({ kind: 'small', x: 68, y: 60 })
      unit = sim.units.at(-1)
    }
    Object.assign(other, { x: 58, y: 60 })
    send({ x: -1, attack: true, target: other.id })
    lock(unit, skill)
    advance(4)
    assert.ok(me.x > 60 && !inside(unit, me, skillFor(me, skill).range))
    assert.equal(me.mana, me.maxMana)
    assert.equal(me.cd[skill], 0)
    assert.equal(me._swing, null)
    if (unit === foe) foe.y -= 2
    for (let n = 0; n < 30 && !me.cd[skill]; n++) advance(1)
    assert.ok(me.cd[skill] > 0)
    assert.equal(me.mana, me.maxMana - manaCost(me, skill))
    const pos = [me.x, me.y]
    advance(10)
    const casts = events.filter(e => e.kind === 'cast')
    assert.deepEqual(casts.map(e => [e.skill, e.target]), [[skill, unit.id]])
    assert.ok(inside({ x: casts[0].tx, y: casts[0].ty, r: unit.r }, casts[0], skillFor(me, skill).range))
    assert.deepEqual([me.x, me.y], pos)
    assert.equal(other.hp, other.maxHp)
  }
})

test('losing the locked target cancels the walk and does not reacquire or redirect', () => {
  for (const loss of ['death', 'brush', 'fog', 'removed']) {
    const { sim, me, foe, other, lock, advance, events } = setup()
    lock(foe)
    advance(3)
    const x = me.x
    assert.ok(x > 60)
    Object.assign(other, { x: x + 3, y: 60 })
    if (loss === 'death') sim.damage(me, foe, 5000, true)
    if (loss === 'brush') {
      const { x, y } = map.brush[12]
      Object.assign(foe, { x, y })
    }
    if (loss === 'fog') foe.x = 80
    if (loss === 'removed') sim.byId.delete(foe.id)
    assert.ok(!sim.visible(me.team, sim.byId.get(foe.id)), loss)
    advance(1)
    assert.deepEqual([me.x, me.y], [x, 60], loss)
    sim.byId.set(foe.id, foe)
    Object.assign(foe, { x: x + 4, y: 60, hp: foe.maxHp })
    advance(10)
    assert.deepEqual([me.x, me.y, me.mana, me.cd[0]], [x, 60, me.maxMana, 0], loss)
    assert.ok(!events.some(e => e.kind === 'cast'), loss)
  }
})

test('Q can chase an owned lantern but stops as soon as it expires or gets dismantled', () => {
  for (const loss of ['expires', 'dismantled', null]) {
    const { sim, me, foe, lock, send, advance, events } = setup()
    me.points++
    send({ learn: 1 })
    assert.ok(cast(sim, me, 1, 8, 0))
    const lamp = sim.units.at(-1)
    lock(lamp)
    advance(3)
    const x = me.x
    assert.ok(x > 60)
    if (loss === 'expires') lamp.expires = sim.time
    if (loss === 'dismantled') {
      lamp.hp = 1
      hitKeg(sim, foe, lamp, 0)
    }
    advance(25)
    if (loss) {
      assert.equal(sim.byId.has(lamp.id), false, loss)
      assert.deepEqual([me.x, me.cd[0], me.mana], [x, 0, me.maxMana], loss)
      assert.equal(foe.hp, foe.maxHp)
    } else {
      assert.equal(events.find(e => e.kind === 'cast' && e.skill === 0)?.target, lamp.id)
      assert.equal(lamp.hp, 2)
    }
  }
})

test('a new command or stun supersedes the pending chase, even during the input buffer', () => {
  for (const next of [{ stop: true }, { recall: true }, { x: -1 }, { attack: true, target: 6 },
    { cast: { skill: 4, x: -3, y: 0, target: 6 } }, 'stun']) {
    const { sim, me, foe, other, send, lock, advance, events } = setup()
    Object.assign(other, { x: 57, y: 60 })
    me.cd[0] = 0.15
    lock(foe)
    advance(1)
    const x = me.x
    if (next === 'stun') sim.stun(me, 0.1)
    else send(next)
    foe.x = x + 4
    advance(6)
    assert.ok(me.x <= x)
    assert.equal(me.cd[0], 0)
    assert.ok(!events.some(e => e.kind === 'cast' && e.skill === 0))
    if (next.cast) assert.ok(other.buffs.ignite)
  }
})

test('the chase follows a route around an obstructing ridge', () => {
  const { me, foe, advance, lock } = setup()
  const mid = map.size / 2
  Object.assign(me, { x: mid - 21, y: mid })
  Object.assign(foe, { x: mid - 9, y: mid })
  assert.equal(clearLine(me, foe, me.r), false)
  lock(foe)
  for (let i = 0; i < 80 && !me.cd[0]; i++) {
    advance(1)
    assert.ok(!blocked(me.x, me.y, me.r))
  }
  assert.ok(me.cd[0] && inside(foe, me, skillFor(me, 0).range))
})

test('an in-range buffer cannot take over a new move if the target steps away', () => {
  const { me, foe, advance, send, lock } = setup()
  me.cd[0] = 0.15
  foe.x = 65
  lock(foe)
  foe.x = 68
  send({ x: -1 })
  advance(3)
  assert.ok(Math.abs(me.x - (60 - 0.15 * me.speed)) < 1e-6)
  assert.equal(me.cd[0], 0)
})

test('a tap or a pick that crossed the range edge in transit cannot take over an existing move', () => {
  const { me, foe, other, advance, send } = setup()
  other.x = 63
  other.y = 60
  send({ cast: { skill: 0, x: 0, y: 0, target: foe.id, chase: false } })
  advance(10)
  assert.deepEqual([me.x, me.mana, me.cd[0]], [60, me.maxMana, 0])
  foe.x = 65.5
  send({ x: -1 })
  advance(1)
  send({ cast: { skill: 0, x: 5.5, y: 0, target: foe.id, chase: false } })
  advance(10)
  assert.ok(me.x < 59)
  assert.equal(me.cd[0], 0)
})

test('a held stick cannot overwrite the cast, but a click at our feet or a fresh stick input can', () => {
  for (const move of [false, true]) {
    const { sim, me, foe, send, advance } = setup()
    const orders = createOrders(send, () => me, () => sim.units)
    const stick = { x: -1, y: 0 }
    orders.update(stick, null, true)
    orders.stop(false, { cast: { skill: 0, x: 8, y: 0, target: foe.id } })
    orders.update(stick, null, true)
    advance(3)
    const x = me.x
    assert.ok(x > 60)
    if (move) {
      orders.clear()
      orders.update(stick, null, true)
    } else orders.issue({ x, y: me.y }, null, false)
    advance(15)
    assert.ok(move ? me.x < x : me.x === x)
    assert.equal(me.cd[0], 0)
  }
})
