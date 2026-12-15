import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { think, signalBots } from '../server/bots.js'
import { addPlayer, createRoom, finishDraft, rosterAction } from '../server/roster.js'
import { map } from '../shared/map.js'
import { defaultSpells, kegLink, upgradeCost, starLimit } from '../shared/data.js'

const center = map.size / 2
const mid = (x = 0, y = 0) => ({ x: center + x, y: center + y })
const riverBrush = map.brush.find(p => p.x < center && Math.hypot(p.x - center, p.y - center) < map.riverWidth)
const hidden = { x: riverBrush.x, y: riverBrush.y }

const match = () =>
  new Simulation(Array.from({ length: 10 }, (_, id) => ({
    hero: id % 5, lane: [1, 3, 2, 0, 4][id % 5], name: String(id), bot: true,
  })))

test('mid lane reacts to pings, respects vision, and stops to recall if safe', () => {
  const sim = match()
  const mage = Object.assign(sim.heroes[2], mid())
  const enemy = Object.assign(sim.heroes[6], hidden) // concealed in brush
  assert.equal(sim.visible(0, enemy), false)
  const advance = think(sim, mage)
  assert.equal(advance.attack, false)
  assert.ok(advance.x > 0 && advance.y < 0)
  signalBots(sim, 0, 'group', mage.x - 6, mage.y)
  assert.ok(think(sim, mage).x < 0)
  Object.assign(enemy, mid(0, -5))
  const fight = think(sim, mage)
  assert.equal(fight.attack, true)
  assert.equal(fight.target, enemy.id)
  assert.equal(fight.cast.skill, 0)
  mage.hp = 10
  assert.equal(think(sim, mage).recall, undefined)
  Object.assign(enemy, map.spawns[1])
  assert.equal(think(sim, mage).recall, true)
  mage.recall = 3.5
  assert.deepEqual(think(sim, mage), { x: 0, y: 0, attack: false })
})

test('healer aims at the wounded ally and a siege needs a wave', () => {
  const sim = match()
  const healer = Object.assign(sim.heroes[4], mid(), { level: 2, ranks: [1, 1, 0, 0] })
  const archer = Object.assign(sim.heroes[1], mid(3, -1), { hp: 100 })
  assert.deepEqual(think(sim, healer).cast, { skill: 1, x: 3, y: -1 })
  const tower = sim.structures.find((t) => t.team === 1 && t.lane === 1 && t.tier === 1)
  Object.assign(archer, { x: tower.x - 4.5, y: tower.y + 4.5, hp: archer.maxHp })
  const retreat = think(sim, archer)
  assert.ok(!retreat.attack && retreat.x < 0 && retreat.y > 0)
  sim.time += 2
  tower.locked = false
  sim.units.push({ x: archer.x, y: archer.y, kind: 'minion', lane: 1, team: 0, hp: 100, r: 0.4 })
  const siege = think(sim, archer)
  assert.equal(siege.priority, 'tower')
  assert.equal(siege.attack, true)
})

test('bots clear the exposed inhibitor, both guards and the unarmed core in order', () => {
  for (const team of [0, 1]) {
    const sim = match()
    const mage = sim.heroes[team * 5 + 2]
    const core = sim.cores[1 - team]
    const guards = sim.structures.filter(t => t.team !== team && t.tier === 4)
    const lane = sim.structures.filter(t => t.team !== team && t.lane === 1)
    const inhibitor = lane.find(t => t.kind === 'inhibitor')
    for (const tower of lane) if (tower.kind === 'tower') tower.hp = 0
    sim.spawnWave()
    const lead = sim.units.find(u => u.team === team && u.kind === 'minion' && u.lane === 1)
    const approach = (building, d) => ({ x: building.x + d, y: building.y - d })
    Object.assign(lead, approach(inhibitor, team ? 3 : -3))
    Object.assign(mage, approach(inhibitor, team ? 4 : -4))
    sim.updateTower(inhibitor)
    const siege = think(sim, mage)
    assert.equal(siege.target, inhibitor.id)
    assert.equal(siege.priority, 'tower')
    assert.equal(siege.cast, undefined)
    inhibitor.hp = 0
    Object.assign(lead, approach(core, team ? 4 : -4))
    Object.assign(mage, approach(core, team ? 5 : -5))
    for (let i = 0; i < 3; i++) {
      for (const t of [...guards, core]) if (t.hp) sim.updateTower(t)
      const order = think(sim, mage)
      assert.equal(order.attack, true)
      assert.equal(order.priority, 'tower')
      const target = sim.byId.get(order.target)
      if (i < 2) assert.ok(guards.includes(target) && target.hp > 0)
      else assert.equal(target, core)
      target.hp = 0
    }
  }
})

