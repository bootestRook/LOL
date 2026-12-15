import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { cast } from '../server/abilities.js'
import { blocked, clearLine, map } from '../shared/map.js'
import { manaCost, skillFor } from '../shared/data.js'
import { castDuration } from '../client/effects/casts.js'

const mitigated = (amount, resist) => Math.round(amount * 100 / (100 + resist))
const damageTo = (events, target) => events.filter(e => e.kind === 'damage' && e.target === target.id).map(e => e.value)
const healing = (events, hero) => events.filter(e => e.kind === 'heal' && e.target === hero.id).map(e => e.value)

function match(level = 1, allyType = 1) {
  const seats = Array(10).fill(null)
  for (const [id, hero] of [[0, 6], [1, allyType], [5, 0], [6, 1]]) seats[id] = { hero, bot: false }
  const sim = new Simulation(seats)
  const [h, ally, foe, other] = sim.heroes
  while (h.level < level) sim.gainXp(h, h.nextXp - h.xp)
  Object.assign(h, { x: 60, y: 60, ranks: [1, 1, 0, 1] })
  const step = (frames = 1) => {
    const events = []
    for (let i = 0; i < frames; i++) {
      sim.tick()
      events.push(...sim.events)
    }
    return events
  }
  const minion = (team, x) => sim.add({
    kind: 'minion', type: 'melee', lane: 1, team, x, y: 60, r: 0.4, hp: 650, armor: 0, mr: 0, stun: 10,
  })
  return { sim, h, ally, foe, other, step, minion }
}

test('energy stays at 200 capacity and 10 per second after levels, mana items and blue buff', () => {
  const { sim, h, step } = match()
  Object.assign(h, map.spawns[0], { level: 13, gold: 2000, mana: 40 })
  h.buffs.blue = 30
  sim.buy(h, 1027)
  sim.buy(h, 1004)
  assert.deepEqual(h.items, [1027, 1004])
  assert.deepEqual([h.maxMana, h.mana, h.manaRegen], [200, 40, 10])
  Object.assign(h, { x: 60, y: 60 })
  step(20)
  assert.equal(h.mana, 50)
  assert.ok(cast(sim, h, 3))
  assert.equal(cast(sim, h, 3), false)
  assert.equal(h.mana, 0)
  step(50)
  assert.ok(cast(sim, h, 3))
  assert.equal(h.mana, 0)
})

test('normal attacks land after the level-specific windup and stay within one tick of the sustained rate', () => {
  for (const [level, rate, windup] of [[1, 0.651, 0.3], [6, 0.7281435, 0.25]]) {
    const { sim, h, foe, step } = match(level)
    Object.assign(foe, { x: 62, y: 60 })
    assert.ok(Math.abs(1 / h.interval - rate) < 1e-7)
    sim.input(h.id, { attack: true, target: foe.id })
    const hits = []
    for (let frame = 1; frame <= 300 && hits.length < 10; frame++) {
      step()
      if (sim.events.some(e => e.kind === 'attack' && e.src === h.id)) hits.push(frame)
    }
    assert.equal(hits.length, 10)
    assert.equal(hits[0], 1 + windup * 20)
    hits.forEach((frame, i) => assert.ok(Math.abs(frame - hits[0] - i * 20 / rate) < 1))
  }
})

