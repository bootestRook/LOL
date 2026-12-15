import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { map, blocked, brushAt } from '../shared/map.js'
import { ward, wardLocation } from '../shared/vision.js'
import { heroes, items, recommend, salePrice } from '../shared/data.js'
import { nextPurchase } from '../shared/shop.js'

const match = (bot = false) =>
  new Simulation(
    Array.from({ length: 10 }, (_, i) => ({
      hero: i % 5,
      lane: [1, 3, 2, 0, 4][i % 5],
      spells: bot && i % 5 === 0 ? [0, 6] : undefined,
      name: '选手' + i,
      bot,
    })),
  )
const step = (sim, ticks) => {
  for (let i = 0; i < ticks; i++) sim.tick(0.05)
}
function waitForEvent(sim, src, kind) {
  for (let i = 0; i < 12; i++) {
    sim.tick()
    const event = sim.events.find((e) => e.src === src && e.kind === kind)
    if (event) return event
  }
  assert.fail(`Missing ${kind} from unit ${src} within 0.6s`)
}

test('both spawn formations fit the fountain and leave each hero a clear footprint', () => {
  const s = match()
  for (const h of s.heroes) {
    assert.ok(!blocked(h.x, h.y, h.r))
    assert.ok(s.snapshot(h.team).units[h.id].canShop)
    for (const u of s.units) {
      if (h !== u) assert.ok(Math.hypot(h.x - u.x, h.y - u.y) > h.r + u.r)
    }
  }
})

test('ward preview matches the server cap and backs out of a solid endpoint', () => {
  const s = match()
  const h = Object.assign(s.heroes[0], { x: 60, y: 60 })
  for (const malformed of [{ x: NaN, y: 0 }, { x: 1 }, { x: 0, y: '2' }, null]) {
    s.input(h.id, { ward: malformed })
    s.tick()
    assert.equal(h.wardCd, 0)
  }
  const point = { x: 100, y: 60, id: 8, remaining: 900 }
  const expected = wardLocation(h, point)
  assert.equal(Math.hypot(h.x - expected.x, h.y - expected.y), ward.range)
  s.input(h.id, { ward: point })
  s.tick()
  const packet = JSON.parse(JSON.stringify(s.snapshot(0)))
  assert.deepEqual(packet.wards, [{ id: h.id, ...expected, remaining: ward.duration, duration: ward.duration, hp: 3, maxHp: 3, disabled: false }])
  assert.equal(packet.units[h.id].wardCd, ward.cooldown - s.time)
  assert.deepEqual(s.snapshot(1).wards, [])
  assert.equal(s.snapshot(1).units[h.id].wardCd, undefined)
  assert.ok(!packet.units.some((u) => u.kind === 'ward'))
  s.input(h.id, { ward: { x: 62, y: 64 } })
  s.tick()
  assert.equal(s.snapshot(0).wards.length, 1)
  assert.equal(h.ward.x, expected.x)
  assert.equal(packet.wards[0].remaining, ward.duration)

  const caster = Object.assign(s.heroes[1], { x: 13, y: 89 })
  const wall = { x: 18, y: 89 }
  assert.ok(blocked(wall.x, wall.y))
  const p = wardLocation(caster, wall)
  assert.ok(p.x > caster.x && p.x < wall.x)
  assert.ok(!blocked(p.x, p.y) && blocked(p.x + 0.11, p.y))
  s.input(caster.id, { ward: wall })
  s.tick()
  assert.equal(caster.ward.x, p.x)
})

