import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { heroes, isDoll, skillFor } from '../shared/data.js'
import { Simulation } from '../server/simulation.js'

function duel(type, mirror = false) {
  const seats = Array(10).fill(null)
  const id = mirror ? 5 : 0
  seats[id] = { hero: 9 }
  seats[5 - id] = { hero: type, dummy: true }
  const sim = new Simulation(seats)
  const h = sim.byId.get(id), foe = sim.byId.get(5 - id)
  const run = frames => {
    const events = []
    for (let i = 0; i < frames; i++) {
      sim.tick()
      events.push(...sim.events)
    }
    return events
  }
  const input = (data, frames = 1) => {
    sim.input(h.id, data)
    return run(frames)
  }
  const cast = (skill, x = 3, frames = 6) => input({ cast: { skill, x, y: 0, target: foe.id } }, frames)
  const puppet = () => sim.byId.get(h.puppetId)
  const snapshot = () => sim.snapshot(h.team).units.find(u => u.id === h.puppetId)
  input({ autoLearn: true, stop: true })
  input({ refill: true })
  Object.assign(h, { x: 70, y: 75, angle: 0 })
  Object.assign(foe, { x: 76, y: 75 })
  return { sim, h, foe, run, input, cast, puppet, snapshot }
}

test('training grants one mask, choosing a portrait is free and only casting Q spends it', () => {
  const { h, foe, input, cast, puppet, sim } = duel(3, true)
  assert.deepEqual([h.level, h.shards, foe.id], [9, 50, 0])
  input({ mask: foe.id })
  assert.deepEqual([h.maskTarget, h.shards], [0, 50])
  input({ mask: null })
  assert.equal(h.maskTarget, null)
  input({ mask: foe.id })
  cast(0)
  assert.deepEqual([puppet().type, h.shards, h.maskTarget], [3, 0, null])
  const id = h.puppetId
  input({ refill: true })
  assert.equal(h.puppetId, null)
  assert.ok(!sim.byId.has(id) && h.cd.every(n => !n))
  assert.equal(h.shards, 50)
  cast(0)
  assert.ok(isDoll(puppet()))
})

test('a mask only accepts a real opposing seat and cannot recursively copy another puppeteer', () => {
  const sim = new Simulation([{ hero: 9 }, { hero: 0 }, null, null, null, { hero: 9 }, { hero: 1 }])
  const [h, ally, other, foe] = sim.heroes
  sim.input(h.id, { refill: true })
  assert.equal(h.shards, 0, 'real matches have no training shortcut')
  for (const u of [h, other]) {
    sim.input(u.id, { learn: 0 })
    u.shards = 50
  }
  sim.input(other.id, { mask: ally.id })
  sim.input(other.id, { cast: { skill: 0, x: 4, y: 0 } })
  sim.tick()
  assert.equal(sim.byId.get(other.puppetId).type, ally.type)
  for (const mask of [h.id, ally.id, other.id, other.puppetId, sim.cores[1].id, -1, '6', 6.5]) {
    sim.input(h.id, { mask })
    sim.tick()
    assert.deepEqual([h.maskTarget, h.shards], [null, 50])
  }
  h.shards = 49
  sim.input(h.id, { mask: foe.id })
  sim.input(h.id, { cast: { skill: 0, x: 4, y: 0 } })
  sim.tick()
  assert.ok(isDoll(sim.byId.get(h.puppetId)))
  assert.equal(h.shards, 49)
})

// A level-one dummy has learned no spells. Its mask must scale and train from the owner.
for (let type = 0; type < 9; type++) {
  test(`the ${heroes[type].name} mask casts its own Q and gives the ordinary puppet back`, () => {
    const { h, foe, input, cast, puppet, snapshot } = duel(type)
    if (type % 2) input({ mask: foe.id })
    cast(0)
    const id = h.puppetId
    if (!(type % 2)) input({ mask: foe.id })
    const p = snapshot()
    assert.deepEqual([p.id, p.owner, p.type, p.level], [id, h.id, type, h.level])
    assert.ok(p.ranks.every(n => n > 0) && p.ranks.reduce((a, b) => a + b) === h.level)
    assert.equal(p.maskDamage, 0.5)
    assert.ok(p.maskTime > 9 && p.maskTime <= 10)
    assert.equal(h.shards, 0)
    const events = cast(0, 3, 16)
    assert.ok(events.some(e => e.kind === 'cast' && e.src === id && e.type === type && e.skill === 0))
    assert.ok(events.some(e => e.kind === 'damage' && e.target === foe.id && e.value > 0))
    input({ mask: null })
    assert.equal(h.puppetId, id)
    assert.ok(isDoll(puppet()))
    assert.equal(skillFor(snapshot(), 0), heroes[9].puppetSkills[0])
    assert.deepEqual(puppet().ranks, h.ranks)
    assert.ok(!puppet().recast[0])
  })
}

