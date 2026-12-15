import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { map } from '../shared/map.js'

function match(distance = 6) {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 6, bot: false }
  seats[5] = { hero: 1, bot: false }
  const sim = new Simulation(seats)
  const [hero, foe] = sim.heroes
  while (hero.level < 6) sim.gainXp(hero, hero.nextXp)
  Object.assign(hero, { x: 60, y: 60, ranks: [1, 1, 1, 1] })
  Object.assign(foe, { x: 60 + distance, y: 60 })
  const send = data => sim.input(hero.id, data)
  const press = (skill, second = false) => send({ cast: { skill, x: second ? 0 : 1, y: 0, second } })
  const casts = []
  function advance(frames) {
    for (let i = 0; i < frames; i++) {
      sim.tick()
      for (const e of sim.events)
        if (e.src === hero.id && e.kind === 'cast') casts.push([e.skill, !!e.second, sim.time])
    }
  }
  const pending = (team = 0) => sim.snapshot(team).units.find(u => u.id === hero.id).recastPending
  return { sim, hero, foe, send, press, advance, casts, pending }
}

test('a queued Q2 waits for contact, hits exactly once and respects the 150 ms boundary', () => {
  for (const frames of [7, 8, 10]) {
    const { hero, foe, press, advance, casts, pending } = match()
    press(0)
    advance(frames)
    assert.deepEqual(pending(), [0])
    assert.equal(pending(1), undefined)
    press(0, true)
    press(0, true)
    advance(10 - frames)
    assert.equal(foe.hp, foe.maxHp)
    assert.equal(hero.x, 60)
    advance(1)
    assert.equal(pending(), undefined)
    assert.equal(foe.maxHp - foe.hp, Math.round(60 * 100 / (100 + foe.armor)))
    const buffered = frames >= 8
    assert.equal(!!hero._dash, buffered)
    advance(10)
    assert.deepEqual(casts, buffered ? [[0, false, .05], [0, true, .55]] : [[0, false, .05]])
    assert.equal(hero.mana, buffered ? 135 : 160)
    assert.equal(hero._input.casts.size, 0)
  }
})

test('a missed, lethal, cancelled or unaffordable Q never triggers its queued second press', () => {
  for (const outcome of ['miss', 'lethal', 'stop', 'stun', 'energy']) {
    const { sim, hero, foe, press, send, advance, casts } = match()
    press(0)
    advance(8)
    press(0, true)
    if (outcome === 'miss') foe.y = 64
    if (outcome === 'lethal') foe.hp = 1
    if (outcome === 'stop') send({ stop: true })
    if (outcome === 'stun') sim.stun(hero, .1)
    if (outcome === 'energy') hero.mana = 1
    advance(20)
    assert.deepEqual(casts, [[0, false, .05]], outcome)
    assert.equal(hero.x, 60)
    assert.equal(hero._input.casts.size, 0)
  }
})

test('an early E2 requires a marked enemy and still waits out the recast delay', () => {
  for (const hit of [true, false]) {
    const { hero, foe, press, advance, casts, pending } = match(hit ? 3 : 6)
    press(1)
    advance(2)
    assert.equal(pending(), undefined)
    advance(1)
    assert.deepEqual(pending(), [1])
    press(1, true)
    advance(4)
    assert.equal(foe._slow, 0)
    assert.equal(pending(), undefined)
    advance(1)
    assert.equal(foe._slow, hit ? .35 : 0)
    assert.deepEqual(casts, hit ? [[1, false, .05], [1, true, .4]] : [[1, false, .05]])
    assert.equal(hero._input.casts.size, 0)
  }
})

test('Q in flight and E winding up expose independent input windows without predicting either hit', () => {
  const { hero, press, advance, pending, casts } = match(9)
  press(0)
  advance(5)
  press(1)
  advance(3)
  assert.deepEqual(pending(), [0, 1])
  assert.equal(hero.qTarget, null)
  advance(14)
  assert.deepEqual(casts, [[0, false, .05], [1, false, .3]])
  assert.equal(pending(), undefined)
})

test('an existing walk away cannot push a confirmed ward hop or kick out of range', () => {
  for (const skill of [3, 2]) {
    const { hero, foe, send, advance, casts } = match(3.5)
    send({ x: -1, y: 0 })
    const ward = { x: 65.5, y: 60 }
    if (skill === 3) send({ ward, cast: { skill, ground: ward, target: -1 - hero.id } })
    else send({ cast: { skill, x: 3.5, y: 0, target: foe.id } })
    advance(1)
    assert.equal(hero.x, 60)
    assert.deepEqual(casts, [[skill, false, .05]])
    advance(8)
    assert.ok(skill === 3 ? hero.shield > 0 : foe.airborne > 0)
    const x = hero.x
    advance(1)
    assert.ok(hero.x < x)
  }
})

test('a moving hero starts Q at the confirmed angle and resumes the walk on release', () => {
  const { hero, send, advance } = match()
  send({ x: 0, y: 1 })
  send({ cast: { skill: 0, ground: { x: 60.5, y: 60 } } })
  advance(5)
  assert.deepEqual([hero.x, hero.y], [60, 60])
  advance(1)
  assert.deepEqual([hero._wave.dx, hero._wave.dy], [1, 0])
  assert.ok(hero.y > 60)
})

test('a kick queued behind a ward hop fires on landing unless sight was lost in flight', () => {
  for (const loseSight of [false, true]) {
    // Start outside kick range but leave room for both units at the 5 m ward.
    const { sim, hero, foe, send, advance, casts } = match(3.8)
    const origin = { x: foe.x, y: foe.y }
    const ward = { x: 65, y: 60 }
    send({ ward, cast: { skill: 3, ground: ward, target: -1 - hero.id } })
    send({ cast: { skill: 2, x: 3.8, y: 0, target: foe.id } })
    advance(2)
    if (loseSight) {
      const { x, y } = map.brush[11]
      Object.assign(foe, { x, y })
    }
    advance(2)
    assert.equal(sim.visible(hero.team, foe), !loseSight)
    Object.assign(foe, origin)
    advance(11)
    assert.deepEqual(casts, loseSight ? [[3, false, .05]] : [[3, false, .05], [2, false, .4]])
    if (loseSight) assert.equal(foe.x, origin.x)
    else assert.ok(foe.x < origin.x && foe.airborne)
    assert.ok(hero.shield > 0 && !hero._input.casts.size)
  }
})