test('a nearby laner turns back to defend an exposed inhibitor', () => {
  const sim = match()
  const lane = sim.structures.filter(t => t.team === 0 && t.lane === 1)
  for (const tower of lane) if (tower.kind === 'tower') tower.hp = 0
  const fallen = lane.find(t => t.tier === 2)
  const mage = Object.assign(sim.heroes[2], { x: fallen.x, y: fallen.y, gold: 0 })
  const inhibitor = lane.find(t => t.kind === 'inhibitor')
  Object.assign(sim.heroes[7], { x: inhibitor.x + 2, y: inhibitor.y - 2 })
  const defend = think(sim, mage)
  assert.ok(defend.x < 0 && defend.y > 0)
})

test('a bot ahead of its escort waits outside the locked core until the wave arrives', () => {
  const sim = match()
  const core = sim.cores[1]
  for (const t of sim.structures) if (t.team === 1 && (t.lane === 1 || t.tier === 4)) t.hp = 0
  const mage = Object.assign(sim.heroes[2], { x: core.x - 6, y: core.y + 6, gold: 0 })
  while (sim.time < 2) sim.tick()
  assert.ok(core.locked)
  assert.ok(Math.hypot(mage.x - core.x, mage.y - core.y) > core.r + mage.r)
  const wait = think(sim, mage)
  assert.deepEqual([wait.x, wait.y, wait.attack], [0, 0, false])
  sim.spawnWave()
  const lead = sim.units.find(u => u.kind === 'minion' && u.team === 0 && u.lane === 1)
  Object.assign(lead, { x: mage.x, y: mage.y })
  sim.updateTower(core)
  assert.equal(think(sim, mage).target, core.id)
})

test('a distant bot recalls to defend a threatened guard before the enemy reaches the core', () => {
  const sim = match()
  const mage = Object.assign(sim.heroes[2], mid(), { gold: 0 })
  const guard = sim.structures.find(t => t.team === 0 && t.tier === 4)
  Object.assign(sim.heroes[7], { x: guard.x + 9, y: guard.y })
  assert.equal(think(sim, mage).recall, true)
})

test('defenders round their core to intercept a siege from the opposite side', () => {
  for (const team of [0, 1]) {
    const seats = Array(10).fill(null)
    seats[team * 5 + 2] = { hero: 2, lane: 2, bot: true }
    seats[(1 - team) * 5] = { hero: 0, bot: false }
    const sim = new Simulation(seats)
    for (const t of sim.structures) if (t.team === team && t.kind !== 'core') t.hp = 0
    const core = sim.cores[team]
    const d = team ? -1 : 1
    const mage = Object.assign(sim.byId.get(team * 5 + 2), { x: core.x - 3 * d, y: core.y + 3 * d, gold: 0 })
    const foe = Object.assign(sim.byId.get((1 - team) * 5), { x: core.x + 7.5 * d, y: core.y - 7.5 * d })
    const step = think(sim, mage)
    const lateral = (core.x - mage.x) * step.y - (core.y - mage.y) * step.x
    assert.ok(Math.abs(lateral) > mage.r)
    while (sim.time < 4 && foe.hp === foe.maxHp) sim.tick()
    assert.ok(foe.hp < foe.maxHp)
  }
})

test('mana, learned ranks, summoner spells and cooldowns govern fight decisions', () => {
  const sim = match()
  const mage = Object.assign(sim.heroes[2], mid(), { mana: 0 })
  const enemy = Object.assign(sim.heroes[6], mid(3, -2))
  assert.equal(think(sim, mage).cast, undefined)
  mage.hp = mage.maxHp * 0.2
  assert.equal(think(sim, mage).cast.skill, 5)
  mage.cd[5] = 70
  const escape = think(sim, mage).cast
  assert.equal(escape.skill, 4)
  assert.ok(escape.x < 0 && escape.y > 0)
  mage.cd[4] = 100
  Object.assign(mage, { hp: mage.maxHp, mana: mage.maxMana, ranks: [2, 1, 0, 1], level: 4 })
  assert.equal(think(sim, mage).cast.skill, 3)
  enemy.x = mage.x + 5
  assert.equal(think(sim, mage).cast.skill, 1)
  mage.cd[1] = 4
  assert.equal(think(sim, mage).cast.skill, 0)
  mage.ranks = [3, 1, 1, 1]
  mage.level = 6
  assert.equal(think(sim, mage).cast.skill, 2)
})