test('vision follows the ward and its own brush through owner death and expires on time', () => {
  const s = match()
  s.nextWave = Infinity
  const h = Object.assign(s.heroes[0], { x: 27, y: 10 })
  const point = { x: 27, y: 6 }
  const concealed = Object.assign(s.heroes[5], { x: 29, y: 6 })
  const otherBrush = Object.assign(s.heroes[6], { x: 24, y: 6 })
  const exposed = Object.assign(s.heroes[7], { x: 30, y: 10 })
  assert.notEqual(brushAt(otherBrush.x, otherBrush.y), -1)
  assert.ok(Math.hypot(point.x - otherBrush.x, point.y - otherBrush.y) < ward.radius)
  assert.equal(brushAt(point.x, point.y), brushAt(concealed.x, concealed.y))
  assert.notEqual(brushAt(point.x, point.y), brushAt(otherBrush.x, otherBrush.y))
  assert.equal(s.visible(0, concealed), false)
  s.input(h.id, { ward: point })
  s.tick()
  s.damage(s.heroes[9], h, h.hp, true)
  assert.equal(s.visible(0, concealed), true)
  assert.equal(s.visible(0, exposed), true)
  assert.equal(s.visible(0, otherBrush), false)
  s.input(h.id, { ward: { x: 15, y: 105 } })
  s.input(1, { ward: { x: 1, y: 2 } })
  s.damage(s.heroes[9], s.heroes[1], s.heroes[1].hp, true)
  s.tick()
  assert.equal(s.snapshot(0).wards.length, 1)
  assert.equal(s.snapshot(0).units[h.id].wardCd, ward.cooldown - s.time)
  step(s, ward.duration * 20 - 2)
  assert.equal(s.visible(0, concealed), true)
  s.tick()
  assert.deepEqual(s.snapshot(0).wards, [])
  assert.equal(s.visible(0, exposed), false)
  assert.equal(s.visible(0, concealed), false)
  assert.equal(s.snapshot(0).units[h.id].wardCd, ward.cooldown - s.time)
  step(s, Math.round((ward.cooldown - s.time) * 20))
  assert.equal(h.wardCd, 0)
  s.input(h.id, { ward: map.spawns[0] })
  s.tick()
  assert.equal(s.snapshot(0).units[h.id].wardCd, ward.cooldown - .05)
})

test('seat ownership, valid partial input, auto purchase and takeover', () => {
  const s = match(),
    h = s.heroes[2]
  const x = h.x,
    y = h.y
  s.input(2, { x: 10, y: -100, gold: 9999, level: 12, buy: 999 })
  s.input(2, { x: NaN, y: Infinity, cast: { skill: 0, x: Infinity, y: 0 } })
  s.tick()
  assert.ok(Math.abs(Math.hypot(h.x - x, h.y - y) - 0.05 * h.speed) < 1e-6)
  assert.equal(h.level, 1)
  assert.equal(h.gold, 500)
  assert.equal(h.cd[0], 0)
  s.input(2, { x: 0, y: 0, auto: true })
  const initialSpeed = h.speed
  const first = nextPurchase(h)
  assert.equal(first, 1001)
  assert.ok(items[recommend(h.type)[0]].from.includes(first))
  step(s, 360)
  assert.deepEqual(h.items, [first])
  assert.equal(h.gold, 500 + 3 * 18 - 300)
  assert.ok(h.speed > initialSpeed)
  s.input(2, { auto: false, x: 1, attack: true })
  s.setBot(2, true)
  assert.ok(h.auto && h.autoLearn)
  step(s, 8)
  s.setBot(2, false)
  assert.ok(!h.auto && !h.autoLearn && !h.bot && !h._brain)
  assert.deepEqual(h._input, { x: 0, y: 0, attack: false, priority: 'hero', casts: new Map() })
})

test('only double-click orders buy missing components and the server prefers a finished item', () => {
  const s = match()
  const h = s.heroes[0]
  h.gold = 600
  s.input(0, { buy: 6610 })
  s.tick()
  assert.deepEqual(h.items, [])
  s.input(0, { buy: 6610, buyParts: true, auto: true })
  s.tick()
  assert.deepEqual(h.items, [1036, 2022])
  assert.equal(h.gold, 0)
  assert.equal(h.auto, false)
  assert.deepEqual(s.events.filter(e => e.kind === 'buy').map(e => e.value), [1036, 2022])
  s.input(0, { undo: true })
  s.tick()
  assert.deepEqual(h.items, [])
  assert.equal(h.gold, 600)
  h.gold = 3100
  s.input(0, { buy: 6610, buyParts: true })
  s.tick()
  assert.deepEqual(h.items, [6610])
  assert.equal(h.gold, 0)
  Object.assign(h, { x: 75, y: 75, gold: 500 })
  s.input(0, { buy: 3078, buyParts: true })
  s.tick()
  assert.deepEqual(h.items, [6610])
  assert.equal(h.gold, 500)
})

