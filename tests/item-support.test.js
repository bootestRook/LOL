import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as support from '../server/items/support.js'

function match(...items) {
  const heroes = [0, 1, 2, 5].map(id => ({
    id, kind: 'hero', type: 0, team: Number(id === 5), x: id, y: 0, level: 11,
    ap: 100, hp: 500, maxHp: 1000, now: 0, items: id === 0 ? items : [], gear: {},
  }))
  const [h, ally, other, enemy] = heroes
  const sim = {
    heroes, units: [...heroes], time: 0,
    itemDamage(source, target, value, type) {
      assert.equal(type, 'magic')
      target.hp -= value
    },
    heal(source, target, value) { target.hp += value },
    shield(target, value, duration) { target.shield = value; target._shieldTime = duration },
    slow(target, amount, duration) { target.slow = [amount, duration] },
    refresh(unit) { unit.now = this.time },
  }
  return { sim, h, ally, other, enemy }
}

function stats(h, now) {
  h.now = now
  const s = { abilityHaste: 0, ultHaste: 0, ap: 0, manaRegen: 1.5, healPower: 0, move: 0, attackSpeed: 0, movePct: 0, hp: 0 }
  support.stats(h, s)
  return s
}

test('protecting an ally empowers both for six seconds, including on-hit damage on an empty inventory', () => {
  const { sim, h, ally, enemy } = match(3504, 6616, 6621)
  support.aid(sim, h, ally, 100, 'heal')
  assert.equal(stats(h, 1).ap, 62.5)
  assert.equal(stats(h, 1).healPower, 0.03)
  assert.equal(stats(ally, 1).attackSpeed, 0.25)
  assert.equal(stats(ally, 1).abilityHaste, 15)
  support.onHit(sim, ally, enemy)
  assert.equal(enemy.hp, 480)
  assert.equal(stats(ally, 6).ap, 0)
  assert.equal(stats(h, 6).attackSpeed, 0)
})

test('chain aid prefers a wounded teammate, otherwise extends the primary shield instead of replacing it', () => {
  const { sim, h, ally, other, enemy } = match(6617, 6620)
  support.hit(sim, h, enemy, 30, { raw: 100, kind: 'attack' })
  support.aid(sim, h, ally, 100, 'heal')
  assert.equal(ally.hp, 530)
  assert.equal(other.hp, 530)
  support.hit(sim, h, enemy, 300, { raw: 1000, kind: 'attack' })
  Object.assign(ally, { shield: 100, _shieldTime: 3 })
  support.aid(sim, h, ally, 100, 'shield')
  assert.equal(other.shield, 35)
  assert.equal(other._shieldTime, 3)
  assert.equal(ally.hp, 710) // level 11 cap of 180
  other.x = 30
  support.aid(sim, h, ally, 100, 'shield')
  assert.equal(ally.shield, 135)
  assert.equal(ally.hp, 710)
  assert.equal(h.hp, 500)
  const layer = { amount: 300, until: 2.5, decay: 120 }
  support.aid(sim, h, ally, 300, 'shield', layer)
  assert.deepEqual(layer, { amount: 405, until: 2.5, decay: 162 })
  assert.equal(ally.shield, 135)
})

test('a single ally receives independent one-use attack and defense bonuses, with an eight second recharge', () => {
  const { sim, h, ally, other, enemy } = match(3870)
  h.level = 18
  support.aid(sim, h, ally, 200, 'shield')
  support.aid(sim, h, other, 200, 'shield')
  const attack = { kind: 'attack', type: 'physical' }
  assert.equal(support.incoming(sim, enemy, ally, 200, attack), 6)
  assert.equal(support.incoming(sim, enemy, ally, 200, attack), 200)
  assert.equal(support.incoming(sim, enemy, other, 200, attack), 200)
  support.onHit(sim, ally, enemy)
  support.onHit(sim, ally, enemy)
  assert.equal(enemy.hp, 340)
  sim.time = 8
  support.aid(sim, h, other, 100, 'heal')
  support.hit(sim, other, enemy, 20, { kind: 'spell', slot: 2 })
  assert.equal(enemy.hp, 180)
  sim.time = 11
  assert.equal(support.incoming(sim, enemy, other, 200, attack), 200)
})