test('delayed ground spells lead observed movement without extrapolating a blink', () => {
  const sim = match()
  const mage = Object.assign(sim.heroes[2], mid())
  const enemy = Object.assign(sim.heroes[6], mid(0, -5))
  assert.equal(think(sim, mage).cast.x, 0)
  sim.time += 0.2
  enemy.x += 0.5
  assert.ok(think(sim, mage).cast.x > 0.5)
  sim.time += 0.2
  enemy.x += 4
  assert.equal(think(sim, mage).cast.x, 4.5)
})

test('easy aims directly and stands its ground, normal kites melee and hell exploits a range advantage', () => {
  for (const difficulty of [0, 1, 2]) {
    const sim = match()
    const archer = Object.assign(sim.heroes[1], mid(), { difficulty })
    const foe = Object.assign(sim.heroes[5], mid(4))
    const first = think(sim, archer)
    assert.equal(first.target, foe.id)
    assert.equal(first.x < 0, difficulty !== 0)
    sim.time += 0.2
    foe.y += 0.4
    const shot = think(sim, archer).cast
    assert.equal(shot.skill, 0)
    assert.equal(shot.y > 0.41, difficulty !== 0)
    Object.assign(foe, map.spawns[1])
    Object.assign(sim.heroes[7], mid(5))
    assert.equal(think(sim, archer).x < 0, difficulty === 2)
  }
})

test('hell uses melee attack recovery to stay in reach, but still respects retreat calls', () => {
  const sim = match()
  const fighter = Object.assign(sim.heroes[0], mid(), { attackCd: 0.55 })
  Object.assign(sim.heroes[6], mid(2.6))
  assert.equal(think(sim, fighter).x, 0)
  fighter.difficulty = 2
  assert.ok(think(sim, fighter).x > 0)
  signalBots(sim, 0, 'retreat', fighter.x, fighter.y)
  assert.ok(think(sim, fighter).x < 0)
})

test('shorter-ranged projectile heroes also kite melee opponents', () => {
  for (const type of [2, 4]) {
    const sim = match()
    const hero = Object.assign(sim.heroes[type], mid())
    const foe = Object.assign(sim.heroes[5], mid(3))
    const order = think(sim, hero)
    assert.equal(order.target, foe.id)
    assert.ok(order.attack && order.x < 0)
  }
})

test('hell follows allied focus in vision, finishes wounded enemies and accounts for shields', () => {
  const sim = match()
  const archer = Object.assign(sim.heroes[1], mid(), { difficulty: 2 })
  const near = Object.assign(sim.heroes[5], mid(2))
  near.hp = near.maxHp * 0.6
  const focus = Object.assign(sim.heroes[6], mid(5))
  const weak = Object.assign(sim.heroes[7], mid(archer.range), { hp: 5 })
  Object.assign(sim.heroes[2], mid(0, 2), { target: focus.id })
  assert.equal(think(sim, archer).target, weak.id)
  // Against 22 armor a 60 AD attack deals 49. One point of shield changes the focus.
  weak.shield = 44
  assert.equal(think(sim, archer).target, weak.id)
  weak.shield = 45
  assert.equal(think(sim, archer).target, focus.id)
  Object.assign(focus, hidden)
  assert.equal(sim.visible(archer.team, focus), false)
  assert.equal(think(sim, archer).target, near.id)
})

test('hell prefers a last hit in range over a fresh minion, without interrupting an attack in progress', () => {
  const sim = match()
  const archer = Object.assign(sim.heroes[1], mid(), { mana: 0 })
  const minion = { kind: 'minion', type: 'ranged', team: 1, hp: 300, r: 0.4, y: archer.y }
  const near = sim.add({ ...minion, x: archer.x + 2 })
  const far = sim.add({ ...minion, x: archer.x + archer.range })
  far.hp = 10
  assert.equal(think(sim, archer).target, near.id)
  archer.difficulty = 2
  assert.equal(think(sim, archer).target, far.id)
  archer._swing = { target: far }
  near.hp = 1
  assert.equal(think(sim, archer).target, far.id)
  archer._swing = null
  assert.equal(think(sim, archer).target, near.id)
})