test('store enforces ownership, affordability, uniqueness and the six-slot limit', () => {
  const s = match(),
    h = s.heroes[0]
  s.input(0, { buy: 3072 })
  s.tick()
  assert.equal(h.items.length, 0)
  assert.equal(h.gold, 500)
  h.gold = 10000
  // Boots and completed legendary items are unique, loose components may repeat.
  for (const i of [1001, 1001, 3072, 3072, 3024, 1042, 1042, 1033, 1052]) {
    s.input(0, { buy: i })
    s.tick()
  }
  assert.deepEqual(h.items, [1001, 3072, 3024, 1042, 1042, 1033])
  assert.equal(h.gold, 10000 - h.items.reduce((sum, i) => sum + items[i].cost, 0))
  assert.ok(Math.abs(h.cdr - 10 / 110) < 1e-10)
  assert.equal(h.gearStats.armor, 25)
  assert.equal(h.gearStats.mr, 20)
  assert.equal(h.gearStats.attackSpeed, 0.2)
  assert.equal(h.armor, heroes[h.type].armor + 25)
  assert.equal(h.mr, heroes[h.type].mr + 20)
  assert.equal(h.lifesteal, 0.15)
  assert.equal(s.heroes[1].items.length, 0)
})

test('snapshots conceal remote movement and purchases, brush breaks sight until attack', () => {
  const s = match()
  s.input(6, { buy: 1001 })
  s.tick()
  assert.ok(s.snapshot(0).events.every((e) => e.kind !== 'buy'))
  assert.ok(s.snapshot(1).events.some((e) => e.kind === 'buy'))
  const h = Object.assign(s.heroes[2], { x: 75, y: 75 })
  const enemy = Object.assign(s.heroes[6], { x: 69, y: 70 })
  s.tick()
  const snap = s.snapshot(0)
  assert.deepEqual(snap, s.snapshot(0))
  assert.ok(snap.units[6].hidden)
  assert.equal(snap.units[6].x, -1)
  assert.equal(snap.units[6].y, -1)
  const enemyStart = enemy.x
  s.input(enemy.id, { attack: true })
  h.x = 72
  waitForEvent(s, enemy.id, 'attack')
  assert.equal(s.snapshot(0).units[6].x, enemyStart)
  assert.equal(h.hp, h.maxHp)
  s.input(enemy.id, { attack: false })
  waitForEvent(s, enemy.id, 'damage')
  assert.ok(h.hp < h.maxHp)
  assert.equal(s.snapshot(0).units[6].x, enemyStart)
  step(s, 40)
  assert.ok(!s.visible(0, enemy))
  assert.equal(snap.units[6].x, -1)
  assert.equal(snap.units[2].hp, h.maxHp)
})

test('recall interruption, shield absorption, assists and respawn lifecycle', () => {
  const s = match()
  const h = Object.assign(s.heroes[0], { x: 60, y: 60 })
  s.input(h.id, { recall: true })
  step(s, 40)
  assert.ok(h.recall > 1)
  s.shield(h, 100, 3)
  assert.equal(s.damage(s.heroes[5], h, 180), Math.round(180 * 100 / (100 + h.armor)) - 100)
  assert.equal(h.recall, 0)
  const before = s.heroes[6].gold
  s.damage(s.heroes[6], h, h.maxHp, true)
  assert.equal(s.events.find((e) => e.kind === 'kill').gold, s.heroes[6].gold - before)
  assert.equal(h.hp, 0)
  assert.equal(h.d, 1)
  assert.equal(s.heroes[5].a, 1)
  assert.equal(s.heroes[6].k, 1)
  assert.deepEqual(s.kills, [0, 1])
  assert.equal(s.damage(s.heroes[6], h, 50), 0)
  step(s, Math.round(h.respawn * 20))
  assert.equal(h.hp, h.maxHp)
  assert.ok(s.events.some((e) => e.kind === 'spawn' && e.src === 0))
  Object.assign(h, { x: 60, y: 60 })
  s.input(h.id, { recall: true })
  step(s, 80)
  assert.equal(h.recall, 0)
  const spawn = map.spawns[h.team]
  assert.ok(Math.hypot(h.x - spawn.x, h.y - spawn.y) < map.fountainRadius)
  assert.ok(s.events.some((e) => e.kind === 'recall' && e.src === 0))
})

