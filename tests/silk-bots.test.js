import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { think, signalBots } from '../server/bots.js'
import { map } from '../shared/map.js'
import { heroes } from '../shared/data.js'

function duel(difficulty = 1, type = 3, secondFoe = false) {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 9, bot: true, lane: 2, difficulty }
  seats[5] = { hero: type, bot: false, lane: 2 }
  if (secondFoe) seats[6] = { hero: 1, bot: false, lane: 3 }
  const sim = new Simulation(seats)
  const [hero, foe, other] = sim.heroes
  for (const h of sim.heroes) {
    sim.gainXp(h, 2400)
    Object.assign(h, { x: map.size / 2, y: map.size / 2 })
  }
  foe.x += 4
  if (other) Object.assign(other, { x: foe.x + 3, y: foe.y + 2 })
  foe.ranks = [3, 1, 1, 1]
  return { sim, hero, foe }
}

test('silk assassin opens through the target, binds it, then follows the puppet in with W and E', () => {
  for (const difficulty of [0, 1, 2]) {
    const { sim, hero, foe } = duel(difficulty)
    const actions = []
    for (let frame = 0; frame < 100; frame++) {
      sim.tick()
      for (const e of sim.events) {
        if (e.kind === 'cast' && e.type === 9) actions.push((e.src === hero.id ? 'body' : 'puppet') + e.skill)
      }
    }
    assert.deepEqual(actions.slice(0, 6), ['body0', 'puppet1', 'puppet1', 'puppet3', 'body3', 'body1'])
    assert.ok(foe.hp < foe.maxHp && hero.puppetId == null)
  }
})

test('the puppet closes a gap, recalls on a retreat ping and never pursues a lost target', () => {
  const { sim, hero, foe } = duel()
  for (let i = 0; i < 7; i++) sim.tick()
  const p = sim.byId.get(hero.puppetId)
  assert.ok(p)
  foe.x = p.x + 4
  assert.equal(think(sim, hero).cast?.skill, 2)
  const visible = { x: foe.x, y: foe.y }
  Object.assign(foe, map.spawns[1])
  assert.equal(think(sim, hero).cast?.skill, 0)
  Object.assign(foe, visible)
  signalBots(sim, hero.team, 'retreat', hero.x, hero.y)
  for (let i = 0; i < 6; i++) sim.tick()
  assert.equal(hero.puppetId, null)
  assert.ok(hero.shield)
})

test('the puppet hands control back with R instead of pulling the body into a second enemy', () => {
  const { sim, hero, foe } = duel(1, 3, true)
  const start = hero.x
  for (let i = 0; i < 45; i++) {
    sim.tick()
    const transfer = sim.events.find(e => e.kind === 'cast' && e.puppet && e.binding)
    if (!transfer) continue
    assert.equal(transfer.skill, 2)
    assert.equal(hero.puppetId, null)
    assert.equal(hero.x, start)
    assert.ok(foe.stun)
    return
  }
  assert.fail('expected a ranged handoff')
})

test('the body saves E until a strand will connect', () => {
  const { sim, hero, foe } = duel()
  hero.cd[0] = hero.cd[3] = 5
  foe.x = hero.x + heroes[9].skills[1].range
  assert.equal(think(sim, hero).cast, undefined)
  foe.x -= 2
  assert.equal(think(sim, hero).cast.skill, 1)
})

test('a silk bot only spends fragments on a real enemy kit, and uses its spells before returning', () => {
  for (let type = 0; type < 9; type++) {
    const { sim, hero, foe } = duel(2, type)
    hero.shards = heroes[9].passive.cost
    let borrowed = false
    for (let i = 0; i < 40; i++) {
      sim.tick()
      if (sim.events.some(e => e.kind === 'cast' && e.type === foe.type && e.src === hero.puppetId && e.skill < 4)) {
        borrowed = true
        break
      }
    }
    assert.ok(borrowed, heroes[type].name)
    assert.ok(hero.shards < heroes[9].passive.cost)
    signalBots(sim, hero.team, 'retreat', hero.x, hero.y)
    for (let i = 0; i < 45 && hero.puppetId != null; i++) sim.tick()
    assert.equal(hero.puppetId, null)
  }
  const { sim, hero } = duel(2, 9)
  hero.shards = heroes[9].passive.cost
  for (let i = 0; i < 30; i++) sim.tick()
  assert.equal(hero.puppetId, null)
  assert.ok(hero.shards >= heroes[9].passive.cost)
})

test('the body spends R on a normal stun, never on puppet backlash', () => {
  const { sim, hero } = duel()
  sim.stun(hero, 1)
  const order = think(sim, hero)
  assert.equal(order.cast.skill, 2)
  assert.ok(order.cast.x < 0 && order.cast.y > 0)
  hero.backlash = 1
  assert.equal(think(sim, hero).cast, undefined)
})