test('bots shop or refill mana in a safe lull and hold position while the fountain restores them', () => {
  const sim = match()
  const archer = Object.assign(sim.heroes[1], mid(), { gold: 1350 })
  assert.equal(think(sim, archer).recall, true)
  archer.gold = 0
  assert.equal(think(sim, archer).recall, undefined)
  archer.mana = 10
  assert.equal(think(sim, archer).recall, true)
  Object.assign(archer, map.spawns[0])
  assert.deepEqual(think(sim, archer), { x: 0, y: 0, attack: false })
  archer.mana = archer.maxMana
  const advance = think(sim, archer)
  assert.ok(Math.hypot(advance.x, advance.y) > 0.5)
  archer.gold = 1800
  assert.equal(think(sim, archer).attack, false)
  for (let i = 0; i < 16; i++) sim.tick()
  assert.ok(archer.items.length >= 2)
})

test('secure a low-health epic under contest rather than chasing an enemy away from it', () => {
  const sim = match()
  const den = map.camps.find(p => p.kind === 'titan')
  sim.time = sim.epicAt.titan
  sim.spawnMonster(den)
  const boss = sim.units.find(u => u.type === 'titan')
  const archer = Object.assign(sim.heroes[1], { x: den.x, y: den.y + 3 })
  const enemy = Object.assign(sim.heroes[7], { x: den.x + 2, y: den.y + 1 })
  assert.equal(think(sim, archer).target, enemy.id)
  boss.hp = 100
  assert.equal(think(sim, archer).target, boss.id)
})

test('when both pits are available each lane pair rotates to its own side of the river', () => {
  const sim = match()
  sim.time = Math.max(sim.epicAt.titan, sim.epicAt.dragon)
  for (const hero of sim.heroes) {
    if (hero.type === 0) continue
    const start = { x: hero.x, y: hero.y }
    Object.assign(hero, mid())
    const order = think(sim, hero)
    const kind = [2, 3].includes(hero.type) ? 'titan' : 'dragon'
    const pit = map.camps.find((p) => p.kind === kind)
    assert.ok(order.x * (pit.x - hero.x) > 0 && order.y * (pit.y - hero.y) > 0)
    Object.assign(hero, start)
  }
})

test('opening routes reach the jungle and all three lanes, then both teams engage', () => {
  const sim = match()
  const casters = new Set()
  const junglers = new Set()
  for (let frame = 1; frame <= 1100; frame++) {
    const wave = sim.wave
    sim.tick(0.05)
    for (const e of sim.events) {
      if (e.kind === 'cast') casters.add(e.src)
      if (e.kind === 'death' && e.targetKind === 'monster') junglers.add(e.src)
    }
    if (wave === 0 && sim.wave === 1) {
      for (const h of sim.heroes) {
        const home = map.spawns[h.team]
        const dx = Math.abs(h.x - home.x),
          dy = Math.abs(h.y - home.y)
        if (h.type === 2) assert.ok(Math.abs(dx - dy) < 8)
        if (h.type === 3) assert.ok(h.team ? dx > dy + 25 : dy > dx + 25)
        if (h.type === 1 || h.type === 4) assert.ok(h.team ? dy > dx + 25 : dx > dy + 25)
      }
    }
  }
  assert.ok(sim.wave > 0)
  assert.ok(junglers.has(0) && junglers.has(5))
  assert.equal(casters.size, 10)
  assert.ok(sim.heroes.every((h) => h.items.length > 0))
})

function artisanMatch() {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 5, bot: false, lane: 2 }
  seats[1] = { hero: 1, bot: false }
  seats[5] = { hero: 2, bot: false }
  const sim = new Simulation(seats)
  const [hero, ally, foe] = sim.heroes
  sim.gainXp(hero, 2400)
  Object.assign(hero, mid(), { ranks: [3, 1, 0, 1], charges: 3 })
  return { sim, hero, ally, foe }
}

test('artisan primes a lantern, links it to a distant enemy and fires Q at the anchor', () => {
  const { sim, hero, foe } = artisanMatch()
  Object.assign(foe, mid(8))
  const first = think(sim, hero)
  assert.equal(first.cast.skill, 1)
  sim.input(hero.id, first)
  sim.tick()
  const anchor = sim.units.find(u => u.kind === 'keg')
  sim.input(hero.id, { stop: true })
  for (let i = 0; i < 10; i++) sim.tick()
  const prime = think(sim, hero)
  assert.equal(prime.target, anchor.id)
  sim.input(hero.id, prime)
  for (let i = 0; i < 7; i++) sim.tick()
  assert.equal(anchor.hp, 2)
  sim.input(hero.id, { stop: true })
  for (let i = 0; i < 24; i++) sim.tick()
  assert.equal(anchor.hp, 1)
  sim.input(hero.id, think(sim, hero))
  for (let i = 0; i < 6; i++) sim.tick()
  const link = sim.units.find(u => u.kind === 'keg' && u !== anchor)
  assert.ok(link && Math.hypot(anchor.x - link.x, anchor.y - link.y) <= kegLink)
  const fire = think(sim, hero)
  assert.equal(fire.cast.skill, 0)
  assert.equal(fire.cast.x, anchor.x - hero.x)
  sim.input(hero.id, fire)
  for (let i = 0; i < 17; i++) sim.tick()
  assert.ok(foe.hp < foe.maxHp && !anchor.hp && !link.hp)
})

