import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { cast, passive } from '../server/abilities.js'
import { applySummoner } from '../server/summoners.js'
import { canAttack, canTargetSpell, destination } from '../shared/aim.js'
import { blocked, clearLine, map } from '../shared/map.js'
import { heroes, manaCost, skillFor } from '../shared/data.js'

const physical = (raw, armor) => Math.round(raw * 100 / (100 + armor))

function duel(foeType = 0, extras = 0) {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 7, bot: false }
  seats[5] = { hero: foeType, bot: false }
  for (let i = 0; i < extras; i++) seats[6 + i] = { hero: 0, bot: false }
  const sim = new Simulation(seats)
  const [h, foe] = sim.heroes
  for (const u of [h, foe]) {
    while (u.level < 6) sim.gainXp(u, u.nextXp)
    for (const learn of [0, 1, 2, 3]) sim.input(u.id, { learn })
  }
  // Open bank south of the brush, where both duelists have sight.
  Object.assign(h, { x: 60, y: 63, angle: 0 })
  Object.assign(foe, { x: h.x + 2, y: h.y })
  const advance = n => {
    const hits = []
    for (let i = 0; i < n; i++) {
      sim.tick()
      for (const e of sim.events) if (e.kind === 'damage' && e.target === foe.id) hits.push(e.value)
    }
    return hits
  }
  const fill = () => { for (let i = 0; i < 6; i++) passive(sim, h, foe) }
  return { sim, h, foe, advance, fill }
}

test('stars exclude structures, refresh on contact and unlock R without stacking attack power twice', () => {
  const { sim, h, foe, advance, fill } = duel()
  const { atk, mana } = h
  passive(sim, h, sim.cores[1])
  assert.equal(h.stars, 0)
  passive(sim, h, sim.units.find(u => u.kind === 'monster'))
  assert.equal(h.stars, 1)
  advance(60)
  assert.equal(h.stars, 0)
  for (let i = 0; i < 5; i++) passive(sim, h, foe)
  assert.ok(!cast(sim, h, 2, 4, 0))
  assert.deepEqual([h.cd[2], h.mana, h.atk], [0, mana, atk])
  advance(59)
  passive(sim, h, foe)
  assert.deepEqual([h.stars, h.starTime, h.atk], [6, 5, atk + 17])
  advance(99)
  fill()
  assert.equal(h.atk, atk + 17)
  sim.haste(h, 0.2, 1)
  assert.equal(h.atk, atk + 17)
  advance(100)
  assert.deepEqual([h.stars, h.atk], [0, atk])
})

test('Q awards one star per enemy hit, never on return, and charges only once', () => {
  const { sim, h, foe, advance } = duel()
  const { x, y } = h
  const extra = sim.add({ kind: 'minion', type: 'melee', hp: 400, team: 1, x: x + 3.7, y, r: 0.4 })
  h.mana = 45
  assert.ok(cast(sim, h, 0, 9, 0))
  assert.deepEqual([h.x, h.mana, h.stars, h.recast[0]], [x + 6.4, 0, 2, 5])
  assert.deepEqual([foe.stun, extra.stun, extra.hp], [0.5, 0.5, 350])
  assert.equal(manaCost(h, 0), 0)
  assert.equal(skillFor(h, 0), heroes[7].skills[0])
  assert.ok(cast(sim, h, 0, x + 1.4 - h.x, 0))
  assert.ok(skillFor(h, 0).second)
  const hp = foe.hp
  assert.ok(cast(sim, h, 0))
  assert.deepEqual([h.x, h.y, h.mana, h.stars, h.cd[0], foe.hp], [x, y, 0, 4, 12, hp])
  assert.ok(!h.returning && !h.anchor)
  assert.equal(manaCost(h, 0), 45)
  assert.ok(!cast(sim, h, 0))
  advance(1)
  assert.ok(h.cd[0] < 12)
})