test('an attack-speed aura slows both the starting rate and all bonuses, including 双潮', () => {
  // 望舒 starts at 0.658 but gains only 0.625 attacks/sec per 100% bonus.
  const { sim, h, foe, ally, step } = match(6, 2)
  foe.gold = 2500
  sim.buy(foe, 3110)
  sim.buy(ally, 1042)
  Object.assign(ally, { x: 63, y: 63 })
  const rate = 1 / h.interval, allyRate = 1 / ally.interval
  assert.ok(Math.abs(allyRate - (0.658 + 0.625 * 0.1)) < 1e-7)
  Object.assign(foe, { x: 63, y: 60 })
  step()
  assert.ok(Math.abs(1 / h.interval - rate * 0.8) < 1e-7)
  assert.ok(Math.abs(1 / ally.interval - allyRate * 0.8) < 1e-7)
  assert.ok(cast(sim, h, 3))
  const boosted = rate + 0.4 * 0.651
  assert.ok(Math.abs(1 / h.interval - boosted * 0.8) < 1e-7)
  step()
  assert.ok(Math.abs(1 / h.interval - boosted * 0.8) < 1e-7)
  Object.assign(foe, map.spawns[1])
  step()
  assert.ok(Math.abs(1 / h.interval - boosted) < 1e-7)
  assert.ok(Math.abs(1 / ally.interval - allyRate) < 1e-7)
  step(60)
  assert.ok(Math.abs(1 / h.interval - rate) < 1e-7)
})

test('each cast refreshes two faster attacks, with separate first and second energy returns', () => {
  for (const [level, first] of [[1, 20], [6, 20], [7, 30], [12, 30], [13, 40]]) {
    const { sim, h, foe, step } = match(level)
    h.mana = 100
    Object.assign(foe, { x: 62, y: 60 })
    const normal = h.interval
    assert.ok(cast(sim, h, 3))
    assert.equal(h.mana, 50)
    assert.equal(h.flurry, 2)
    const boosted = h.interval
    if (level === 6) assert.ok(Math.abs(1 / boosted - 0.9885435) < 1e-7)
    sim.input(h.id, { attack: true, target: foe.id })
    const hits = []
    for (let frame = 1; frame <= 60 && hits.length < 3; frame++) {
      step()
      if (sim.events.some(e => e.kind === 'attack' && e.src === h.id))
        hits.push({ frame, energy: h.mana - 0.5 * frame, stacks: h.flurry })
    }
    assert.deepEqual(hits.map(e => [e.energy, e.stacks]), [[50 + first, 1], [50 + first * 1.5, 0], [50 + first * 1.5, 0]])
    if (level <= 6) assert.equal(hits[0].frame, 1 + 0.2 * 20)
    assert.equal(hits[1].frame - hits[0].frame, Math.ceil(boosted * 20))
    assert.ok(hits[1].frame - hits[0].frame < hits[2].frame - hits[1].frame)
    assert.equal(h.interval, normal)
    const energy = h.mana
    assert.ok(cast(sim, h, 3))
    assert.equal(h.mana, energy - 25)
    assert.equal(h.flurry, 2)
    sim.input(h.id, { stop: true })
    step(60)
    assert.equal(h.flurry, 0)
  }
})

test('Q preserves the windup and range, and the client trail ends with the faster projectile', () => {
  const { sim, h, step } = match()
  const q = skillFor(h, 0)
  assert.equal(q.windup, .25)
  assert.equal(q.range, 9.6)
  assert.equal(q.projectileSpeed, 21.6)
  assert.ok(cast(sim, h, 0, 1, 0))
  const event = sim.events.find(e => e.kind === 'cast')
  assert.ok(Math.abs(castDuration(event) - (.25 + 9.6 / 21.6)) < 1e-7)
  assert.ok(Math.abs(castDuration({ ...event, tx: 62.16 }) - .35) < 1e-7)
  step(4)
  assert.ok(!h._wave)
  step()
  assert.equal(h._wave.x, h.x)
  step(8)
  assert.ok(Math.abs(h._wave.left - .96) < 1e-7)
  step()
  assert.equal(h._wave, null)
})

test('Q travels after windup, hits only the first blocker and loses its recast when that unit dies', () => {
  const { sim, h, foe, step, minion } = match()
  Object.assign(foe, { x: 68, y: 60 })
  const q = skillFor(h, 0)
  assert.ok(cast(sim, h, 0, 1, 0))
  step(6)
  const creep = minion(1, 66)
  const contactAt = q.windup + (creep.x - h.x - creep.r - q.radius) / q.projectileSpeed
  step(Math.ceil(contactAt * 20) - sim.frame - 1)
  assert.equal(creep.hp, creep.maxHp)
  step()
  assert.equal(creep.maxHp - creep.hp, 60)
  assert.equal(foe.hp, foe.maxHp)
  assert.equal(h.qTarget, creep.id)
  assert.equal(manaCost(h, 0), 25)
  sim.damage(h, creep, creep.hp)
  step()
  assert.ok(h.cd[0] > 9)
  assert.equal(h.recast[0], 0)
  assert.equal(cast(sim, h, 0), false)
})