test('artisan uses ranked mana costs for last hits, cleanses and shops with silver', () => {
  const { sim, hero } = artisanMatch()
  const minion = sim.add({ team: 1, kind: 'minion', type: 'ranged', hp: 40, ...mid(4), r: 0.4 })
  hero.mana = 34
  assert.notEqual(think(sim, hero).cast?.skill, 0)
  hero.mana = 35
  assert.deepEqual(think(sim, hero).cast, { skill: 0, x: 4, y: 0 })
  hero.stun = 1
  assert.equal(think(sim, hero).cast, undefined)
  hero.mana = 60
  assert.equal(think(sim, hero).cast.skill, 3)
  Object.assign(hero, { stun: 0, hp: hero.maxHp * 0.4 })
  assert.equal(think(sim, hero).cast.skill, 3)
  minion.hp = 0
  Object.assign(hero, map.spawns[0], { silver: upgradeCost })
  sim.input(hero.id, think(sim, hero))
  sim.tick()
  assert.equal(hero.upgrades[1], true)
  assert.equal(hero.silver, 0)
})

test('artisan spends Q for an armored last hit only when the shot will kill', () => {
  const { sim, hero } = artisanMatch()
  // Level six, rank-three Q adds 70 to the 80.3925 attack, or 125 after armor.
  const minion = sim.add({ team: 1, kind: 'minion', type: 'melee', hp: 126, armor: 20, ...mid(4), r: 0.4 })
  assert.notEqual(think(sim, hero).cast?.skill, 0)
  minion.hp--
  assert.deepEqual(think(sim, hero).cast, { skill: 0, x: 4, y: 0 })
})

test('global support requires team vision and other bots only dismantle visible, ripe enemy lanterns', () => {
  const { sim, hero, ally, foe } = artisanMatch()
  hero.ranks[2] = 1
  const top = map.lanes[0]
  Object.assign(foe, top[Math.floor(top.length / 2)], { hp: 100 })
  assert.equal(think(sim, hero).cast, undefined)
  Object.assign(ally, { x: foe.x + 1, y: foe.y })
  assert.deepEqual(think(sim, hero).cast, { skill: 2, x: foe.x - hero.x, y: foe.y - hero.y })
  Object.assign(foe, map.spawns[1])
  Object.assign(ally, { x: hidden.x + 4, y: hidden.y + 4 })
  const lamp = sim.add({ team: 1, owner: foe.id, kind: 'keg', r: 0.5, ...hidden, hp: 1 })
  assert.ok(Math.hypot(lamp.x - ally.x, lamp.y - ally.y) <= ally.range + lamp.r)
  assert.equal(sim.visible(ally.team, lamp), false)
  assert.equal(think(sim, ally).target, null)
  Object.assign(lamp, { x: ally.x + 2, y: ally.y, hp: 2 })
  assert.equal(think(sim, ally).target, null)
  lamp.hp = 1
  assert.equal(think(sim, ally).target, lamp.id)
})

function tideMatch() {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 6, bot: false, lane: 1, spells: [0, 6] }
  seats[1] = { hero: 1, bot: false }
  seats[5] = { hero: 2, bot: false }
  const sim = new Simulation(seats)
  const [hero, ally, foe] = sim.heroes
  sim.gainXp(hero, 2400)
  Object.assign(hero, mid(), { points: 0, ranks: [3, 1, 1, 1] })
  return { sim, hero, ally, foe }
}

