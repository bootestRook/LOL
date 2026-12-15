import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { think, signalBots } from '../server/bots.js'
import { addPlayer, createRoom, finishDraft, rosterAction } from '../server/roster.js'
import { map } from '../shared/map.js'
import { defaultSpells, kegLink, upgradeCost } from '../shared/data.js'

const match = () =>
  new Simulation(Array.from({ length: 10 }, (_, id) => ({
    hero: id % 5, lane: [1, 3, 2, 0, 4][id % 5], name: String(id), bot: true,
  })))

test('mid lane reacts to pings, respects vision, and stops to recall if safe', () => {
  const sim = match()
  const mage = Object.assign(sim.heroes[2], { x: 60, y: 60 })
  const enemy = Object.assign(sim.heroes[6], { x: 53, y: 55 }) // concealed in brush
  assert.equal(sim.visible(0, enemy), false)
  const advance = think(sim, mage)
  assert.equal(advance.attack, false)
  assert.ok(advance.x > 0 && advance.y < 0)
  signalBots(sim, 0, 'group', 54, 60)
  assert.ok(think(sim, mage).x < 0)
  enemy.x = 60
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
  const healer = Object.assign(sim.heroes[4], { x: 60, y: 60, level: 2, ranks: [1, 1, 0, 0] })
  const archer = Object.assign(sim.heroes[1], { x: 63, y: 59, hp: 100 })
  assert.deepEqual(think(sim, healer).cast, { skill: 1, x: 3, y: -1 })
  const tower = sim.structures.find((t) => t.team === 1 && t.lane === 1 && t.tier === 1)
  Object.assign(archer, { x: tower.x - 5, y: tower.y + 5, hp: archer.maxHp })
  const retreat = think(sim, archer)
  assert.ok(!retreat.attack && retreat.x < 0 && retreat.y > 0)
  sim.time += 2
  tower.locked = false
  sim.units.push({ x: archer.x, y: archer.y, kind: 'minion', lane: 1, team: 0, hp: 100, r: 0.4 })
  const siege = think(sim, archer)
  assert.equal(siege.priority, 'tower')
  assert.equal(siege.attack, true)
})

test('mana, learned ranks, summoner spells and cooldowns govern fight decisions', () => {
  const sim = match()
  const mage = Object.assign(sim.heroes[2], { x: 60, y: 60, mana: 0 })
  const enemy = Object.assign(sim.heroes[6], { x: 63, y: 58 })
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
  enemy.x = 65
  assert.equal(think(sim, mage).cast.skill, 1)
  mage.cd[1] = 4
  assert.equal(think(sim, mage).cast.skill, 0)
  mage.ranks = [3, 1, 1, 1]
  mage.level = 6
  assert.equal(think(sim, mage).cast.skill, 2)
})

test('delayed ground spells lead observed movement without extrapolating a blink', () => {
  const sim = match()
  const mage = Object.assign(sim.heroes[2], { x: 60, y: 60 })
  const enemy = Object.assign(sim.heroes[6], { x: 60, y: 55 })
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
    const archer = Object.assign(sim.heroes[1], { x: 60, y: 60, difficulty })
    const foe = Object.assign(sim.heroes[5], { x: 64, y: 60 })
    const first = think(sim, archer)
    assert.equal(first.target, foe.id)
    assert.equal(first.x < 0, difficulty !== 0)
    sim.time += 0.2
    foe.y += 0.4
    const shot = think(sim, archer).cast
    assert.equal(shot.skill, 0)
    assert.equal(shot.y > 0.41, difficulty !== 0)
    Object.assign(foe, map.spawns[1])
    Object.assign(sim.heroes[7], { x: 66, y: 60 })
    assert.equal(think(sim, archer).x < 0, difficulty === 2)
  }
})

test('hell uses melee attack recovery to stay in reach, but still respects retreat calls', () => {
  const sim = match()
  const fighter = Object.assign(sim.heroes[0], { x: 60, y: 60, attackCd: 0.55 })
  Object.assign(sim.heroes[6], { x: 62.6, y: 60 })
  assert.equal(think(sim, fighter).x, 0)
  fighter.difficulty = 2
  assert.ok(think(sim, fighter).x > 0)
  signalBots(sim, 0, 'retreat', 60, 60)
  assert.ok(think(sim, fighter).x < 0)
})

test('hell follows allied focus in vision, finishes wounded enemies and accounts for shields', () => {
  const sim = match()
  const archer = Object.assign(sim.heroes[1], { x: 60, y: 60, difficulty: 2 })
  const near = Object.assign(sim.heroes[5], { x: 62, y: 60 })
  const focus = Object.assign(sim.heroes[6], { x: 65, y: 60 })
  const weak = Object.assign(sim.heroes[7], { x: 67, y: 60, hp: 5 })
  Object.assign(sim.heroes[2], { x: 60, y: 62, target: focus.id })
  assert.equal(think(sim, archer).target, weak.id)
  weak.shield = 150
  assert.equal(think(sim, archer).target, focus.id)
  Object.assign(focus, { x: 53, y: 55 })
  assert.equal(sim.visible(archer.team, focus), false)
  assert.equal(think(sim, archer).target, near.id)
})