test('a lane inhibitor protects both guards and only their destruction opens the core to a wave', () => {
  const s = match()
  const h = s.heroes[0]
  const lane = s.structures.filter((u) => u.kind === 'tower' && u.team === 1 && u.lane === 1)
  const inhibitor = s.inhibitors.find(u => u.team === 1 && u.lane === 1)
  assert.equal(s.inhibitors.length, 6)
  assert.equal(inhibitor.tier, undefined)
  assert.equal(inhibitor.range, 0)
  assert.equal(inhibitor.maxHp, 2800)
  assert.equal(inhibitor.maxHp + lane[2].maxHp, 8400)
  const guards = s.structures.filter(u => u.team === 1 && u.tier === 4)
  const core = s.cores[1]
  assert.equal(guards.length, 2)
  assert.ok(guards.every(t => t.kind === 'tower' && t.lane === null))
  assert.equal(s.damage(h, lane[0], 500), 0)
  s.spawnWave()
  const escort = s.units.find((u) => u.team === 0 && u.kind === 'minion')
  const escortTo = (t) => {
    escort.x = t.x
    escort.y = t.y
    for (const u of s.structures) if (u.hp) s.updateTower(u)
  }
  escortTo(lane[1])
  assert.ok(lane[1].locked)
  escortTo(inhibitor)
  assert.ok(inhibitor.locked)
  assert.equal(s.damage(h, inhibitor, 500), 0)
  assert.equal(inhibitor.target, null)
  escortTo(core)
  for (const t of [...guards, core]) {
    assert.ok(t.locked)
    assert.equal(s.damage(h, t, 500), 0)
  }
  for (const tower of lane) {
    escortTo(tower)
    assert.ok(!tower.locked)
    assert.equal(s.damage(h, tower, 99999), tower.maxHp)
  }
  escortTo(core)
  assert.ok(guards.every(t => t.locked))
  assert.ok(inhibitor.locked)
  escortTo(inhibitor)
  assert.ok(!inhibitor.locked)
  const gold = s.heroes.map(u => u.gold)
  assert.equal(s.damage(h, inhibitor, inhibitor.hp), inhibitor.maxHp)
  assert.deepEqual(s.heroes.map(u => u.gold), gold)
  assert.ok(s.events.some(e => e.kind === 'tower' && e.targetKind === 'inhibitor' && e.target === inhibitor.id))
  assert.ok(s.inhibitors.every(t => t === inhibitor || t.hp === t.maxHp))
  escortTo(lane[0])
  assert.ok(guards.every(t => t.locked))
  escortTo(core)
  assert.ok(guards.every(t => !t.locked))
  for (const t of guards) {
    assert.ok(core.locked)
    assert.equal(s.damage(h, core, 500), 0)
    assert.equal(s.damage(h, t, t.hp), t.maxHp)
    assert.ok(s.events.some(e => e.kind === 'tower' && e.target === t.id))
    escortTo(core)
  }
  assert.equal(s.winner, null)
  assert.ok(!core.locked)
  escortTo(lane[0])
  assert.ok(core.locked)
  escortTo(core)
  assert.equal(s.damage(h, core, core.hp), core.maxHp)
  assert.equal(s.winner, 0)
  assert.ok(s.events.some((e) => e.kind === 'tower' && e.target === core.id))
  const end = s.snapshot(0)
  s.setBot(0, true)
  s.input(0, { learn: 1 })
  step(s, 20)
  assert.deepEqual(s.snapshot(0), end)
})