test('tide jungler uses smite and empowered attacks without changing human or rematch spells', () => {
  const room = createRoom('solo')
  const host = addPlayer(room, '房主')
  const send = msg => assert.equal(rosterAction(room, host, msg, 0), undefined)
  send({ op: 'seat', id: 5 })
  send({ op: 'bot', id: 0, hero: 6, lane: 1 })
  send({ op: 'start' })
  send({ op: 'select', hero: 6 })
  send({ op: 'lane', lane: 1 })
  finishDraft(room)
  const { sim } = room
  const [hero, human] = sim.heroes
  assert.deepEqual(hero.spells, [0, 6])
  assert.deepEqual(human.spells, defaultSpells)
  const casts = [], returns = []
  for (let i = 0; i < 800 && hero.cs < 2; i++) {
    const before = hero.mana
    sim.tick()
    for (const e of sim.events) {
      if (e.src !== hero.id) continue
      if (e.kind === 'cast') casts.push(e)
      if (e.kind === 'attack' && hero.cs === 1) returns.push(Math.floor(hero.mana - before))
    }
  }
  assert.equal(hero.cs, 2)
  assert.ok(casts.some(e => e.skill === 0 && !e.second))
  assert.ok(casts.some(e => e.skill === 0 && e.second))
  assert.ok(casts.some(e => e.spell === 'smite'))
  assert.deepEqual(returns.slice(0, 2), [20, 10])
  room.phase = 'end'
  send({ op: 'again' })
  assert.deepEqual(room.seats[0].spells, defaultSpells)
})

test('tide fighter conserves energy in melee and only follows the intended target into safety', () => {
  const { sim, hero, foe } = tideMatch()
  hero.mana = 5
  assert.equal(think(sim, hero).recall, undefined)
  Object.assign(hero, { mana: 200, flurry: 2 })
  Object.assign(foe, mid(2))
  assert.equal(think(sim, hero).cast, undefined)
  assert.equal(think(sim, hero).target, foe.id)
  foe.x = hero.x + 7
  assert.equal(think(sim, hero).cast.skill, 0)
  hero.recast[0] = 2
  hero.qTarget = 99
  assert.equal(think(sim, hero).cast, undefined)
  hero.qTarget = foe.id
  assert.equal(think(sim, hero).cast.skill, 0)
  const tower = sim.structures.find(t => t.team === 1 && t.lane === 1 && t.tier === 1)
  Object.assign(hero, { x: tower.x - 12, y: tower.y })
  Object.assign(foe, { x: tower.x - 6, y: tower.y })
  assert.equal(think(sim, hero).cast, undefined)
})

test('tide fighter jumps to a retreating ally before spending a ward or flash', () => {
  const { sim, hero, ally, foe } = tideMatch()
  Object.assign(foe, mid(4))
  Object.assign(ally, mid(-3, 3))
  signalBots(sim, hero.team, 'retreat', hero.x, hero.y)
  const order = think(sim, hero)
  assert.equal(order.ward, undefined)
  assert.deepEqual(order.cast, { skill: 3, x: -3, y: 3 })
  sim.input(hero.id, order)
  for (let i = 0; i < 10; i++) sim.tick()
  assert.ok(hero.shield && ally.shield)
  assert.equal(hero.cd[4], 0)
})

test('hell tide fighter hops behind an opponent and kicks them back to a teammate', () => {
  const { sim, hero, ally, foe } = tideMatch()
  Object.assign(foe, mid(2))
  Object.assign(ally, mid(-4))
  hero.difficulty = 2
  const start = foe.x
  sim.setBot(hero.id, true)
  const casts = []
  for (let i = 0; i < 35; i++) {
    sim.tick()
    for (const e of sim.events) if (e.src === hero.id && e.kind === 'cast') casts.push(e.skill)
  }
  assert.ok(hero.ward.x > start)
  assert.deepEqual(casts.slice(0, 2), [3, 2])
  assert.ok(Math.hypot(foe.x - ally.x, foe.y - ally.y) < 2)
})

function assassinDuel(type, difficulty = 1) {
  const seats = Array(10).fill(null)
  seats[0] = { hero: type, lane: 1, bot: true, difficulty, spells: [0, 6] }
  seats[1] = { hero: 1, bot: false }
  seats[5] = { hero: 3, bot: false }
  const sim = new Simulation(seats)
  const [hero, ally, foe] = sim.heroes
  sim.gainXp(hero, 2400)
  sim.gainXp(foe, 2400)
  Object.assign(hero, mid())
  Object.assign(foe, mid(4))
  return { sim, hero, ally, foe }
}

