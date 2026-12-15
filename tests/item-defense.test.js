import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as defense from '../server/items/defense.js'
import { Simulation } from '../server/simulation.js'

const spell = { kind: 'spell', type: 'magic', slot: 1 }
const attack = { kind: 'attack', type: 'physical' }

function duel(...items) {
  const h = {
    id: 1, type: 0, kind: 'hero', team: 0, items, level: 18, hp: 700, maxHp: 2000, baseHp: 1000,
    mana: 200, maxMana: 1500, shield: 0, atk: 160, baseAtk: 100, buffs: {}, gear: {}, gearCd: {}, now: 0,
    fightStart: -100, fightLast: -100, _input: { casts: new Map() },
  }
  const src = { id: 5, kind: 'hero', team: 1, buffs: {}, _hitBy: new Map() }
  const queue = []
  const sim = {
    time: 0, reflected: [], bleeds: [],
    refresh() {
      const s = { armor: 100, mr: 100, movePct: 0, tenacity: 0, omnivamp: 0, hp: 1000, atk: 60, sizePct: 0 }
      defense.stats(h, s)
      h.gearStats = s
    },
    after(delay, run) { queue.push({ time: sim.time + delay, run }) },
    shieldAmount(source, target, amount) { return amount },
    healAmount: Simulation.prototype.healAmount,
    heal(source, target, amount) { target.hp = Math.min(target.maxHp, target.hp + Math.round(amount)) },
    damage(...args) { sim.bleeds.push(args) },
    itemDamage(...args) { sim.reflected.push(args) },
  }
  function advance(seconds) {
    sim.time = h.now += seconds
    for (const id in h.gearCd) h.gearCd[id] = Math.max(0, h.gearCd[id] - seconds)
    while (queue.some(e => e.time <= sim.time)) queue.splice(queue.findIndex(e => e.time <= sim.time), 1)[0].run()
    defense.tick(sim, h)
    sim.refresh()
  }
  advance(0)
  return { h, src, sim, advance }
}

test('defense distinguishes attack, crit, turret and true damage, with capped flat mitigation', () => {
  const { sim, h, src } = duel(3047, 3143, 3082)
  assert.equal(defense.incoming(sim, src, h, 200, attack), 165)
  assert.equal(defense.incoming(sim, src, h, 200, { ...attack, crit: true }), 111)
  assert.equal(defense.incoming(sim, { kind: 'tower' }, h, 50, attack), 40)
  assert.equal(defense.incoming(sim, src, h, 200, { ...attack, type: 'true' }), 200)
  assert.equal(defense.incoming(sim, src, h, 200, spell), 200)
})

test('thorns reflect only attacks and apply grievous wounds to champions', () => {
  for (const [id, amount] of [[3076, 10], [3075, 30]]) {
    const { sim, src, h } = duel(id)
    defense.hurt(sim, src, h, 35, attack)
    defense.hurt(sim, src, h, 20, { type: 'magic', kind: 'item' })
    assert.deepEqual(sim.reflected, [[h, src, amount, 'magic']])
    assert.equal(src.buffs.grievous, 3)
  }
})

test('spell wards block one enemy spell including control and restart cooldown on champion hits', () => {
  for (const [id, cd] of [[4632, 60], [3102, 40], [3814, 40]]) {
    const { sim, src, h, advance } = duel(id)
    assert.ok(defense.blockSpell(sim, src, h))
    assert.ok(defense.justBlocked(sim, src, h))
    advance(1)
    assert.ok(!defense.justBlocked(sim, src, h))
    defense.hurt(sim, src, h, 10, attack)
    assert.equal(h.gearCd[id], cd)
    advance(cd - 1)
    assert.ok(!defense.blockSpell(sim, src, h))
    advance(1)
    assert.ok(defense.blockSpell(sim, src, h))
  }
})

test('typed shields stack independently, refill a partial layer and expire after removing the item', () => {
  const { sim, h, src, advance } = duel(2504, 3174)
  defense.hurt(sim, src, h, 40, attack)
  assert.equal(defense.shields(h, 'magic'), 300)
  assert.equal(defense.shields(h, 'physical'), 280)
  assert.equal(defense.absorb(h, 'true', 20), 0)
  assert.equal(defense.absorb(h, 'magic', 100), 100)
  defense.hurt(sim, src, h, 0, spell)
  advance(5)
  assert.equal(defense.shields(h), 200)
  advance(10)
  assert.equal(defense.shields(h), 300)
  h.items = [3173]
  advance(1)
  assert.equal(defense.shields(h), 0)
  defense.hurt(sim, src, h, 40, spell)
  assert.equal(defense.absorb(h, 'magic', 310), 280)
  defense.hurt(sim, src, h, 30, spell)
  assert.equal(defense.shields(h), 0)
})

test('lifeline guards the triggering hit and shares its cooldown with upgraded forms', () => {
  for (const [id, expected] of [[3040, 270], [3053, 600], [3155, 280], [3156, 290], [6673, 700]]) {
    const { sim, src, h, advance } = duel(id)
    defense.incoming(sim, src, h, 100, spell)
    assert.equal(defense.shields(h), 0)
    defense.incoming(sim, src, h, 101, spell)
    assert.equal(defense.shields(h), expected)
    assert.equal(h.gearCd[id], 90)
    if (id === 3053) {
      assert.equal(h.gearStats.atk, 110)
      advance(2.25)
      assert.equal(defense.shields(h), 300)
    }
    if (id === 3156) assert.equal(h.gearStats.omnivamp, 0.1)
    advance(5)
    assert.equal(h.gearStats.omnivamp, 0)
    h.items = [3156]
    defense.incoming(sim, src, h, 200, spell)
    assert.equal(defense.shields(h), 0)
  }
  const { h, src, sim } = duel(3156)
  h.type = 1
  defense.incoming(sim, src, h, 200, attack)
  assert.equal(defense.shields(h), 0)
  defense.incoming(sim, src, h, 200, spell)
  assert.equal(defense.shields(h), 218)
})

