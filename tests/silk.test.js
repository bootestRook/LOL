import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cooldown, skillKeys } from '../shared/data.js'
import { Simulation } from '../server/simulation.js'
import { hitKeg } from '../server/lanterns.js'
import { hitWard, placeWard } from '../server/items/vision.js'

function duel() {
  const sim = new Simulation([{ hero: 9 }, null, null, null, null, { hero: 1 }])
  const [h, foe] = sim.heroes
  const run = n => {
    const events = []
    for (let i = 0; i < n; i++) {
      sim.tick()
      events.push(...sim.events)
    }
    return events
  }
  const order = (data, n = 1) => {
    sim.input(h.id, data)
    return run(n)
  }
  const cast = (key, x = 4, n = 4) => order({ cast: { skill: skillKeys.indexOf(key), x, y: 0 } }, n)
  sim.input(h.id, { autoLearn: true })
  while (h.level < 6) sim.gainXp(h, h.nextXp)
  Object.assign(h, { x: 70, y: 75, angle: 0 })
  Object.assign(foe, { x: 79, y: 75 })
  return { sim, h, foe, run, order, cast }
}

test('Q leaves a vulnerable body and a separate melee unit, with shared mana and no extra player slot', () => {
  const { sim, h, foe, cast, order } = duel()
  foe.x = 72
  const start = h.mana
  cast('Q', 5, 1)
  const p = h._puppet
  assert.equal(foe.airborne, 0.5)
  assert.deepEqual([p.x, h.x, p.owner, p.range, p.maxHp, sim.heroes.length],
    [75, 70, 0, 1.8, Math.round(h.maxHp * 0.55), 2])
  assert.equal(p.mana, start - 55)
  assert.equal(p.ranks, h.ranks)
  assert.ok(!p.cd[0] && h.cd[0])
  sim.input(p.id, { x: -1, y: 0 })
  order({ x: 1, y: 0 }, 5)
  assert.ok(p.x > 75 && h.x === 70)
  order({ stop: true })
  const mana = h.mana
  cast('R', 1, 1)
  assert.equal(p.mana, h.mana)
  assert.ok(h.mana < mana - 19 && p.cd[2] && !h.cd[2])
  const x = p.x
  cast('D')
  assert.ok(!h.cd[4] && p.x === x)
  sim.damage(foe, h, 9999, true)
  assert.ok(!h.hp && !p.hp && !h._puppet && !h.backlash)
  assert.deepEqual(sim.kills, [0, 1])
})

test('returning knocks up again, cleanses the body and grants a temporary shield and haste', () => {
  const { sim, h, foe, cast, run } = duel()
  cast('Q', 6)
  const id = h.puppetId
  foe.x = 73
  const speed = h.speed
  sim.stun(h, 2, foe)
  sim.slow(h, 0.5, 2, foe)
  cast('Q', 0, 1)
  assert.equal(foe.airborne, 0.5)
  assert.ok(!h.stun && !h._slow && !h._puppet && !sim.byId.has(id))
  assert.ok(h.shield >= 75 && h.speed > speed)
  run(20)
  assert.ok(h.shield && h.speed === speed)
  run(20)
  assert.equal(h.shield, 0)
})

test('W swaps at close range and only reels the puppet in past 7.2 metres', () => {
  for (const far of [false, true]) {
    const { h, cast } = duel()
    cast('Q')
    if (far) cast('R', 4.5)
    const p = h._puppet
    cast('W')
    assert.deepEqual([h.x, p.x], far ? [70, 77.2] : [74, 70])
    assert.equal(h.puppetId, p.id)
    assert.ok(!h.cd[3] && p.cd[3])
  }
})

for (const key of ['W', 'R']) {
  test('binding ' + key + ' hands control back for free and the remaining pulses still land', () => {
    const { h, foe, cast, run } = duel()
    cast('Q')
    cast('R', 3)
    const p = h._puppet
    cast('E')
    assert.ok(p.recast[1] && foe._slow > 0)
    cast('E')
    assert.ok(p.binding && !p.cd[2] && h._dollCd[2] > 0)
    h.mana = 0
    const events = cast(key, 0, 1)
    assert.ok(!h.puppetId && p.hp && p.binding)
    assert.equal(h.x, key === 'W' ? 75.75 : 70)
    events.push(...run(22))
    assert.equal(events.filter(e => e.kind === 'knot').length, 3)
    assert.equal(events.filter(e => e.kind === 'damage' && e.target === foe.id).length, 3)
    assert.ok(!p.hp && !h._puppet && !h.backlash && h._dollCd[2] > 20)
  })
}