test('Q crosses the boar ridge from the river, back through the wall and home on either side of the map', () => {
  for (const mirror of [false, true]) {
    const side = n => mirror ? map.size - n : n
    const origin = { x: side(35.23), y: side(54.76) }
    const camp = map.camps.find(p => p.x === side(23.75) && p.y === side(56.875))
    for (const aim of [camp, { x: camp.x, y: origin.y }, { x: side(32.125), y: origin.y }]) {
      const { sim, h } = duel()
      Object.assign(h, origin)
      assert.ok(!blocked(h.x, h.y, h.r))
      const through = (dx, dy) => {
        const end = destination(h, skillFor(h, 0), dx, dy)
        assert.ok(!clearLine(h, end, 0))
        assert.ok(Math.hypot(end.x - h.x, end.y - h.y) <= 6.4 + 1e-8)
        assert.ok(cast(sim, h, 0, dx, dy))
        assert.deepEqual([h.x, h.y], [end.x, end.y])
        assert.ok(!blocked(h.x, h.y, h.r))
      }
      through(aim.x - h.x, aim.y - h.y)
      assert.ok(side(h.x) < 30 && clearLine(h, camp, h.r))
      through((origin.x - h.x) / 2, (origin.y - h.y) / 2)
      assert.ok(side(h.x) > 34)
      assert.ok(cast(sim, h, 0))
      assert.deepEqual([h.x, h.y], [origin.x, origin.y])
    }
  }
})

test('Q keeps precise short landings and stops before a ridge too wide for its range', () => {
  const { h } = duel()
  Object.assign(h, { x: 35, y: 50.125 })
  const q = skillFor(h, 0)
  assert.deepEqual(destination(h, q, -1, 0), { x: 34, y: h.y })
  const end = destination(h, q, -4, 0)
  assert.ok(clearLine(h, end, h.r) && end.x > 32.375 && end.x < h.x)
})

test('Q crosses thin walls, starts cooldown on either timeout and drops a stale Q2 order', () => {
  for (const second of [false, true]) {
    const { sim, h, advance } = duel()
    Object.assign(h, map.spawns[0], { gold: 1500 })
    sim.buy(h, 3133)
    Object.assign(h, { x: 45.5, y: 92.75 })
    const landing = { x: h.x + 4, y: h.y }
    assert.ok(!blocked(h.x, h.y, h.r))
    assert.ok(!clearLine(h, landing))
    assert.ok(cast(sim, h, 0, 4, 0))
    assert.equal(h.x, landing.x)
    assert.ok(!blocked(h.x, h.y, h.r))
    assert.equal(h.stars, 0)
    advance(99)
    if (second) {
      assert.ok(cast(sim, h, 0, 0, -3))
      assert.equal(h.recast[0], 5)
      advance(99)
    }
    sim.input(h.id, { cast: { skill: 0, x: 2, y: 0 } })
    advance(1)
    assert.ok(Math.abs(h.cd[0] - 12 * 100 / 110) < 1e-6)
    assert.ok(!h.returning && !h.anchor && !h._input.casts.size)
  }
})

test('W removes slows and roots, avoids a projectile and blocks one capped hit before ordinary shields', () => {
  const { sim, h, foe, advance } = duel(1)
  foe.x = 66
  sim.input(foe.id, { target: h.id, attack: true })
  advance(4)
  assert.ok(sim.events.some(e => e.kind === 'attack' && e.flight > 0))
  sim.input(foe.id, { stop: true })
  sim.slow(h, 0.6, 2)
  h.root = 1
  assert.ok(cast(sim, h, 3))
  assert.equal(h.cd[3], 20)
  assert.equal(h.stars, 0, 'casting W with no target in the circle gives no stars')
  assert.ok(!h.root && !h._slow && !canAttack(foe, h))
  assert.ok(!canTargetSpell(foe, { target: 'hero' }, h))
  sim.stun(h, 2)
  sim.slow(h, 0.4, 1)
  advance(6)
  assert.ok(!h.stun && !h._slow && h.untargetable && h.hp === h.maxHp)
  advance(1)
  assert.equal(h.untargetable, 0)
  assert.equal(h.field.guard, 75)
  sim.shield(h, 30, 2)
  assert.equal(sim.damage(foe, h, 140, true), 35)
  assert.equal(h.shield, 0)
  assert.equal(sim.damage(foe, h, 40), physical(40, h.armor))
})