test('camp timer, individual buffs and team boss buffs survive snapshot serialization', () => {
  const s = match(),
    h = s.heroes[0]
  assert.deepEqual(s.snapshot(1).epics, { dragon: 75, titan: 140 })
  const blue = s.units.find((u) => u.type === 'blue')
  s.damage(h, blue, blue.maxHp, true)
  assert.equal(h.abilityHaste, 10)
  assert.equal(h.cdr, 10 / 110)
  assert.equal(s.heroes[1].cdr, 0)
  step(s, 1500)
  assert.equal(h.cdr, 0)
  assert.ok(s.units.some((u) => u.type === 'blue' && u.id !== blue.id && u.home === blue.home))
  const dragon = s.units.find((u) => u.type === 'dragon')
  assert.equal(dragon.angle, -Math.PI / 4)
  assert.equal(s.snapshot(0).epics.dragon, 0)
  s.stun(dragon, 3)
  assert.equal(dragon.stun, 0)
  s.damage(h, dragon, dragon.maxHp, true)
  assert.equal(s.snapshot(1).epics.dragon, 100)
  assert.ok(s.heroes.every((u) => (u.team === 0) === !!u.buffs.dragon))
  assert.ok(s.snapshot(1).events.some((e) => e.kind === 'boss'))
})

test('a complete 5v5 bot match reaches a legal result with all combat systems active', (t) => {
  // Equipment grants critical strikes. Keep attack rolls reproducible for this match.
  let seed = 2624
  t.mock.method(Math, 'random', () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  })
  const s = match(true),
    seen = new Set()
  // Both junglers now carry Smite and companions. Exercise the last wave
  // phase (30:05 onward) all the way through destruction of the losing core.
  for (let i = 0; i < 20 * 60 * 45 && s.winner === null; i++) {
    s.tick()
    for (const e of s.events) seen.add(e.kind)
    if (i % 50) continue
    assert.equal(new Set(s.units.map((u) => u.id)).size, s.units.length)
    assert.ok(s.units.length < 250)
    for (const u of s.units) {
      assert.ok(u.hp >= 0 && u.hp <= u.maxHp)
      assert.ok(Number.isFinite(u.x) && Number.isFinite(u.y))
      if (u.kind === 'hero') {
        assert.ok(!blocked(u.x, u.y, u.r - 0.001))
        assert.ok(u.level >= 1 && u.level <= 18 && u.items.length <= 6)
        assert.equal(
          u.ranks.reduce((sum, r) => sum + r, u.points),
          u.level,
        )
        assert.ok(u.mana >= 0 && u.mana <= u.maxMana)
      }
    }
  }
  assert.ok(s.winner === 0 || s.winner === 1)
  for (const jungler of s.heroes.filter(h => h.lane === 1)) assert.ok(jungler.jungleTreats >= 15)
  assert.ok(['attack', 'cast', 'damage', 'heal', 'kill', 'boss', 'tower', 'buy'].every((k) => seen.has(k)))
  const defeated = s.structures.find((u) => u.kind === 'core' && !u.hp)
  assert.deepEqual([defeated.x, defeated.y], [map.cores[1 - s.winner].x, map.cores[1 - s.winner].y])
  const breached = s.inhibitors.filter(u => u.team === defeated.team && !u.hp)
  assert.ok(breached.length)
  for (const inhibitor of breached) {
    assert.ok(s.structures.some(u => u.tier === 3 && u.team === defeated.team && u.lane === inhibitor.lane && !u.hp))
  }
  assert.equal(s.structures.filter(u => u.tier === 4 && u.team === defeated.team && !u.hp).length, 2)
})

test('smart casting follows the attack order and stops targeting a hidden hero', () => {
  const s = match()
  const h = Object.assign(s.heroes[1], { x: 75, y: 75 })
  const chosen = Object.assign(s.heroes[5], { x: 75, y: 80 })
  Object.assign(s.heroes[6], { x: 77, y: 75 })
  const cast = { skill: 0, x: 0, y: 0 }
  s.input(1, { learn: 0, attack: true, target: chosen.id, cast })
  s.tick()
  assert.ok(s.events.find((e) => e.kind === 'cast').ty > 80)
  h.cd[0] = 0
  Object.assign(chosen, { x: 69, y: 70 })
  assert.ok(!s.visible(0, chosen))
  s.input(1, { cast })
  assert.ok(waitForEvent(s, 1, 'cast').tx > 80)
})