test('slows activate the aura and temporary health while only immobilization marks enemies', () => {
  const { sim, h, ally, other, enemy } = match(2524, 3876, 4005)
  other.hp = 100
  support.control(sim, h, enemy, false)
  assert.equal(enemy.gear.vulnerable, undefined)
  assert.equal(stats(h, 0).move, 20)
  assert.equal(stats(ally, 0).attackSpeed, 0.3)
  assert.equal(stats(ally, 0).hp, 0)
  assert.equal(stats(other, 0).hp, 125)
  assert.equal(stats(other, 1.25).movePct, 0.1)
  assert.equal(stats(other, 2.5).hp, 0)
  sim.time = 3
  h.type = 1
  support.control(sim, h, enemy, true)
  assert.equal(enemy.gear.vulnerable, 0.07)
  assert.equal(enemy.gear.vulnerableUntil, 7)
  assert.equal(stats(other, 3).hp, 0)
  assert.equal(stats(ally, 3).attackSpeed, 0.2)
  assert.equal(stats(h, 7).move, 0)
})

test('protection ends after two seconds and recharges only while safe', () => {
  const { sim, h, enemy } = match(3869)
  enemy.x = 2
  const attack = { kind: 'attack', type: 'physical' }
  assert.equal(support.incoming(sim, enemy, h, 100, attack), 65)
  sim.time = 1
  assert.equal(support.incoming(sim, enemy, h, 100, attack), 65)
  sim.time = 2
  support.tick(sim, h)
  assert.deepEqual(enemy.slow, [0.5, 1.5])
  sim.time = 10
  assert.equal(support.incoming(sim, enemy, h, 100, attack), 100)
  sim.time = 24
  assert.equal(support.incoming(sim, enemy, h, 100, attack), 100)
  sim.time = 42
  h.type = 1
  assert.equal(support.incoming(sim, enemy, h, 100, attack), 75)
})

test('the ultimate storm waits for an enemy and totals 150 magic damage over 20 pulses', () => {
  const { sim, h, enemy } = match(3050)
  assert.equal(stats(h, 0).ultHaste, 15)
  support.cast(sim, h, 2)
  sim.time = 2
  support.tick(sim, h)
  enemy.x = 2
  for (let i = 0; i < 21; ++i) {
    sim.time = 3 + i / 4
    support.tick(sim, h)
  }
  assert.equal(enemy.hp, 350)
  assert.deepEqual(enemy.slow, [0.3, 0.25])
  support.cast(sim, h, 2)
  support.tick(sim, h)
  assert.equal(enemy.hp, 350)
})

test('the delayed explosion stays where the spell landed and caps monster damage', () => {
  const { sim, h, enemy } = match(3871)
  const monster = { ...enemy, kind: 'monster', team: 2, maxHp: 20000 }
  sim.units.push(monster)
  const pending = []
  sim.after = (delay, fn) => { assert.equal(delay, 0.5); pending.push(fn) }
  for (let i = 0; i < 2; ++i) support.hit(sim, h, enemy, 20, { kind: 'spell', slot: 0 })
  enemy.x = 10
  assert.equal(pending.length, 1)
  pending[0]()
  assert.equal(monster.hp, 200)
  assert.equal(enemy.hp, 500)
})

test('death novas require recent damage and reach each ally exactly once', () => {
  const { sim, h, ally, other, enemy } = match(3137)
  enemy._hitBy = new Map([[h.id, 0]])
  sim.time = 4
  support.kill(sim, h, enemy, true)
  assert.equal(h.gear.nova, undefined)
  enemy._hitBy.set(h.id, 3)
  support.kill(sim, h, enemy, true)
  sim.time = 4.6
  support.tick(sim, h)
  assert.equal(other.hp, 620)
  assert.equal(ally.hp, 500)
  sim.time = 5
  support.tick(sim, h)
  assert.equal(other.hp, 620)
  assert.equal(h.hp, 620)
  assert.equal(ally.hp, 620)
})