test('night assassin uses both ring hits to finish six stars and starts charging again on R', () => {
  for (const difficulty of [0, 1, 2]) {
    const { sim, hero, foe } = assassinDuel(7, difficulty)
    const actions = []
    for (let frame = 0; frame < 80 && !hero.cd[2]; frame++) {
      sim.tick()
      for (const e of sim.events) {
        if (e.src !== hero.id) continue
        if (e.kind === 'cast' && e.skill === 3) assert.equal(hero.stars, starLimit)
        if (e.kind === 'cast') actions.push(e.skill)
        if (e.kind === 'attack') actions.push(e.empowered ? 'E-hit' : 'hit')
      }
    }
    assert.deepEqual(actions, [0, 'hit', 0, 1, 'E-hit', 3, 2])
    assert.ok(hero.untargetable && foe.hp < foe.maxHp)
    assert.equal(hero.stars, 1)
    assert.equal(think(sim, foe).target, null)
  }
})

test('night assassin finishes charging with basic attacks when W is unavailable', () => {
  const { sim, hero } = assassinDuel(7)
  hero.cd[3] = 10
  let attacks = 0
  for (let frame = 0; frame < 80 && !hero.cd[2]; frame++) {
    sim.tick()
    attacks += sim.events.filter(e => e.src === hero.id && e.kind === 'attack').length
  }
  assert.equal(attacks, starLimit - 2)
  assert.ok(hero.cd[2])
})

test('night assassin can earn the last star from a minion and strike a champion beyond melee reach', () => {
  const { sim, hero, foe } = assassinDuel(7)
  sim.spawnWave()
  const minion = sim.units.find(u => u.kind === 'minion' && u.team !== hero.team)
  Object.assign(minion, mid(1), { stun: 1 })
  hero.cd[0] = hero.cd[1] = hero.cd[3] = 3
  hero.stars = starLimit - 1
  hero.starTime = 2
  const order = think(sim, hero)
  assert.equal(order.target, minion.id)
  assert.equal(order.cast, undefined)
  for (let frame = 0; frame < 16 && !hero.cd[2]; frame++) sim.tick()
  assert.ok(hero.cd[2] && foe.hp < foe.maxHp)
  assert.equal(hero.stars, 2)
})

test('night assassin prefers a safe return over Flash and avoids a tower at the anchor', () => {
  const { sim, hero } = assassinDuel(7)
  hero.returning = true
  hero.recast[0] = 4
  hero.anchor = mid(-4)
  signalBots(sim, hero.team, 'retreat', hero.x, hero.y)
  assert.equal(think(sim, hero).cast.skill, 0)
  hero.anchor = sim.structures.find(t => t.team === 1 && t.kind === 'tower')
  assert.equal(think(sim, hero).cast.skill, 4)
})

test('paper assassin opens with Q, attacks before repeating it and weaves again inside the field', () => {
  for (const difficulty of [0, 1, 2]) {
    const { sim, hero, foe } = assassinDuel(8, difficulty)
    const actions = []
    for (let frame = 0; frame < 100; frame++) {
      sim.tick()
      for (const e of sim.events) {
        if (e.src !== hero.id) continue
        if (e.kind === 'cast') actions.push(e.skill)
        if (e.kind === 'attack') actions.push('attack')
        if (e.kind === 'weave') actions.push('weave')
        if (e.kind === 'kite' && e.skill === -1) actions.push('echo')
      }
    }
    assert.deepEqual(actions.slice(0, 3), [0, 'weave', 'attack'])
    const secondDash = actions.indexOf(0, 1)
    const field = actions.indexOf(2)
    assert.ok(secondDash > 2 && field > secondDash)
    assert.ok(actions.indexOf(3, field) > field && actions.lastIndexOf('weave') > field)
    // Swapping at the feet of a stationary opponent would waste a charge.
    assert.ok(!actions.includes(1) && actions.lastIndexOf(2) === field)
    assert.ok(actions.includes('echo') && foe.hp < foe.maxHp)
  }
})

test('paper assassin uses a charged swap to catch or escape, avoiding an unsafe landing', () => {
  const { sim, hero, foe } = assassinDuel(8)
  hero.ranks[1] = 0
  // Open across the opponent, then put them just beyond the paper, leaving
  // enough flight time for another bot decision before the landing.
  sim.input(hero.id, { cast: { skill: 2, x: 5, y: 0 } })
  sim.tick()
  assert.ok(hero.kiteField)
  Object.assign(foe, mid(-1.5))
  for (let frame = 0; frame < 16 && !hero._kiteFlight; frame++) sim.tick()
  assert.ok(hero._kiteFlight)
  for (let frame = 0; frame < 10 && hero._kiteFlight; frame++) sim.tick()
  assert.ok(!hero._kiteFlight && Math.abs(hero.x - center) < 0.1)
  Object.assign(foe, mid(4))
  hero.swaps = 0
  assert.equal(think(sim, hero).cast.skill, 0)
  hero.swaps = 1
  Object.assign(foe, mid(-2))
  signalBots(sim, hero.team, 'retreat', hero.x, hero.y)
  const retreat = think(sim, hero)
  assert.equal(retreat.cast.skill, 1)
  assert.equal(retreat.attack, false)
  const tower = sim.structures.find(t => t.team === 1 && t.lane === 1 && t.tier === 1)
  Object.assign(hero, { x: tower.x - 8, y: tower.y + 8 })
  Object.assign(foe, { x: hero.x - 3, y: hero.y + 2 })
  hero.kite = { x: tower.x - 5, y: tower.y + 5 }
  const escape = think(sim, hero).cast
  assert.equal(escape.skill, 0)
  assert.ok(escape.x < 0 && escape.y > 0)
})