test('an explicit attack never chases or retargets, and recall cancels orders', () => {
  const s = match()
  const h = Object.assign(s.heroes[1], { x: 60, y: 60 })
  Object.assign(s.heroes[5], { x: 62, y: 60 })
  const target = Object.assign(s.heroes[6], { x: 60, y: 65 })
  s.input(1, { attack: true, target: 6 })
  s.tick()
  assert.equal(h.target, 6)
  assert.equal(target.hp, target.maxHp)
  assert.equal(waitForEvent(s, h.id, 'damage').target, 6)
  assert.ok(target.hp < target.maxHp)
  Object.assign(target, { x: 60, y: 70 })
  step(s, 22)
  assert.equal(h.target, null)
  assert.equal(h.y, 60)
  Object.assign(target, { x: 104, y: 12 })
  step(s, 22)
  assert.equal(h.target, null)
  assert.equal(s.heroes[5].hp, s.heroes[5].maxHp)
  s.input(1, { attack: true, target: 5, x: 1, y: -1 })
  s.input(1, { recall: true })
  step(s, 8)
  assert.ok(h.recall > 0)
  assert.equal(h.target, null)
  assert.equal(h.x, 60)
  s.input(1, { stop: true })
  s.tick()
  assert.equal(h.recall, 0)
})

test('a touch attack shorter than one tick lands exactly once', () => {
  const s = match()
  const h = Object.assign(s.heroes[1], { x: 60, y: 60 })
  const foe = Object.assign(s.heroes[5], { x: 64, y: 60 })
  s.input(h.id, { attack: true, target: null, priority: 'hero' })
  s.input(h.id, { attack: false, target: null })
  const hit = waitForEvent(s, h.id, 'damage')
  assert.equal(hit.value, Math.round(h.atk * 100 / (100 + foe.armor)))
  for (let i = 0; i < 36; i++) {
    s.tick()
    assert.ok(!s.events.some(e => e.src === h.id && e.kind === 'attack'))
  }
})

test('rapid skills keep input order and latest aim, skipping unusable casts within the same tick', () => {
  const s = match()
  const h = Object.assign(s.heroes[2], { x: 60, y: 60 })
  const request = (skill, x, y) => s.input(h.id, { cast: { skill, x, y } })
  const nextCasts = () => {
    s.tick()
    return s.events.filter((e) => e.kind === 'cast' && e.src === h.id)
  }
  s.input(h.id, { learn: 0 })
  request(1, 1, 0) // Unlearned.
  request(0, 3, 0)
  request(4, 2, 0)
  request(0, 0, 3)
  const first = nextCasts()
  assert.deepEqual(first.map((e) => e.skill), [0])
  assert.deepEqual([first[0].tx, first[0].ty], [60, 63])
  request(0, 1, 0) // On cooldown.
  request(5, 0, 0)
  assert.deepEqual(nextCasts().map((e) => e.skill), [4])
  assert.deepEqual(nextCasts().map((e) => e.skill), [5])
  assert.deepEqual(nextCasts(), [])
})

test('a queued ground spell stays on the cursor across a blink and a movement step', () => {
  const s = match()
  const h = Object.assign(s.heroes[1], { x: 60, y: 60 })
  const ground = { x: 65, y: 59 }
  s.input(h.id, { learn: 3, x: 1, cast: { skill: 4, x: 4, y: 0 } })
  s.input(h.id, { cast: { skill: 3, x: 5, y: -1, ground } })
  s.tick()
  assert.ok(h.x > 64)
  s.tick()
  const hit = s.events.find((e) => e.kind === 'cast' && e.skill === 3)
  assert.equal(hit.tx, ground.x)
  assert.equal(hit.ty, ground.y)
})

