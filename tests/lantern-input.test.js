import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { hitKeg } from '../server/lanterns.js'
import { manaCost } from '../shared/data.js'

function match(distance = 4) {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 5, bot: false }
  seats[5] = { hero: 0, bot: false }
  const sim = new Simulation(seats)
  const [me, foe] = sim.heroes
  while (me.level < 6) sim.gainXp(me, me.nextXp)
  Object.assign(me, { x: 60, y: 60 })
  const ground = { x: me.x + distance, y: me.y }
  Object.assign(foe, ground)
  const send = data => sim.input(me.id, data)
  for (const learn of [0, 1, 3, 2]) send({ learn })
  const place = (lampCast = 1) => send({ cast: { skill: 1, ground, lampCast } })
  const shoot = (lampCast = 1) => send({ cast: { skill: 0, ground, lampCast, chase: distance > 5.5 } })
  const events = []
  function advance(steps) {
    for (let i = 0; i < steps; i++) {
      sim.tick()
      for (const e of sim.events) if (e.src === me.id) events.push({ ...e, time: sim.time })
    }
  }
  return { sim, me, foe, send, place, shoot, advance, events }
}

test('rapid E → Q locks the new lamp even with a champion underneath, before or after placement', () => {
  for (const delay of [0, 1, 3]) {
    const { sim, me, foe, place, shoot, advance, events } = match()
    place()
    advance(delay)
    shoot()
    advance(16)
    const lamp = sim.units.find(u => u.kind === 'keg')
    assert.deepEqual(events.filter(e => e.kind === 'cast').map(e => [e.skill, e.time]), [[1, .05], [0, .3]])
    assert.deepEqual(events.filter(e => e.kind === 'shot').map(e => [e.target, e.time]), [[lamp.id, .55]])
    assert.equal(lamp.hp, 2)
    assert.equal(foe.hp, foe.maxHp)
    assert.ok(me.mana < me.maxMana)
  }
})

test('a queued Q waits through the placement cooldown and never falls back to a different target', () => {
  for (const why of ['valid', 'wrong key', 'off target', 'overwritten', 'no charge', 'removed', 'stop', 'tap', 'expired']) {
    const { sim, me, foe, place, shoot, send, advance, events } = match()
    me.cd[1] = .15
    if (why === 'no charge') me.charges = 0
    place()
    if (why === 'expired') advance(9)
    if (why === 'tap') send({ cast: { skill: 0, x: 0, y: 0, lampCast: 1 } })
    else if (why === 'off target') send({ cast: { skill: 0, ground: { x: 62, y: 60 }, lampCast: 1 } })
    else shoot(why === 'wrong key' ? 2 : 1)
    if (why === 'overwritten') place(2)
    if (why === 'stop') send({ stop: true })
    advance(3)
    if (why === 'removed') {
      const lamp = sim.units.find(u => u.kind === 'keg')
      lamp.hp = 1
      hitKeg(sim, foe, lamp, 0)
    }
    advance(16)
    const shots = events.filter(e => e.kind === 'shot')
    assert.equal(shots.length, why === 'valid' ? 1 : 0, why)
    if (why === 'valid') assert.equal(shots[0].time, .65)
    else assert.deepEqual([me.cd[0], me.mana], [0, me.maxMana], why)
    assert.equal(foe.hp, foe.maxHp, why)
    assert.equal(me._input.casts.size, 0, why)
  }
})

test('an explicitly aimed distant lamp accepts a chase, unless dismantled or overridden', () => {
  for (const why of ['valid', 'dismantled', 'move', 'recall']) {
    const { sim, me, foe, place, shoot, send, advance, events } = match(8)
    place()
    shoot()
    advance(8)
    const x = me.x
    assert.ok(x > 60)
    assert.equal(me.cd[0], 0)
    const lamp = sim.units.find(u => u.kind === 'keg')
    if (why === 'dismantled') {
      lamp.hp = 1
      hitKeg(sim, foe, lamp, 0)
    }
    if (why === 'move') send({ x: -1 })
    if (why === 'recall') send({ recall: true })
    advance(24)
    if (why === 'valid') {
      assert.deepEqual(events.filter(e => e.kind === 'shot').map(e => e.target), [lamp.id])
      assert.ok(me.mana >= me.maxMana - manaCost(me, 0) && me.mana < me.maxMana)
    } else {
      assert.ok(me.x <= x, why)
      assert.deepEqual([me.cd[0], me.mana], [0, me.maxMana], why)
    }
    assert.equal(foe.hp, foe.maxHp)
  }
})

test('a forked fuse follows the triggering lamp and drops a dismantled branch', () => {
  const { sim, me, foe, send, advance, events } = match()
  for (const [x, y] of [[61, 60], [65, 60], [63, 64]]) {
    send({ cast: { skill: 1, ground: { x, y } } })
    advance(11)
  }
  const [first, second, third] = sim.units.filter(u => u.kind === 'keg')
  first.hp = second.hp = third.hp = 1
  hitKeg(sim, me, first, 10)
  const links = sim.snapshot(me.team).units.filter(u => u.kind === 'keg' && u.hp)
  assert.deepEqual(links.map(u => u.lit), [second, third].map(() => ({ from: first.id, at: sim.time })))
  advance(3)
  hitKeg(sim, foe, second, 0)
  assert.ok(sim.events.some(e => e.kind === 'lampHit' && e.target === second.id && e.hp === 0))
  advance(3)
  assert.equal(third.hp, 1)
  advance(1)
  assert.equal(third.hp, 0)
  assert.deepEqual(events.filter(e => e.kind === 'burst').map(e => [e.target, e.hop]), [[third.id, 1]])
})

test('damage feedback separates direct Q, E, R and passive burns from ordinary attacks', () => {
  for (const skill of [0, 1, 2, -1]) {
    const { sim, foe, place, send, advance, events } = match(2)
    if (skill === 1) {
      place()
      advance(6)
      const lamp = sim.units.find(u => u.kind === 'keg')
      lamp.hp = 1
      send({ attack: true, target: lamp.id })
    } else if (skill === -1) send({ attack: true, target: foe.id })
    else send({ cast: { skill, ground: { x: foe.x, y: foe.y } } })
    advance(12)
    const tags = events.filter(e => e.kind === 'damage' && e.target === foe.id).map(e => e.skill)
    assert.deepEqual(tags, skill === -1 ? [undefined, -1] : skill === 2 ? [2, 2] : [skill])
  }
})