test('paper jungler clears the first three camps with Smite and the double', () => {
  const sim = new Simulation([{ hero: 8, lane: 1, spells: [0, 6], bot: true }])
  const [hero] = sim.heroes
  const actions = new Set()
  for (let frame = 0; frame < 1200 && hero.cs < 3; frame++) {
    sim.tick()
    for (const e of sim.events) {
      if (e.src !== hero.id) continue
      if (e.kind === 'cast') actions.add(e.spell || e.skill)
      if (e.kind === 'weave' || e.kind === 'attack') actions.add(e.kind)
    }
  }
  assert.equal(hero.cs, 3)
  assert.equal(hero.d, 0)
  assert.ok(actions.has('smite') && actions.has('weave') && actions.has(0) && actions.has('attack'))
})

test('a level six jungler farms nearby camps between objectives and waits for help at the titan', () => {
  const sim = new Simulation([{ hero: 0, lane: 1, spells: [0, 6], bot: true }, { hero: 2 }])
  const [hero, ally] = sim.heroes
  hero.level = 6
  sim.refresh(hero)
  sim.time = 220
  sim.epicAt.dragon = 350
  const den = map.camps.find(c => c.kind === 'titan')
  sim.spawnMonster(den)
  const titan = sim.units.find(u => u.type === 'titan')
  Object.assign(hero, { x: den.x, y: den.y + 3.5 })
  assert.equal(think(sim, hero).target, null)
  Object.assign(ally, { x: den.x, y: den.y + 1 })
  assert.equal(think(sim, hero).target, titan.id)
  sim.epicAt.titan = 350
  const camp = sim.units.find(u => u.type === 'blue' && u.x < u.y)
  Object.assign(hero, { x: camp.x, y: camp.y + 2 })
  assert.equal(think(sim, hero).target, camp.id)
})

test('night assassin waits for allies and level six to start a boss but can steal it sooner', () => {
  const { sim, hero, ally } = assassinDuel(7)
  const den = map.camps.find(p => p.kind === 'titan')
  sim.time = sim.epicAt.titan
  sim.spawnMonster(den)
  const boss = sim.units.find(u => u.type === 'titan')
  Object.assign(hero, { x: den.x, y: den.y + 3.5 })
  assert.equal(think(sim, hero).target, null)
  Object.assign(ally, { x: den.x, y: den.y + 1 })
  assert.equal(think(sim, hero).target, boss.id)
  hero.level = 4
  hero.ranks = [2, 1, 0, 1]
  assert.equal(think(sim, hero).target, null)
  boss.hp = 100
  assert.equal(think(sim, hero).cast.skill, 5)
})

test('night assassin clears camps with Smite in jungle and keeps default spells in lane', () => {
  const room = createRoom('solo')
  const host = addPlayer(room, '房主')
  const send = msg => assert.equal(rosterAction(room, host, msg, 0), undefined)
  send({ op: 'bot', id: 1, hero: 7, lane: 1 })
  send({ op: 'bot', id: 5, hero: 7, lane: 0 })
  send({ op: 'start' })
  send({ op: 'select', hero: 1 })
  finishDraft(room)
  const { sim } = room
  const [, jungle, top] = sim.heroes
  assert.deepEqual(jungle.spells, [0, 6])
  assert.deepEqual(top.spells, defaultSpells)
  let smote = false
  for (let frame = 0; frame < 800 && jungle.cs < 2; frame++) {
    sim.tick()
    if (sim.events.some(e => e.src === jungle.id && e.spell === 'smite')) smote = true
  }
  assert.equal(jungle.cs, 2)
  assert.equal(jungle.d, 0)
  assert.ok(jungle.items.includes(1101))
  assert.ok(smote)
})