test('hell prefers a last hit in range over a fresh minion, without interrupting an attack in progress', () => {
  const sim = match()
  const archer = Object.assign(sim.heroes[1], { x: 60, y: 60, mana: 0 })
  const minion = { kind: 'minion', type: 'ranged', team: 1, hp: 300, r: 0.4, y: 60 }
  const near = sim.add({ ...minion, x: 62 })
  const far = sim.add({ ...minion, x: 66 })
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
  const archer = Object.assign(sim.heroes[1], { x: 60, y: 60, gold: 1350 })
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
    Object.assign(hero, { x: 60, y: 60 })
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
    sim.tick(0.05)
    for (const e of sim.events) {
      if (e.kind === 'cast') casters.add(e.src)
      if (e.kind === 'death' && e.targetKind === 'monster') junglers.add(e.src)
    }
    if (frame === 360) {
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
  Object.assign(hero, { x: 60, y: 60, level: 6, ranks: [3, 1, 0, 1], charges: 3 })
  return { sim, hero, ally, foe }
}

test('artisan primes a lantern, links it to a distant enemy and fires Q at the anchor', () => {
  const { sim, hero, foe } = artisanMatch()
  Object.assign(foe, { x: 68, y: 60 })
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
  const minion = sim.add({ team: 1, kind: 'minion', type: 'ranged', hp: 40, x: 64, y: 60, r: 0.4 })
  hero.mana = 40
  assert.deepEqual(think(sim, hero).cast, { skill: 0, x: 4, y: 0 })
  hero.stun = 1
  assert.equal(think(sim, hero).cast, undefined)
  hero.mana = 60
  assert.equal(think(sim, hero).cast.skill, 3)
  Object.assign(hero, { stun: 0, hp: 380 })
  assert.equal(think(sim, hero).cast.skill, 3)
  minion.hp = 0
  Object.assign(hero, map.spawns[0], { silver: upgradeCost })
  sim.input(hero.id, think(sim, hero))
  sim.tick()
  assert.equal(hero.upgrades[1], true)
  assert.equal(hero.silver, 0)
})

test('global support requires team vision and other bots only dismantle visible, ripe enemy lanterns', () => {
  const { sim, hero, ally, foe } = artisanMatch()
  hero.ranks[2] = 1
  Object.assign(foe, { x: 10, y: 21, hp: 100 })
  assert.equal(think(sim, hero).cast, undefined)
  Object.assign(ally, { x: 11, y: 21 })
  assert.deepEqual(think(sim, hero).cast, { skill: 2, x: -50, y: -39 })
  Object.assign(foe, map.spawns[1])
  Object.assign(ally, { x: 60, y: 60 })
  const lamp = sim.add({ team: 1, owner: foe.id, kind: 'keg', r: 0.5, x: 55, y: 55, hp: 1 })
  assert.equal(think(sim, ally).target, null)
  Object.assign(lamp, { x: 62, y: 60, hp: 2 })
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
  Object.assign(hero, { x: 60, y: 60, level: 6, points: 0, ranks: [3, 1, 1, 1] })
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
  for (let i = 0; i < 600 && hero.cs < 2; i++) {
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
  Object.assign(foe, { x: 62, y: 60 })
  assert.equal(think(sim, hero).cast, undefined)
  assert.equal(think(sim, hero).target, foe.id)
  foe.x = 67
  assert.equal(think(sim, hero).cast.skill, 0)
  hero.recast[0] = 2
  hero.qTarget = 99
  assert.equal(think(sim, hero).cast, undefined)
  hero.qTarget = foe.id
  assert.equal(think(sim, hero).cast.skill, 0)
  Object.assign(hero, { x: 60, y: 55 })
  Object.assign(foe, { x: 66, y: 52 })
  assert.equal(think(sim, hero).cast, undefined)
})

test('tide fighter jumps to a retreating ally before spending a ward or flash', () => {
  const { sim, hero, ally, foe } = tideMatch()
  Object.assign(foe, { x: 64, y: 60 })
  Object.assign(ally, { x: 57, y: 63 })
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
  Object.assign(foe, { x: 62, y: 60 })
  Object.assign(ally, { x: 56, y: 60 })
  hero.difficulty = 2
  sim.setBot(hero.id, true)
  const casts = []
  for (let i = 0; i < 35; i++) {
    sim.tick()
    for (const e of sim.events) if (e.src === hero.id && e.kind === 'cast') casts.push(e.skill)
  }
  assert.ok(hero.ward.x > 62)
  assert.deepEqual(casts.slice(0, 2), [3, 2])
  assert.ok(Math.hypot(foe.x - ally.x, foe.y - ally.y) < 2)
})