test('Q2 needs its marked enemy in range, tracks movement and scales with health missing on arrival', () => {
  const { sim, h, foe, step } = match()
  Object.assign(foe, { x: 68, y: 60 })
  Object.assign(h, map.spawns[0], { gold: 2000 })
  sim.buy(h, 1038)
  sim.buy(h, 1036)
  Object.assign(h, { x: 60, y: 60 })
  const raw = 60 + 0.9 * 50
  assert.ok(cast(sim, h, 0, 1, 0))
  assert.deepEqual(damageTo(step(20), foe), [mitigated(raw, foe.armor)])
  foe.y = 52
  assert.equal(cast(sim, h, 0), false)
  assert.equal(h.mana, 160)
  foe.y = 60
  assert.ok(cast(sim, h, 0))
  assert.equal(h.mana, 135)
  step(3)
  assert.ok(Math.abs(h.x - 60 - (16.2 + h.speed) * .15) < 1e-7)
  assert.equal(sim.snapshot(0).units.find(u => u.id === h.id).qTarget, foe.id)
  Object.assign(foe, { y: 57, hp: foe.maxHp / 2 })
  assert.deepEqual(damageTo(step(15), foe), [mitigated(raw * 1.5, foe.armor)])
  assert.equal(h.qTarget, null)
  assert.ok(Math.hypot(h.x - foe.x, h.y - foe.y) < 1.5)
  assert.ok(Math.abs(h.cd[0] - (10 - sim.time)) < 1e-6)
})

test('Q2 emits one impact at the moving target on the damage frame, never on an interrupted dash', () => {
  for (const outcome of ['hit', 'lethal', 'target dies', 'flash away']) {
    const { sim, h, ally, foe, step } = match()
    Object.assign(foe, { x: 68, y: 60 })
    assert.ok(cast(sim, h, 0, 1, 0))
    step(20)
    assert.ok(cast(sim, h, 0))
    const impact = e => e.kind === 'tideHit' && e.skill === 0 && e.second
    assert.ok(!sim.events.some(impact))
    let count = 0
    for (let frame = 0; frame < 12; frame++) {
      if (frame === 2) {
        assert.ok(h._dash)
        foe.y = 57
        if (outcome === 'lethal') foe.hp = 1
        if (outcome === 'target dies') sim.damage(ally, foe, foe.hp, true)
        if (outcome === 'flash away') assert.ok(cast(sim, h, 4, -1, 0))
      }
      step()
      const events = sim.snapshot(h.team).events
      const hits = events.filter(impact)
      const damage = events.find(e => e.kind === 'damage' && e.src === h.id && e.target === foe.id)
      assert.equal(hits.length, damage ? 1 : 0)
      if (!damage) continue
      count++
      const [hit] = hits
      assert.deepEqual([hit.src, hit.target, hit.x, hit.y, hit.angle], [h.id, foe.id, 68, 57, h.angle])
      assert.ok(!h._dash)
    }
    assert.equal(count, outcome === 'hit' || outcome === 'lethal' ? 1 : 0)
    if (outcome === 'lethal') assert.equal(foe.hp, 0)
  }
})