test('E expires into full cooldown and B retracts without ticking the stored timer twice', () => {
  const { h, cast, run, order } = duel()
  cast('Q')
  const p = h._puppet
  cast('E', 0, 1)
  run(60)
  assert.equal(p.recast[1], 0)
  const full = cooldown(p, 1)
  assert.equal(p.cd[1], full)
  order({ recall: true })
  assert.ok(!h._puppet && h.recall && !h.backlash)
  assert.ok(Math.abs(h._dollCd[1] - full + 0.05) < 1e-7)
})

test('early Q stops the binding, and an uninterrupted binding returns to the puppet', () => {
  for (const recall of [false, true]) {
    const { h, cast, run } = duel()
    cast('Q')
    const p = h._puppet
    cast('E')
    cast('E')
    const events = recall ? cast('Q', 0, 25) : run(25)
    assert.equal(events.filter(e => e.kind === 'knot').length, recall ? 0 : 3)
    assert.equal(h.puppetId, recall ? null : p.id)
    if (!recall) assert.ok(!p.binding && p.cd === h._dollCd)
  }
})

test('leash resets on return, then breaks after five continuous seconds and exposes only the body', () => {
  const { sim, h, foe, cast, run } = duel()
  Object.assign(foe, { x: 110, y: 95 })
  cast('Q')
  const p = h._puppet
  const seen = () => sim.snapshot(foe.team).units
  assert.ok(!seen().some(u => u.id === p.id))
  assert.equal(seen().find(u => u.id === h.id).x, -1)
  p.x = 90
  run(90)
  p.x = 76
  run(1)
  assert.equal(p.leash, 0)
  p.x = 90
  run(99)
  assert.equal(h.puppetId, p.id)
  run(1)
  const exposed = seen().find(u => u.id === h.id)
  assert.equal(exposed.x, h.x)
  assert.equal(exposed.shards, undefined)
  assert.deepEqual([h.backlash, h.stun, h.cd[0]], [1.5, 1.5, cooldown(h, 0)])
  cast('R', 3, 30)
  assert.ok(!h.stun && !h.backlash && !h.cd[2] && h.x === 70)
  assert.deepEqual(sim.kills, [0, 0])
})

test('destruction grants no kills, death gold or XP, and the backlash cannot be cleansed', () => {
  const { sim, h, foe, cast } = duel()
  cast('Q')
  const p = h._puppet
  const gold = foe.gold
  sim.damage(foe, p, 9999, true)
  assert.equal(sim.events.filter(e => e.kind === 'breakPuppet').length, 1)
  assert.equal(sim.events.filter(e => e.kind === 'death').length, 0)
  assert.deepEqual([h.d, foe.k, foe.gold, foe.xp], [0, 0, gold, 0])
  cast('R')
  assert.ok(h.backlash && h.stun && !h.cd[2])
})

test('the owner earns one kill even when body and puppet both contributed', () => {
  const { sim, h, foe, cast } = duel()
  while (foe.level < h.level) sim.gainXp(foe, foe.nextXp)
  sim.damage(h, foe, 1)
  cast('Q')
  const p = h._puppet
  const gold = h.gold
  sim.damage(p, foe, 9999, true)
  assert.deepEqual([h.k, h.a, h.gold - gold, h.xp, p.k, p.xp], [1, 0, 145, 234, 0, 0])
  assert.equal(sim.events.find(e => e.kind === 'kill').src, h.id)
})

test('clearing wards and enemy lanterns pays the player, without duplicate sweeper credit', () => {
  const { sim, h, foe, cast } = duel()
  cast('Q')
  const p = h._puppet
  const gold = h.gold
  placeWard(foe, { x: 74, y: 75, id: foe.id, revealed: true, revealer: h.id })
  foe.ward.hp = 1
  hitWard(sim, p, { owner: foe, eye: foe.ward })
  hitKeg(sim, p, { owner: foe.id, team: foe.team, hp: 1, id: 800, x: 74, y: 75 }, 1)
  assert.equal(h.gold - gold, 20)
})

test('body R purges a stun and finishes the blink only after 0.35 seconds', () => {
  const { sim, h, foe, cast, run } = duel()
  sim.stun(h, 2, foe)
  cast('R', 3, 7)
  assert.ok(h.untargetable && !h.stun && h.x === 70)
  run(1)
  assert.ok(!h.untargetable && h.x === 73 && h.cd[2])
})
