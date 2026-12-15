import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { death, hit, outgoing, stats, tick } from '../server/items/magic.js'

const spell = { kind: 'spell', type: 'magic', slot: 0 }
const attack = { kind: 'attack', type: 'physical' }

function duel(...items) {
  const unit = (id, team, x) => ({
    id, team, x, y: 0, type: 2, kind: 'hero', hp: 1000, maxHp: 1000, gear: {}, buffs: {}, items: [],
    now: 0, ap: 0, gearCd: {}, fightStart: -100, fightLast: -100,
  })
  const h = unit(0, 0, 0), t = unit(5, 1, 5), other = unit(6, 1, 18)
  h.items = items
  const pending = []
  const sim = {
    heroes: [h, t, other], units: [h, t, other], time: 0,
    after(delay, run) { pending.push({ at: sim.time + delay, run }) },
    slow(target, amount, duration) { target.slow = [amount, duration] },
    reveal(team, target, radius, duration) { sim.sight = [team, target.id, radius, duration] },
    itemDamage(source, target, damage, type) {
      target.hp -= Math.round(damage)
      hit(sim, source, target, damage, { kind: 'item', type })
    },
  }
  function step(seconds) {
    for (let i = 0; i < Math.round(seconds * 20); i++) {
      sim.time = h.now = Math.round((sim.time + 0.05) * 20) / 20
      for (const id in h.gearCd) h.gearCd[id] = Math.max(0, Math.round(h.gearCd[id] * 20) - 1) / 20
      for (const u of sim.heroes) tick(sim, u)
      while (pending.some(p => p.at <= sim.time)) pending.splice(pending.findIndex(p => p.at <= sim.time), 1)[0].run()
    }
  }
  return { sim, h, t, other, step }
}

test('spell burns retain half-second cadence, refresh, and respect monster damage caps', () => {
  const { sim, h, t, other, step } = duel(2508)
  hit(sim, h, t, 10, spell)
  step(0.25)
  hit(sim, h, t, 10, spell)
  step(0.25)
  assert.equal(t.hp, 997)
  step(3)
  assert.equal(t.hp, 985)
  h.items = [6653, 2503]
  h.ap = 100
  Object.assign(other, { kind: 'monster', type: 'dragon', maxHp: 10000 })
  hit(sim, h, other, 10, spell)
  hit(sim, h, t, 10, spell)
  const s = { apPct: 0 }
  stats(h, s)
  assert.equal(s.apPct, 0.08)
  step(3)
  assert.equal(t.hp, 985 - 66 - 60)
  assert.equal(other.hp, 1000 - 126 - 120)
  assert.equal(h.gear.skillBurns.size, 0)
})

test('ultimate ground burn stays in place, ends at 3s, and does not stack on one target', () => {
  const { sim, h, t, other, step } = duel(3118)
  other.x = 5.5
  const ultimate = { ...spell, slot: 2 }
  hit(sim, h, t, 10, ultimate)
  hit(sim, h, other, 10, ultimate)
  assert.equal(t.gear.mrFlatShred, 10)
  assert.equal(h.gear.scorches.size, 1)
  other.x = 10
  step(3)
  assert.equal(other.hp, 985)
  assert.equal(t.hp, 820)
  assert.equal(t.gear.mrFlatShred, 0)
  assert.equal(other.gear.mrFlatShred, 0)
})

test('spell debuffs distinguish physical from magical, stack by skill and expire independently', () => {
  const { sim, h, t, step } = duel(3916, 8010, 6694, 3161, 4629)
  hit(sim, h, t, 10, attack)
  assert.equal(t.buffs.grievous, undefined)
  hit(sim, h, t, 10, spell)
  hit(sim, h, t, 10, spell)
  assert.equal(t.gear.mrShred, 0.075)
  assert.equal(t.buffs.grievous, 3)
  assert.equal(outgoing(sim, h, t, 100, spell), 103)
  assert.equal(t.slow, undefined)
  t.hp = 400
  for (const slot of [1, 2, 3]) hit(sim, h, t, 10, { ...spell, slot })
  assert.equal(t.gear.mrShred, 0.3)
  assert.deepEqual(t.slow, [0.3, 1])
  assert.equal(Math.round(outgoing(sim, h, t, 100, spell)), 112)
  const s = { move: 0, basicHaste: 0 }
  stats(h, s)
  assert.deepEqual(s, { move: 20, basicHaste: 25 })
  step(6)
  assert.equal(t.gear.mrShred, 0)
  assert.equal(outgoing(sim, h, t, 100, spell), 100)
})