test('an explicit circle at the caster stays there and bad ground coordinates do not cast', () => {
  const s = match()
  const h = Object.assign(s.heroes[1], { x: 60, y: 60 })
  s.input(h.id, { learn: 3 })
  for (const ground of [{ x: 60 }, { x: Infinity, y: 60 }, { x: '60', y: 60 }]) {
    s.input(h.id, { cast: { skill: 3, x: 0, y: 0, ground } })
    s.tick()
    assert.equal(h.cd[3], 0)
  }
  s.input(h.id, { cast: { skill: 3, x: 0, y: 0, ground: { x: 60, y: 60 } } })
  s.tick()
  const hit = s.events.find((e) => e.kind === 'cast' && e.skill === 3)
  assert.equal(hit.tx, 60)
  assert.equal(hit.ty, 60)
})

test('stop, recall, stun and death discard pending casts', () => {
  for (const action of ['stop', 'recall', 'stun', 'death']) {
    const s = match()
    const h = Object.assign(s.heroes[2], { x: 60, y: 60 })
    const heal = { cast: { skill: 5, x: 0, y: 0 } }
    s.input(h.id, { cast: { skill: 4, x: 2, y: 0 } })
    s.input(h.id, heal)
    s.tick()
    assert.ok(h.cd[4] > 0 && !h.cd[5])
    if (action === 'stun') {
      s.stun(h, 0.05)
      s.input(h.id, heal)
    } else if (action === 'death') {
      s.damage(s.heroes[5], h, h.hp, true)
      h.respawn = 0.05
    } else s.input(h.id, { [action]: true })
    step(s, 3)
    assert.ok(h.hp && !h.stun)
    assert.equal(h.cd[5], 0, action)
    assert.equal(h.recall > 0, action === 'recall')
  }
})

test('manual upgrades and casts respect rank, level, cooldown, and mana', () => {
  const s = match()
  const h = Object.assign(s.heroes[2], { x: 60, y: 60 })
  const q = { skill: 0, x: 3, y: 0 }
  assert.equal(h.points, 1)
  assert.deepEqual(h.ranks, [0, 0, 0, 0])
  s.input(h.id, { learn: 2, cast: q })
  s.tick()
  assert.equal(h.points, 1)
  assert.equal(h.cd[0], 0)
  s.input(h.id, { learn: 0, cast: q })
  s.tick()
  assert.equal(h.points, 0)
  assert.deepEqual(h.ranks, [1, 0, 0, 0])
  assert.equal(h.mana, h.maxMana - heroes[h.type].skills[0].mana)
  const spent = h.mana
  s.input(h.id, { cast: q })
  step(s, 20)
  assert.ok(Math.abs(h.mana - spent - h.manaRegen) < 1e-8)
  h.mana = 0
  h.cd[0] = 0
  s.input(h.id, { cast: q })
  s.tick()
  assert.equal(h.cd[0], 0)
  s.input(h.id, { cast: { skill: 4, x: 3, y: 0 } })
  s.tick()
  assert.ok(h.cd[4] > 100 && h.x > 62)
  const speed = h.speed
  s.input(h.id, { cast: { skill: 5, x: 0, y: 0 } })
  s.tick()
  assert.ok(h.cd[5] > 0 && h.speed > speed)
  step(s, 30)
  assert.equal(h.speed, speed)
})

test('all hero level curves cap at 18, auto-learning the ultimate at 6, 11 and 16', () => {
  const s = new Simulation(heroes.map((_, hero) => ({ hero, bot: false })))
  for (const h of s.heroes) {
    const def = heroes[h.type]
    assert.equal(h.maxHp, def.hp)
    assert.equal(h.maxMana, def.mana)
    assert.equal(h.atk, def.atk)
    assert.equal(h.manaRegen, def.manaRegen)
    let increments = 0
    s.input(h.id, { autoLearn: true })
    for (let level = 2; level <= 18; level++) {
      s.gainXp(h, h.nextXp - h.xp)
      assert.equal(h.level, level)
      assert.equal(h.points, 0)
      assert.equal(h.ranks[2], Math.floor((level - 1) / 5))
      increments += 0.72 + (level - 2) * 0.035
      const expected = key => def[key] + increments * def.growth[key]
      assert.equal(h.maxMana, Math.round(expected('mana') + 1e-9))
      assert.equal(h.maxHp, Math.round(expected('hp') + 1e-9))
      for (const key of ['atk', 'hpRegen', 'manaRegen', 'armor', 'mr']) {
        assert.ok(Math.abs(h[key] - expected(key)) < 1e-8, def.name + ' ' + key)
      }
      const speed = 1 / def.interval + def.attackSpeedRatio * increments * def.growth.attackSpeed
      assert.ok(Math.abs(1 / h.interval - speed) < 1e-8)
      assert.equal(h.atk, h.baseAtk)
      assert.equal(h.maxHp, h.baseHp)
    }
    assert.equal(h.nextXp, 0)
    assert.deepEqual(h.ranks, [5, 5, 3, 5])
  }
})