test('blind Q and E reveal only their victims as they move in brush, for three and four seconds', () => {
  for (const skill of [0, 1]) {
    const { sim, h, foe, other, step } = match()
    const { x, y } = map.brush[12]
    Object.assign(h, { x: x + 3.5, y })
    Object.assign(foe, { x, y })
    Object.assign(other, { x: x - 2.5, y: y + 2.5 })
    assert.equal(sim.visible(0, foe), false)
    assert.ok(cast(sim, h, skill, -1, 0))
    for (let i = 0; i < 15 && !sim.visible(0, foe); i++) step()
    assert.equal(sim.visible(0, foe), true)
    assert.ok(sim.snapshot(0).events.some(e => e.kind === 'damage' && e.target === foe.id))
    Object.assign(foe, { x: x - 1.5, y: y + 1.5 })
    step((skill === 0 ? 60 : 80) - 2)
    const view = sim.snapshot(0).units
    assert.equal(view.find(u => u.id === foe.id).hidden, false)
    assert.equal(view.find(u => u.id === other.id).hidden, true)
    step(3)
    assert.equal(sim.visible(0, foe), false)
    assert.equal(h.recast[skill], 0)
  }
})

test('a spell shield blocks the Q or E mark and never unlocks a recast', () => {
  for (const slot of [0, 1]) {
    const { sim, h, foe, step } = match()
    foe.gold = 2000
    sim.buy(foe, 4632)
    Object.assign(foe, { x: 63, y: 60 })
    assert.ok(cast(sim, h, slot, 1, 0))
    const events = step(15)
    assert.deepEqual(damageTo(events, foe), [])
    assert.ok(foe.gearCd[4632] > 0)
    assert.equal(foe.tideMark, undefined)
    assert.equal(h.qTarget, null)
    assert.equal(h.recast[slot], 0)
    assert.ok(h.cd[slot] > 0)
  }
})

test('missing Q and E gives the attack buff but no recast, even when an enemy arrives later', () => {
  const { sim, h, foe, step } = match()
  assert.ok(cast(sim, h, 0, 1, 0))
  step(20)
  assert.ok(cast(sim, h, 1))
  step(6)
  Object.assign(foe, { x: 62, y: 60 })
  step()
  assert.equal(h.flurry, 2)
  assert.equal(foe.hp, foe.maxHp)
  for (const slot of [0, 1]) {
    assert.equal(h.recast[slot], 0)
    assert.equal(cast(sim, h, slot), false)
  }
})

test('same-tick ward and W cross a ridge, grant a personal shield and allow W2 in flight', () => {
  const { sim, h, step } = match()
  Object.assign(h, { x: 57.5, y: 69.5 })
  const point = { x: h.x + 5, y: h.y }
  assert.ok(!blocked(h.x, h.y) && !blocked(point.x, point.y))
  assert.equal(clearLine(h, point), false)
  sim.input(h.id, { ward: point })
  sim.input(h.id, { cast: { skill: 3, target: -1 - h.id, ground: point } })
  step()
  assert.equal(h.mana, 150)
  assert.equal(h.shield, 0)
  assert.ok(skillFor(h, 3).second)
  sim.input(h.id, { cast: { skill: 3, x: 0, y: 0 } })
  step(2)
  assert.ok(h.buffs.omnivamp > 0 && h.x < point.x)
  step(10)
  assert.ok(Math.abs(h.x - point.x) < 0.1)
  assert.equal(blocked(h.x, h.y), false)
  assert.equal(h.shield, 65)
  assert.ok(Math.abs(h.cd[3] - (8 - 0.6)) < 1e-6)
})

test('Q mark survives a ward hop behind the victim, a backwards kick and a follow-up Q2', () => {
  const { sim, h, foe, step } = match(6)
  h.ranks[2] = 1
  Object.assign(foe, { x: 63, y: 60 })
  sim.input(h.id, { cast: { skill: 0, x: 1, y: 0 } })
  assert.deepEqual(damageTo(step(12), foe), [mitigated(60, foe.armor)])
  assert.equal(h.qTarget, foe.id)
  const ward = { x: 65, y: 60 }
  sim.input(h.id, { ward, cast: { skill: 3, ground: ward, target: -1 - h.id } })
  step(10)
  assert.ok(h.x > foe.x)
  assert.equal(h.qTarget, foe.id)
  sim.input(h.id, { cast: { skill: 2, target: foe.id, x: -2, y: 0 } })
  assert.deepEqual(damageTo(step(23), foe), [mitigated(155, foe.armor)])
  assert.ok(foe.x < 58)
  const raw = 60 * (2 - foe.hp / foe.maxHp)
  sim.input(h.id, { cast: { skill: 0, x: 0, y: 0 } })
  assert.deepEqual(damageTo(step(15), foe), [mitigated(raw, foe.armor)])
  assert.ok(h.x < 60)
})