test('W edge hits once, reduces armor by 25% for three seconds and protects only inside', () => {
  const { sim, h, foe, advance } = duel()
  const armor = foe.armor
  assert.ok(cast(sim, h, 3))
  assert.equal(foe.maxHp - foe.hp, physical(35, armor))
  assert.equal(h.stars, 1)
  advance(7)
  h.x = 55
  assert.equal(sim.damage(foe, h, 40), physical(40, h.armor))
  h.x = 60
  assert.equal(sim.damage(foe, h, 40), 0)
  assert.equal(sim.damage(foe, h, 40), physical(40, h.armor))
  foe.x = 63.2
  assert.deepEqual(advance(1), [physical(65, armor * 0.75)])
  assert.equal(foe._slow, 0.9)
  assert.equal(h.stars, 2)
  assert.equal(sim.damage(h, foe, 100), physical(100, armor * 0.75))
  assert.equal(sim.damage(h, foe, 100, false, 0, { kind: 'spell', type: 'magic' }), physical(100, foe.mr))
  foe.x = 61.5
  assert.deepEqual(advance(1), [])
  foe.x = 63.2
  assert.deepEqual(advance(10), [])
  assert.equal(h.stars, 2)
  advance(50)
  assert.ok(!foe.buffs.fracture && !foe._slow && !h.field)
  assert.equal(sim.damage(h, foe, 100), physical(100, armor))
})

test('W marks both impacts, but the slow marker follows only the resisted rim slow', () => {
  const { sim, h, foe, advance } = duel()
  const marker = () => sim.snapshot(0).units.find(u => u.id === foe.id).ringSlow
  const bolts = () => sim.events.filter(e => e.kind === 'damage' && e.skill === 3 && e.target === foe.id)
  foe.gearStats.tenacity = .3
  assert.ok(cast(sim, h, 3))
  assert.equal(bolts().length, 1)
  assert.equal(marker(), undefined)
  foe.x = 63.2
  advance(1)
  assert.equal(bolts().length, 1)
  assert.equal(marker(), .7)
  sim.slow(foe, .2, 3, h)
  advance(7)
  assert.equal(marker(), .35)
  advance(7)
  assert.equal(marker(), undefined)
  assert.ok(foe._slow && foe.buffs.fracture)
})

test('W slow feedback respects vision, cleanse and a fresh unrelated slow', () => {
  const { sim, h, foe } = duel()
  foe.x = 63.2
  assert.ok(cast(sim, h, 3))
  const marker = team => sim.snapshot(team).units.find(u => u.id === foe.id).ringSlow
  assert.equal(marker(0), 1)
  assert.equal(h.stars, 2)
  Object.assign(h, map.spawns[0])
  assert.equal(marker(0), undefined)
  assert.equal(marker(1), 1)
  applySummoner(sim, foe, 'cleanse')
  assert.equal(marker(1), undefined)
  sim.slow(foe, .35, 3, h)
  assert.ok(foe._slow)
  assert.equal(marker(1), undefined)
})

test('W hits lane and jungle units but does not mark slow-immune bosses', () => {
  const { sim, h, foe } = duel()
  foe.x = 70
  sim.spawnWave()
  const soldier = sim.units.find(u => u.kind === 'minion' && u.team === 1)
  Object.assign(soldier, { x: 63.2, y: 63 })
  sim.spawnMonster({ kind: 'small', x: 60, y: 66.2 })
  sim.spawnMonster({ kind: 'dragon', x: 56.8, y: 63 })
  const [monster, dragon] = sim.units.slice(-2)
  assert.ok(cast(sim, h, 3))
  const { units, events } = sim.snapshot(0)
  for (const u of [soldier, monster, dragon]) {
    assert.ok(events.some(e => e.kind === 'damage' && e.target === u.id && e.skill === 3))
    assert.equal(units.find(t => t.id === u.id).ringSlow, u === dragon ? undefined : 1)
  }
})

test('E resets the attack interval, survives a cancelled swing and gives one normal star on release', () => {
  const { sim, h, foe, advance } = duel()
  Object.assign(h, map.spawns[h.team], { gold: 1500 })
  sim.buy(h, 1038)
  Object.assign(h, { x: 60, y: 63 })
  assert.equal(h.atk - h.baseAtk, 40)
  h.attackCd = 0.8
  foe.x = 64
  sim.input(0, { cast: { skill: 1, x: 0, y: 0 } })
  advance(1)
  assert.equal(h.cd[1], 9)
  assert.deepEqual([h.attackCd, h.empower, h.range, h.stars], [0, 3, 4.2, 0])
  sim.input(0, { attack: true, target: 5 })
  advance(1)
  sim.input(0, { stop: true })
  assert.ok(h.empower && !h._swing)
  sim.input(0, { attack: true, target: 5 })
  assert.deepEqual(advance(4), [physical(h.atk + 30 + 0.5 * 40, foe.armor)])
  assert.ok(sim.events.some(e => e.kind === 'attack' && e.empowered))
  assert.deepEqual([h.empower, h.range, h.stars], [0, heroes[7].range, 1])
  h.cd[1] = 0
  sim.input(0, { stop: true })
  assert.ok(cast(sim, h, 1))
  advance(60)
  assert.deepEqual([h.empower, h.range], [0, heroes[7].range])
})