test('a paper double, swap flight, field and marks all end when the mask is released', () => {
  const { h, foe, cast, input, puppet, snapshot } = duel(8)
  input({ mask: foe.id })
  cast(0)
  const p = puppet()
  assert.equal(snapshot().swaps, 1 + h.ranks[2])
  cast(0, 2)
  assert.ok(snapshot().kite && snapshot().kiteEmpower)
  cast(3)
  cast(2, 4)
  assert.ok(snapshot().kiteField && snapshot().kiteShards)
  cast(1, 0, 1)
  assert.ok(p._kiteFlight)
  input({ mask: null })
  assert.ok(isDoll(p))
  assert.ok(!p._kiteFlight && !p.kite && !p.kiteField && !p.kiteEmpower && !p._kiteMarks.size)
  assert.deepEqual(snapshot().recast, [0, 0, 0, 0])
  assert.equal(p.cd, h._dollCd)
})

test('ordinary cooldowns keep ticking through ten seconds of disguise without resetting', () => {
  const { h, foe, input, cast, run, puppet, snapshot } = duel(1)
  cast(0)
  cast(2, 1)
  cast(3)
  const before = puppet().cd.slice()
  assert.ok(before[2] > 10 && before[3] > 0)
  input({ mask: foe.id })
  assert.deepEqual(puppet().cd.slice(0, 4), [0, 0, 0, 0])
  const events = cast(2, 5, 40)
  assert.equal(events.filter(e => e.kind === 'damage' && e.target === foe.id).length, 4)
  run(Math.round(snapshot().maskTime * 20) - 1)
  assert.equal(snapshot().maskTime, 0.05)
  assert.equal(puppet().type, 1)
  run(1)
  assert.ok(isDoll(puppet()))
  assert.ok(Math.abs(puppet().cd[2] - (before[2] - 10)) < 0.06)
  assert.equal(h.type, 9)
  assert.equal(h.cd[2], 0)
})

test('a manually reverted mask preserves health fraction, gear ownership and puppet cooldowns', () => {
  const { sim, h, foe, cast, input, puppet } = duel(0)
  foe.items = [1038]
  foe.stacks = [1]
  sim.refresh(foe)
  cast(0)
  cast(3)
  const p = puppet()
  sim.damage(foe, p, Math.floor(p.maxHp / 2), true)
  const fraction = p.hp / p.maxHp
  const cd = p.cd[3]
  input({ mask: foe.id })
  assert.equal(puppet().atk - puppet().baseAtk, 40)
  assert.ok(Math.abs(puppet().hp / puppet().maxHp - fraction) < 0.005)
  input({ mask: null })
  assert.ok(Math.abs(puppet().hp / puppet().maxHp - fraction) < 0.005)
  assert.ok(Math.abs(puppet().cd[3] - (cd - 0.1)) < 0.001)
  assert.deepEqual([h.items, puppet().items, foe.items], [[], [], [1038]])
})

test('a mask closes an open binding recast and cannot be reselected to refill its skills', () => {
  const { h, foe, input, cast, puppet } = duel(3)
  h.shards = 100
  cast(0)
  cast(1)
  assert.ok(skillFor(puppet(), 1).second)
  input({ mask: foe.id })
  cast(1)
  const cooldown = puppet().cd[1]
  assert.ok(cooldown > 0)
  input({ mask: foe.id })
  assert.ok(puppet().cd[1] > 0 && puppet().cd[1] < cooldown)
  assert.equal(h.shards, 50)
  input({ mask: null })
  assert.ok(isDoll(puppet()) && !puppet().recast[1] && puppet().cd[1] > 0)
})