test('range marks include the triggering hit, affect only their caster and reveal nearby heroes briefly', () => {
  const { sim, h, t, other, step } = duel(4628, 3116)
  other.x = 12
  assert.equal(Math.round(outgoing(sim, h, t, 100, spell)), 110)
  hit(sim, h, t, 110, spell)
  assert.deepEqual(sim.sight, [0, 5, 1400 / 125, 2])
  assert.equal(t.gear.focusedUntil, 6)
  assert.equal(other.gear.focusedUntil, 3)
  assert.deepEqual(t.slow, [0.3, 1])
  assert.equal(Math.round(outgoing(sim, h, other, 100, attack)), 110)
  assert.equal(outgoing(sim, { ...h, id: 1 }, other, 100, attack), 100)
  step(3)
  assert.equal(outgoing(sim, h, other, 100, attack), 100)
  assert.equal(Math.round(outgoing(sim, h, t, 100, attack)), 110)
})

test('storm uses a rolling window, detonates once on early death, then cools down', () => {
  const { sim, h, t, other, step } = duel(4646)
  hit(sim, h, t, 200, spell)
  step(2.55)
  hit(sim, h, t, 50, attack)
  assert.ok(!h.gear.squall)
  hit(sim, h, t, 200, spell)
  other.x = 6
  t.hp = 0
  death(sim, t)
  assert.equal(other.hp, 875)
  step(3)
  hit(sim, h, other, 250, spell)
  assert.ok(!h.gear.squall)
  step(27)
  hit(sim, h, other, 250, spell)
  step(2)
  assert.equal(other.hp, 750)
})

test('six echo charges split between nearby targets, with remaining charges returning over time', () => {
  const { sim, h, t, other, step } = duel(6655)
  other.x = 8
  h.ap = 100
  hit(sim, h, t, 50, spell)
  hit(sim, h, t, 50, spell)
  assert.equal(t.hp, 920)
  assert.equal(other.hp, 1000)
  step(1.25)
  assert.equal(t.hp, 856)
  assert.equal(other.hp, 920)
})

test('epic item damage does not call itself, and attacks shorten only the slingshot cooldown', () => {
  const { sim, h, t } = duel(3144, 3145, 3165, 3116, 3161)
  hit(sim, h, t, 50, attack)
  assert.equal(t.hp, 895)
  assert.equal(t.buffs.grievous, 3)
  assert.deepEqual(t.slow, [0.3, 1])
  assert.equal(h.gear.spearStacks, undefined)
  for (let i = 0; i < 40; i++) hit(sim, h, t, 50, attack)
  assert.equal(t.hp, 855)
})

test('combat ramp, ranged omnivamp and low health finishers apply to appropriate damage types', () => {
  const { sim, h, t, step } = duel(3147, 4633, 4645)
  h.fightStart = h.fightLast = 0
  step(4)
  const s = { ap: 0, hp: 350, omnivamp: 0 }
  stats(h, s)
  assert.equal(s.ap, 7)
  assert.equal(s.omnivamp, 0.06)
  assert.equal(outgoing(sim, h, t, 100, spell), 106 * 1.08)
  t.hp = 399
  assert.equal(outgoing(sim, h, t, 100, spell), 106 * 1.08 * 1.2)
  assert.equal(outgoing(sim, h, t, 100, { ...spell, type: 'true' }), 120)
  assert.equal(outgoing(sim, h, t, 100, { kind: 'summoner', type: 'true' }), 100)
})