test('a blocked dash or ring neither grants a star nor applies crowd control or armor reduction', () => {
  for (const slot of [0, 3]) {
    const { sim, h, foe } = duel()
    Object.assign(foe, map.spawns[1], { gold: 2000 })
    sim.buy(foe, 4632)
    Object.assign(foe, { x: 63.2, y: h.y })
    assert.ok(cast(sim, h, slot, 4, 0))
    assert.ok(foe.gearCd[4632] > 0)
    assert.equal(foe.hp, foe.maxHp)
    assert.ok(!foe.stun && !foe._slow && !foe.buffs.fracture)
    assert.ok(!sim.events.some(e => e.kind === 'damage' && e.target === foe.id && e.skill === 3))
    assert.equal(sim.snapshot(0).units.find(u => u.id === foe.id).ringSlow, undefined)
    assert.equal(h.stars, 0)
  }
})

test('R spends six stars, counts its own hits and applies per-cut hero falloff in a fixed direction', () => {
  const { sim, h, foe, advance, fill } = duel(0, 3)
  const creep = sim.units.find(u => u.kind === 'monster')
  Object.assign(creep, { x: h.x + 3, y: h.y, stun: 2 })
  const extra = sim.heroes.slice(2)
  extra.forEach((u, i) => Object.assign(u, { x: 58, y: h.y + i }))
  const { atk } = h
  fill()
  assert.ok(cast(sim, h, 2, 4, 0))
  assert.deepEqual([h.stars, h.atk, h.untargetable], [2, atk, 1.5])
  assert.ok(!cast(sim, h, 4, 0, 4))
  assert.equal(sim.damage(foe, h, 1000), 0)
  const hit = 40 + 0.35 * 17
  assert.equal(foe.maxHp - foe.hp, physical(hit, foe.armor))
  assert.equal(creep.maxHp - creep.hp, physical(hit, creep.armor))
  assert.equal(extra[0].hp, extra[0].maxHp)
  sim.input(0, { x: -1, y: 0 })
  for (const [i, scale] of [0.85, 0.7, 0.7, 1].entries()) {
    if (i < 3) extra[i].x = 64
    else for (const u of extra) u.x = 58
    assert.deepEqual(advance(5), [])
    assert.deepEqual(advance(1), [physical(hit * scale, foe.armor)])
    assert.equal(h.x, 60)
  }
  assert.deepEqual(advance(5), [])
  assert.ok(h.untargetable && h.x === 60)
  assert.deepEqual(advance(1), [])
  assert.ok(!h.untargetable && h.x < 60)
  assert.ok(Math.abs(h.cd[2] - (95 - 1.5)) < 1e-6)
  assert.equal(h.stars, 6)
  assert.ok(!cast(sim, h, 2), 'reaching six again cannot bypass cooldown')
})

test('W grants its sixth star only on contact and a single-target R builds exactly five new stars', () => {
  const { sim, h, foe, advance } = duel()
  for (let i = 0; i < 4; i++) passive(sim, h, foe)
  assert.ok(cast(sim, h, 3))
  advance(8)
  assert.equal(h.stars, 5)
  assert.ok(!cast(sim, h, 2, 1, 0))
  foe.x = 63.2
  advance(1)
  assert.equal(h.stars, 6)
  assert.ok(cast(sim, h, 2, 1, 0))
  assert.equal(h.stars, 1)
  advance(30)
  assert.equal(h.stars, 5)
})