test('a copied wave can mark and recast, without giving the owner an energy bar', () => {
  const { h, foe, cast, input, puppet, snapshot } = duel(6)
  cast(0)
  input({ mask: foe.id })
  const mana = h.mana
  cast(0, 3, 12)
  assert.equal(snapshot().qTarget, foe.id)
  assert.ok(skillFor(snapshot(), 0).second)
  const before = foe.hp
  cast(0, 0, 10)
  assert.ok(foe.hp < before && !puppet().recast[0])
  assert.equal(puppet().maxMana, 200)
  input({ mask: null })
  assert.ok(h.mana >= mana && puppet().maxMana === h.maxMana)
})

test('mask modifiers affect real hits and leave the owner as the sole recipient of shards', () => {
  const { sim, h, foe, cast, input, puppet } = duel(1)
  h.hp -= 150
  cast(0)
  input({ mask: foe.id })
  const p = puppet()
  const before = h.hp
  const events = input({ attack: true, target: foe.id }, 10)
  const hit = events.find(e => e.kind === 'damage' && e.target === foe.id)
  assert.equal(hit.value, Math.round(p.atk * 0.5 * 100 / (100 + foe.armor)))
  assert.ok(h.hp > before + 10)
  assert.equal(h.shards, 3)
  assert.equal(sim.damage(foe, p, 100), Math.round(200 * 100 / (100 + p.armor)))
  sim.damage(foe, p, 9999)
  assert.equal(h.puppetId, null)
  assert.ok(h.backlash > 0)
  assert.deepEqual(sim.kills, [0, 0])
})

test('putting on a mask does not dodge a projectile already fired at the puppet', () => {
  const { sim, foe, cast, input, run, puppet } = duel(1)
  cast(0)
  foe.dummy = false
  sim.input(foe.id, { attack: true, target: puppet().id })
  const shot = run(4).find(e => e.kind === 'attack' && e.src === foe.id)
  assert.ok(shot?.flight > 0)
  sim.input(foe.id, { stop: true })
  const hits = input({ mask: foe.id }, 4).filter(e => e.kind === 'damage' && e.target === shot.target)
  assert.equal(puppet().type, 1)
  assert.equal(hits.length, 1)
  assert.equal(hits[0].value, Math.round(foe.atk * 2 * 100 / (100 + puppet().armor)))
})

test('a ranged attack fired by the mask keeps its damage reduction after reverting', () => {
  const { foe, cast, input, puppet } = duel(1)
  input({ mask: foe.id })
  cast(0)
  const expected = Math.round(puppet().atk * 0.5 * 100 / (100 + foe.armor))
  const shot = input({ attack: true, target: foe.id }, 4).find(e => e.kind === 'attack')
  assert.ok(shot?.flight > 0)
  const hits = input({ mask: null }, 4).filter(e => e.kind === 'damage' && e.target === foe.id)
  assert.ok(isDoll(puppet()))
  assert.deepEqual(hits.map(e => e.value), [expected])
})

test('reverting between the first and second lantern pulses keeps every pulse at mask damage', () => {
  const { foe, cast, input, puppet } = duel(5)
  input({ mask: foe.id })
  cast(0)
  const pulses = events => events.filter(e => e.kind === 'damage' && e.target === foe.id).map(e => e.value)
  const expected = Math.round(35 * 0.5 * 100 / (100 + foe.mr))
  assert.deepEqual(pulses(cast(2, 3, 8)), [expected])
  const rest = pulses(input({ mask: null }, 160))
  assert.ok(isDoll(puppet()))
  assert.deepEqual(rest, Array(11).fill(expected))
})

function groupFight(type, second = 1) {
  const sim = new Simulation([{ hero: 9 }, null, null, null, null, { hero: type }, { hero: second }, { hero: 8 }])
  const [h, foe, other, kite] = sim.heroes
  Object.assign(h, { x: 70, y: 75, shards: 50 })
  Object.assign(foe, { x: 75, y: 75 })
  sim.input(h.id, { autoLearn: true })
  while (h.level < 9) sim.gainXp(h, h.nextXp)
  function play(data, frames) {
    sim.input(h.id, data)
    const events = []
    for (let i = 0; i < frames; i++) {
      sim.tick()
      events.push(...sim.events)
    }
    return events
  }
  play({ mask: foe.id, cast: { skill: 0, x: 3, y: 0 } }, 6)
  return { h, foe, other, kite, play, p: sim.byId.get(h.puppetId) }
}