test('W rejects hostile units and wards and shares its AP shield only with allied heroes', () => {
  for (const share of [false, true]) {
    const { sim, h, ally, foe, step, minion } = match()
    const target = share ? Object.assign(ally, { x: 65, y: 60 }) : minion(0, 65)
    Object.assign(foe, { x: 62, y: 60, ward: { x: 63, y: 60, id: foe.id, remaining: 60 } })
    for (const id of [foe.id, -1 - foe.id])
      assert.equal(cast(sim, h, 3, 2, 0, false, id), false)
    Object.assign(h, map.spawns[0], { gold: 1000 })
    sim.buy(h, 1052)
    sim.buy(h, 1052)
    Object.assign(h, { x: 60, y: 60 })
    assert.ok(cast(sim, h, 3, 5, 0, false, target.id))
    assert.equal(h.mana, 150)
    step(12)
    assert.equal(h.shield, 93)
    assert.equal(target.shield, share ? 93 : 0)
    step(48)
    assert.equal(h.shield, 0)
    assert.equal(h.recast[3], 0)
    assert.ok(Math.abs(h.cd[3] - (8 - 3)) < 1e-6)
  }
})

test('W2 heals fully on single hits, less on area damage to minions and monsters, never on Ignite or Smite', () => {
  for (const monster of [false, true]) {
    const { sim, h, foe, minion, step } = match()
    Object.assign(foe, { x: 60, y: 63 })
    if (monster) sim.spawnMonster({ kind: 'red', x: 63, y: 60 })
    const creep = monster ? Object.assign(sim.units.at(-1), { stun: 10 }) : minion(1, 63)
    sim.damage(foe, h, 500)
    h.spells = [4, 6]
    assert.ok(cast(sim, h, 3) && cast(sim, h, 3))
    const wave = mitigated(60, creep.armor)
    const slam = 35 + 0.9 * h.atk
    const area = mitigated(slam, creep.mr)
    assert.ok(cast(sim, h, 0, 1, 0))
    assert.deepEqual(healing(step(15), h), [Math.round(wave * 0.1)])
    assert.ok(cast(sim, h, 1))
    assert.deepEqual(healing(step(6), h), [Math.round(mitigated(slam, foe.mr) * 0.1), Math.round(area * 0.1 / 3)])
    const healed = h.hp
    assert.ok(cast(sim, h, 4, 0, 3))
    assert.ok(cast(sim, h, 5, 3, 0))
    assert.equal(creep.maxHp - creep.hp, wave + area + 450)
    assert.equal(h.hp, healed)
    assert.deepEqual(healing(step(60), h), [])
    assert.ok(!h.buffs.omnivamp)
  }
})

test('E2 requires a nearby marked enemy, ignores later arrivals and wears off gradually', () => {
  const { sim, h, foe, other, step } = match()
  Object.assign(foe, { x: 62, y: 60 })
  assert.ok(cast(sim, h, 1))
  step(4)
  assert.equal(foe.hp, foe.maxHp)
  step()
  assert.equal(foe.maxHp - foe.hp, mitigated(35 + 0.9 * h.atk, foe.mr))
  assert.equal(cast(sim, h, 1), false)
  step(2)
  Object.assign(other, { x: 60, y: 62 })
  foe.x = 66
  assert.equal(cast(sim, h, 1), false)
  foe.x = 64.3
  assert.ok(cast(sim, h, 1))
  const speed = () => sim.snapshot(0).units.find(u => u.id === foe.id).speed
  assert.ok(Math.abs(speed() / foe.speed - 0.65) < 0.005)
  assert.equal(other._slow, 0)
  step(40)
  assert.ok(speed() > foe.speed * 0.65 && speed() < foe.speed)
  step(40)
  assert.equal(speed(), foe.speed)
})

