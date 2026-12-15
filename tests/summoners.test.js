import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cooldown, defaultSpells, skillFor, summoners, validSpells } from '../shared/data.js'
import { map } from '../shared/map.js'
import { cast } from '../server/abilities.js'
import { Simulation } from '../server/simulation.js'
import { think } from '../server/bots.js'
import { castDuration } from '../client/effects/casts.js'

function duel(spells, enemySpells = defaultSpells) {
  const seats = Array(10).fill(null)
  seats[0] = { hero: 2, name: '月', spells, bot: false }
  seats[5] = { hero: 1, name: '羽', spells: enemySpells, bot: false }
  const sim = new Simulation(seats)
  const me = Object.assign(sim.byId.get(0), { x: 60, y: 60, angle: 0 })
  const foe = Object.assign(sim.byId.get(5), { x: 63, y: 60 })
  const advance = (n) => {
    for (let i = 0; i < n; i++) sim.tick()
  }
  return { sim, me, foe, advance }
}

test('two distinct spell IDs are required and both orders survive battle snapshots', () => {
  for (const bad of [null, {}, [], [1], [0, 1, 2], [0, '1'], [1, 1], [0, -1], [2.5, 0], [0, summoners.length]])
    assert.equal(validSpells(bad), false)
  for (const a of summoners.keys()) for (const b of summoners.keys()) {
    if (a === b) continue
    const pair = [a, b]
    assert.ok(validSpells(pair))
    const { sim } = duel(pair)
    const h = sim.snapshot(0).units.find((u) => u.id === 0)
    assert.deepEqual(h.spells, pair)
    for (const [slot, index] of pair.entries()) {
      assert.equal(skillFor(h, slot + 4), summoners[index])
      assert.equal(cooldown(h, slot + 4), summoners[index].cd)
    }
  }
})

test('all eight spells cast from either key and spend exactly one cooldown with no mana', () => {
  for (const [index, def] of summoners.entries()) {
    for (const slot of [4, 5]) {
      const second = index === 0 ? 1 : 0
      const { sim, me } = duel(slot === 4 ? [index, second] : [second, index])
      me.mana = 0
      if (def.spell === 'smite') Object.assign(sim.units.find((u) => u.kind === 'monster'), { x: 63, y: 60 })
      assert.ok(cast(sim, me, slot, 3, 0), def.name)
      assert.equal(cast(sim, me, slot, 3, 0), false)
      assert.equal(me.mana, 0)
      assert.equal(me.cd[slot], def.cd)
      assert.equal(me.cd[9 - slot], 0)
      const events = sim.events.filter((e) => e.kind === 'cast')
      assert.equal(events.length, 1)
      assert.equal(events[0].spell, def.spell)
      assert.ok(castDuration(events[0]) > 0)
    }
  }
})

test('reversed heal and flash work through player input and bot takeover', () => {
  const { sim, me, advance } = duel([1, 0])
  me.hp = 100
  assert.equal(think(sim, me).cast.skill, 4)
  sim.input(me.id, { cast: { skill: 4, x: 0, y: 0 } })
  advance(1)
  assert.equal(me.hp, 199)
  assert.equal(me.x, 60)
  sim.input(me.id, { cast: { skill: 5, ground: { x: 60, y: 69 } } })
  advance(1)
  assert.equal(me.y, 64)
  assert.deepEqual(sim.snapshot(0).units[0].spells, [1, 0])
})

test('barrier absorbs damage and ghost increases speed only for the specified duration', () => {
  const { sim, me, foe, advance } = duel([2, 3])
  const speed = me.speed
  cast(sim, me, 4)
  assert.equal(me.shield, 150)
  assert.equal(sim.damage(foe, me, 50), 0)
  cast(sim, me, 5)
  assert.equal(me.speed, speed * 1.35)
  assert.equal(sim.snapshot(0).units[0].buffs.ghost, 8)
  advance(50)
  assert.equal(me.shield, 0)
  advance(110)
  assert.equal(me.speed, speed)
  assert.equal(me.buffs.ghost, undefined)
})

test('pointed spells reject hidden or out-of-range units and wrong target types without cooldown', () => {
  const { sim, me, foe } = duel([4, 6])
  assert.equal(cast(sim, me, 5, 3, 0), false)
  const { x, y } = map.brush[12]
  Object.assign(me, { x, y: y + 4 })
  Object.assign(foe, { x, y })
  assert.equal(sim.visible(0, foe), false)
  assert.equal(cast(sim, me, 4, 0, -4), false)
  assert.equal(cast(sim, me, 4), false)
  Object.assign(foe, { x: me.x + 8, y: me.y })
  assert.equal(cast(sim, me, 4, 8, 0), false)
  assert.deepEqual(me.cd.slice(4), [0, 0])
  const creep = Object.assign(sim.units.find((u) => u.kind === 'monster'), { x: me.x, y: me.y + 2, armor: .9 })
  const hp = creep.hp
  assert.ok(cast(sim, me, 5))
  assert.equal(creep.hp, hp - 450)
})

test('ignite burns through armor for five hits and exhaust reduces non-true damage', () => {
  const { sim, me, foe, advance } = duel([4, 5])
  foe.armor = 400
  const hp = foe.hp
  assert.ok(cast(sim, me, 4))
  assert.equal(sim.heal(foe, foe, 10), 6)
  assert.ok(cast(sim, me, 5))
  assert.equal(foe._slow, .35)
  assert.equal(sim.damage(foe, me, 100), Math.round(65 * 100 / (100 + me.armor)))
  assert.equal(sim.damage(foe, me, 100, true), 100)
  advance(60)
  assert.equal(sim.damage(foe, me, 100), Math.round(100 * 100 / (100 + me.armor)))
  advance(40)
  const regen = Math.floor(5 * foe.hpRegen * 0.6)
  assert.equal(hp - foe.hp, 80 - 6 - regen)
  assert.equal(sim.heal(foe, foe, 10), 10)
})

test('cleanse works while stunned, removes debuffs and mitigates subsequent control', () => {
  const { sim, me, foe, advance } = duel([0, 7], [4, 5])
  cast(sim, foe, 4)
  cast(sim, foe, 5)
  sim.stun(me, 2)
  const hp = me.hp
  sim.input(me.id, { cast: { skill: 4, x: -2, y: 0 } })
  sim.input(me.id, { cast: { skill: 5, x: 0, y: 0 } })
  advance(1)
  assert.deepEqual([me.stun, me._slow, me.cd[4], me.cd[5]], [0, 0, 0, 110])
  assert.deepEqual(me.buffs, { cleanse: 3 })
  sim.stun(me, 2)
  sim.slow(me, .25, 2)
  assert.deepEqual([me.stun, me._slowTime], [.7, .7])
  advance(82)
  assert.equal(me.hp, hp)
  sim.stun(me, 2)
  assert.equal(me.stun, 2)
})