test('quest and allied shields survive without a slot, lifesteal only banks excess healing', () => {
  const { h, sim, src, advance } = duel(3072)
  h.hp = h.maxHp - 30
  defense.leech(sim, h, 40)
  assert.equal(defense.shields(h), 10)
  h.hp = h.maxHp
  defense.leech(sim, h, 500)
  assert.equal(defense.shields(h), 315)
  defense.barrier(sim, h, 1103, 125, Infinity)
  defense.barrier(sim, h, 3190, 300, 2.5, undefined, src)
  advance(1.25)
  assert.equal(defense.shields(h), 590)
  assert.equal(defense.barrier(sim, h, 3190, 100, 2.5, undefined, src), null)
  advance(30)
  assert.equal(defense.shields(h), 440)
  h.items = []
  advance(0.05)
  assert.equal(defense.shields(h), 125)
})

test('health lifeline grants temporary health and restores health in ten ticks', () => {
  const { sim, src, h, advance } = duel(2525)
  defense.incoming(sim, src, h, 101, attack)
  assert.equal(h.gearStats.hp, 1300)
  assert.equal(h.gearStats.tenacity, 0.25)
  assert.equal(h.gearStats.movePct, 0.1)
  advance(2.5)
  assert.equal(h.hp, 1075)
  advance(2.5)
  assert.equal(h.hp, 1450)
  assert.equal(h.gearStats.hp, 1000)
})

test('combat resistance bonuses stack, refresh and expire', () => {
  const { sim, src, h, advance } = duel(4401, 6665)
  h.fightStart = 0
  h.fightLast = 4
  for (let i = 0; i < 6; i++) defense.hurt(sim, src, h, 20, spell)
  assert.equal(h.gear.forceStacks, 1)
  for (let i = 0; i < 3; i++) defense.immobilize(sim, src, h)
  advance(1)
  defense.hurt(sim, src, h, 20, spell)
  assert.equal(h.gearStats.mr, 170)
  advance(4)
  assert.equal(h.gearStats.armor, 130)
  assert.equal(h.gearStats.mr, 221)
  defense.hit(sim, h, src)
  advance(5)
  assert.equal(h.gearStats.mr, 170)
  advance(2)
  assert.equal(h.gearStats.mr, 100)
})

test('deferred damage preserves the attacker, a recent takedown removes only earlier unpaid bleed', () => {
  const { h, src, sim, advance } = duel(6333)
  assert.equal(defense.incoming(sim, src, h, 100, attack), 70)
  advance(1)
  assert.deepEqual(sim.bleeds, [[src, h, 10, true, 0, { kind: 'bleed', type: 'true' }]])
  src._hitBy.set(h.id, 0)
  defense.kill(sim, h, src)
  h.type = 1
  assert.equal(defense.incoming(sim, src, h, 100, spell), 90)
  advance(3)
  assert.equal(sim.bleeds.reduce((sum, args) => sum + args[2], 0), 20)
  assert.equal(h.hp, 745)
})

test('revive cancels queued casts and restores half base health and full mana after four seconds', () => {
  const { sim, h, advance } = duel(3026)
  h.hp = 0
  h._input.casts.set(1, {})
  assert.ok(defense.revive(sim, h))
  assert.equal(h._input.casts.size, 0)
  assert.equal(h.untargetable, 4)
  advance(3.95)
  assert.equal(h.hp, 1)
  advance(0.05)
  assert.equal(h.hp, 500)
  assert.equal(h.mana, 1500)
  assert.equal(h.gearCd[3026], 300)
  assert.ok(!defense.revive(sim, h))
})

test('live damage, control, snapshot and kill credit follow spell ward, typed shield and rebirth', () => {
  const sim = new Simulation([{ hero: 0 }, null, null, null, null, { hero: 1 }])
  const [h, foe] = sim.heroes
  Object.assign(h, { x: 60, y: 60, items: [2504, 3026, 3102] })
  Object.assign(foe, { x: 63, y: 60 })
  sim.refresh(h)
  sim.tick()
  const shield = () => sim.snapshot(0).units.find(u => u.id === h.id).shield
  const original = Math.round(0.15 * h.maxHp)
  assert.equal(shield(), original)
  sim.damage(foe, h, 100, false, 0, { ...spell })
  sim.stun(h, 1, foe)
  assert.equal(h.stun, 0)
  assert.equal(shield(), original)
  sim.tick()
  assert.equal(sim.damage(foe, h, 100, false, 0, { ...spell }), 0)
  assert.ok(shield() > 0 && shield() < original)
  sim.damage(foe, h, 5000, true)
  assert.equal(h.hp, 1)
  assert.equal(sim.damage(foe, h, 5000, true), 0)
  for (let i = 0; i < 80; i++) sim.tick()
  assert.equal(h.untargetable, 0)
  assert.equal(h.hp, Math.round(h.baseHp / 2))
  assert.equal(foe.k, 0)
  sim.damage(foe, h, 5000, true)
  assert.equal(foe.k, 1)
  assert.equal(h.d, 1)
})