test('a second E with high haste clears old marks even when the new shock misses', () => {
  const { sim, h, foe, step } = match(18)
  h.ranks[1] = 5
  // Recast at 3.2s, before the first four-second mark can expire naturally.
  h.abilityHaste = 150
  Object.assign(foe, { x: 63, y: 60 })
  assert.ok(cast(sim, h, 1))
  step(8)
  assert.ok(cast(sim, h, 1))
  foe.x = 70
  step(56)
  assert.equal(foe.tideMark, h.id)
  assert.ok(cast(sim, h, 1))
  step(5)
  assert.equal(foe.tideMark, undefined)
  assert.equal(h.recast[1], 0)
})

test('E2 scales the starting slow with resistance and the decay time with tenacity', () => {
  const { sim, h, foe, step } = match()
  foe.gold = 5000
  sim.buy(foe, 3009)
  sim.buy(foe, 3053)
  Object.assign(foe, { x: 63, y: 60 })
  assert.ok(cast(sim, h, 1))
  step(8)
  assert.ok(cast(sim, h, 1))
  const initial = 0.35 * 0.75
  assert.equal(foe._slow, initial)
  step(32)
  assert.ok(Math.abs(foe._slow - initial / 2) < 1e-6)
  step(32)
  assert.equal(foe._slow, 0)
})

test('E plus a last-frame Flash marks enemies around the new position only', () => {
  const { sim, h, foe, other, step } = match()
  Object.assign(foe, { x: 58, y: 60 })
  Object.assign(other, { x: 66, y: 60 })
  sim.input(h.id, { cast: { skill: 1, x: 0, y: 0 } })
  step(5)
  sim.input(h.id, { cast: { skill: 4, x: 4, y: 0 } })
  step()
  assert.equal(foe.hp, foe.maxHp)
  assert.equal(other.maxHp - other.hp, mitigated(35 + 0.9 * h.atk, other.mr))
  assert.equal(other.tideMark, h.id)
})

test('E2 can be used during a W dash without ending it, and cleanse removes the remaining slow', () => {
  const { sim, h, ally, foe, step } = match()
  Object.assign(foe, { x: 62, y: 60, spells: [0, 7] })
  Object.assign(ally, { x: 65, y: 60 })
  assert.ok(cast(sim, h, 1))
  step(8)
  sim.input(h.id, { cast: { skill: 3, target: ally.id, x: 5, y: 0 } })
  step()
  sim.input(h.id, { cast: { skill: 1, x: 0, y: 0 } })
  step()
  assert.ok(h.recast[3] > 0 && h.recast[1] === 0)
  assert.ok(h.x < ally.x && h.x > 60)
  assert.ok(foe._slow > 0)
  assert.ok(cast(sim, foe, 5))
  step(10)
  assert.equal(foe._slow, 0)
  assert.equal(ally.shield, 65)
})

test('death clears unspent recasts and empowerment, preserving the original cooldowns', () => {
  const { sim, h, foe, step } = match()
  Object.assign(foe, { x: 63, y: 60 })
  assert.ok(cast(sim, h, 0, 1, 0))
  step(12)
  assert.ok(cast(sim, h, 1))
  step(8)
  assert.ok(cast(sim, h, 3))
  assert.ok([0, 1, 3].every(i => h.recast[i] > 0))
  sim.damage(foe, h, 3000)
  step()
  assert.equal(h.flurry, 0)
  assert.ok([0, 1, 3].every(i => !h.recast[i] && h.cd[i] > 7))
  step(121)
  assert.equal(h.hp, h.maxHp)
  assert.equal(h.mana, 200)
  assert.equal(cast(sim, h, 0), false)
})