test('R matches the wide arc, including melee corners and grazing hits but excluding the rear', () => {
  const { sim, h, fill } = duel()
  const probe = (along, side) => sim.add({
    kind: 'minion', type: 'melee', team: 1, hp: 300, r: 0.1, x: h.x - side, y: h.y + along,
  })
  const inside = [probe(6.65, 0), probe(5.6, -3.2), probe(4.5, 2.9), probe(0, -1.8)]
  const outside = [probe(6.75, 0), probe(6.4, 2.2), probe(5.7, 3.5), probe(1, 2.3), probe(-0.2, 0)]
  fill()
  assert.ok(cast(sim, h, 2, 0, 1))
  for (const target of inside) assert.ok(target.hp < 300)
  for (const target of outside) assert.equal(target.hp, 300)
})

test('a tapped R favours a reachable enemy over a low-health hero beyond its arc', () => {
  const { sim, h, foe, fill } = duel(0, 1)
  Object.assign(foe, { x: h.x + 7.5, hp: 15 })
  const near = Object.assign(sim.heroes[2], { x: h.x, y: h.y + 6.3 })
  fill()
  assert.ok(cast(sim, h, 2))
  assert.ok(near.hp < near.maxHp)
  assert.equal(foe.hp, 15)
})

test('W can evade a pending kick but cannot be started while stunned', () => {
  const { sim, h, foe, advance } = duel(6)
  sim.stun(h, 0.1)
  assert.ok(!cast(sim, h, 3))
  advance(2)
  assert.ok(cast(sim, foe, 2, -2, 0))
  assert.ok(h.root)
  assert.ok(cast(sim, h, 3))
  advance(6)
  assert.ok(!h.airborne && !h.root && h.hp === h.maxHp)
})

test('an empty W avoids an incoming wave without earning a star or revealing the caster with a mark', () => {
  const { sim, h, foe, advance } = duel(6)
  foe.x = 66
  assert.ok(cast(sim, foe, 0, -6, 0))
  advance(6)
  assert.ok(foe._wave)
  assert.ok(cast(sim, h, 3))
  advance(7)
  assert.equal(h.hp, h.maxHp)
  assert.equal(h.stars, 0)
  assert.equal(foe.qTarget, null)
  assert.equal(foe.recast[0], 0)
})

test('Q never reveals a landing in brush, but visible ground markers outlast sight of their owner', () => {
  const { sim, h, foe, advance } = duel()
  const { x, y } = map.brush[12]
  const start = { x: x + 3, y: y + 3 }
  Object.assign(h, start)
  Object.assign(foe, { x: x + 7, y: y + 6 })
  assert.ok(sim.visible(1, h))
  assert.ok(cast(sim, h, 3))
  advance(8)
  assert.ok(cast(sim, h, 0, -3, -3))
  const { units, events } = sim.snapshot(1)
  assert.ok(units[0].hidden)
  assert.deepEqual([units[0].x, units[0].y], [-1, -1])
  assert.deepEqual(units[0].anchor, start)
  assert.deepEqual([units[0].field.x, units[0].field.y], [start.x, start.y])
  assert.ok(!events.some(e => e.kind === 'cast' && e.skill === 0))
  foe.x = start.x + 17
  const hidden = sim.snapshot(1).units[0]
  assert.equal(hidden.field, null)
  assert.equal(hidden.anchor, null)
})

test('death ends star buffs and the two-step window, and fog hides the return address', () => {
  const { sim, h, foe, advance, fill } = duel()
  const { x, y } = map.brush[12]
  Object.assign(h, { x, y })
  Object.assign(foe, { x: x + 7, y: y + 6 })
  assert.ok(!sim.visible(1, h))
  assert.ok(cast(sim, h, 0, 4, 4))
  assert.ok(cast(sim, h, 0, 3, 3))
  assert.ok(sim.visible(1, h))
  assert.equal(sim.snapshot(1).units[0].anchor, null)
  assert.ok(sim.snapshot(0).units[0].anchor)
  assert.ok(cast(sim, h, 0))
  assert.ok(!sim.snapshot(1).events.some(e => e.kind === 'cast' && e.second))
  h.cd[0] = 0
  assert.ok(cast(sim, h, 0, 2, 2))
  assert.ok(cast(sim, h, 1))
  fill()
  sim.damage(foe, h, 9999)
  assert.ok(h.cd[0] && !h.stars && !h.anchor && !h.empower)
  advance(230)
  assert.ok(h.hp && !h.stars && h.atk === h.baseAtk && h.range === heroes[7].range)
})