test('reverting during a kick preserves its collision width and reduced damage', () => {
  const { foe, other, kite, play, p } = groupFight(6)
  Object.assign(other, { x: 110, y: 95 })
  Object.assign(kite, { x: 78, y: 75 })
  const kick = play({ cast: { skill: 2, x: 2, y: 0, target: foe.id } }, 6)
  assert.ok(kick.some(e => e.kind === 'tideHit' && e.target === foe.id && e.flight > 0))
  const hits = play({ mask: null }, 19).filter(e => e.kind === 'damage' && e.src === p.id)
  assert.ok(isDoll(p))
  assert.deepEqual(hits.map(e => [e.target, e.value]), [[kite.id, 60]])
  assert.ok(kite.airborne > 0)
  assert.equal(other.airborne, 0)
})

test('five cuts keep their mask damage on expiry and stop granting stars to the ordinary puppet', () => {
  const { foe, other, kite, play, p } = groupFight(7)
  Object.assign(other, { x: 76, y: 75 })
  Object.assign(kite, { x: 77, y: 75 })
  play({}, Math.round((p.maskTime - 1) * 20))
  for (const x of [5, -5]) play({ cast: { skill: 0, x, y: 0 } }, 4)
  assert.equal(p.stars, 6)
  const cuts = play({ cast: { skill: 2, x: 5, y: 0 } }, 30)
  const hits = cuts.filter(e => e.kind === 'damage' && e.src === p.id && e.target === foe.id)
  assert.deepEqual(hits.map(e => e.value), [13, 13, 13, 13, 13])
  assert.ok(isDoll(p))
  assert.equal(p.stars, 0)
})

test('an arrow in flight earns shards without applying the next mask’s burn or star passive', () => {
  for (const type of [5, 7]) {
    const { h, foe, other, play, p } = groupFight(1, type)
    foe.x = 78.5
    h.shards = 50
    const shot = play({ attack: true, target: foe.id }, 3).find(e => e.kind === 'attack')
    assert.ok(shot.flight > 0.05)
    play({ mask: null }, 1)
    const events = play({ mask: other.id }, 16)
    assert.equal(p.type, type)
    assert.equal(h.shards, 3)
    assert.equal(events.filter(e => e.kind === 'damage' && e.target === foe.id).length, 1)
    if (type === 5) assert.equal(p.burnCd, 0)
    else assert.equal(p.stars, 0)
  }
})

test('delayed item missiles still use mask damage after reverting', () => {
  const { sim, foe, input, cast, puppet } = duel(2)
  Object.assign(foe, { items: [6655], stacks: [1] })
  sim.refresh(foe)
  input({ mask: foe.id })
  cast(0)
  const hits = events => events.filter(e => e.kind === 'damage' && e.target === foe.id).map(e => e.value)
  assert.deepEqual(hits(cast(0, 3, 8)), [129, 31])
  assert.deepEqual(hits(input({ mask: null }, 30)), [6, 6, 6, 6, 6])
  assert.ok(isDoll(puppet()))
})

test('burn effects on copied equipment pulse six times over three seconds', () => {
  const { sim, foe, input, cast, run } = duel(2)
  Object.assign(foe, { items: [6653], stacks: [1] })
  sim.refresh(foe)
  input({ mask: foe.id })
  cast(0)
  cast(0, 3, 8)
  const burn = run(70).filter(e => e.kind === 'damage' && e.target === foe.id)
  assert.deepEqual(burn.map(e => e.value), [3, 4, 4, 3, 4, 4])
})

test('armor shred and shield reduction expire on the puppet without switching masks', () => {
  const { sim, foe, input, cast, puppet, snapshot, run } = duel(1)
  input({ mask: foe.id })
  cast(0)
  const before = snapshot().armor
  Object.assign(foe, { dummy: false, items: [3071, 6695], stacks: [1, 1] })
  sim.refresh(foe)
  sim.input(foe.id, { attack: true, target: puppet().id })
  run(6)
  sim.input(foe.id, { stop: true })
  assert.ok(snapshot().armor < before)
  assert.equal(puppet().gear.shieldCut, 0.35)
  run(60)
  assert.equal(puppet().gear.shieldCut, 0)
  assert.ok(snapshot().armor < before)
  run(60)
  assert.equal(snapshot().armor, before)
  assert.equal(puppet().type, 1)
})