test('store is limited to fountain or death and refunds only an owned purchase once', () => {
  const s = match()
  const h = s.heroes[0]
  h.gold = 1500
  const baseMana = h.maxMana
  s.input(0, { buy: 3802 })
  s.tick()
  assert.equal(h.maxMana, baseMana + 300)
  assert.equal(h.gold, 300)
  Object.assign(h, { x: 60, y: 60 })
  s.input(0, { buy: 1001, sell: 3802, auto: true })
  step(s, 7)
  assert.equal(s.snapshot(0).units[0].canShop, false)
  assert.deepEqual(h.items, [3802])
  s.damage(s.heroes[5], h, h.hp, true)
  assert.equal(s.snapshot(0).units[0].canShop, true)
  s.input(0, { sell: 3802 })
  s.tick()
  assert.ok(!h.auto)
  assert.equal(h.maxMana, baseMana)
  assert.deepEqual(h.items, [])
  assert.equal(salePrice(3802), 840)
  assert.equal(h.gold, 300 + 840)
  s.input(0, { sell: 3802, buy: 1055 })
  s.tick()
  assert.deepEqual(h.items, [1055])
  assert.equal(h.gold, 300 + 840 - 450)
  const before = h.gold
  s.input(0, { sell: 1055 })
  s.tick()
  assert.equal(h.gold - before, 180)
})

test('last hits grant CS and most of the gold, nearby allies share experience', () => {
  const s = match()
  s.spawnWave()
  const m = s.units.find((u) => u.kind === 'minion' && u.team === 1)
  Object.assign(m, { x: 75, y: 75, hp: 1 })
  const archer = Object.assign(s.heroes[1], { x: 75, y: 80 })
  const ally = Object.assign(s.heroes[3], { x: 79, y: 75 })
  s.input(1, { attack: true, target: m.id })
  assert.equal(waitForEvent(s, archer.id, 'damage').target, m.id)
  assert.equal(m.hp, 0)
  assert.equal(archer.cs, 1)
  assert.equal(s.events.find((e) => e.kind === 'death' && e.target === m.id).gold, archer.gold - 500)
  assert.equal(ally.cs, 0)
  assert.ok(archer.gold - 500 > (ally.gold - 500) * 5)
  assert.ok(archer.xp > 0 && archer.xp === ally.xp)
  assert.equal(s.heroes[0].xp, 0)
  assert.equal(s.snapshot(0).units[1].cs, 1)
})

test('distant camps and mobile units require team sight on both sides of the map', () => {
  const s = match()
  for (const team of [0, 1]) {
    const monster = s.units.find((u) => u.type === 'blue' && !s.visible(team, u))
    const sees = () => s.snapshot(team).units.some((u) => u.id === monster.id)
    assert.equal(sees(), false)
    const hero = s.heroes[5 * team + 1]
    Object.assign(hero, { x: monster.x + 3, y: monster.y })
    assert.equal(sees(), true)
    s.input(hero.id, { attack: true, target: monster.id })
    s.tick()
    assert.equal(hero.target, monster.id)
    Object.assign(hero, map.spawns[team])
    assert.equal(sees(), false)
    assert.ok(
      s
        .snapshot(team)
        .units.filter((u) => u.kind === 'hero' && u.team !== team)
        .every((h) => h.hidden && h.x === -1 && h.y === -1),
    )
  }
})
