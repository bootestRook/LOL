import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { heroes } from '../shared/data.js'
import { cast, launch, onHit, tick } from '../server/items/marks.js'
import { shields, leech } from '../server/items/defense.js'
import { primeSpellblade } from '../server/spellblade.js'

function match(type, ...items) {
  const sim = new Simulation([{ hero: type }, null, null, null, null, { hero: 0 }, { hero: 0 }, { hero: 0 }])
  const [h, foe, other, last] = sim.heroes
  Object.assign(h, { x: 60, y: 60, items, stacks: items.map(() => 1) })
  // No mitigation or passive regeneration, so impacts report the item formulas directly.
  for (const [i, t] of [foe, other, last].entries())
    Object.assign(t, { x: 62 + i * 2, y: 60, hp: 5000, maxHp: 5000, armor: 0, mr: 0, hpRegen: 0 })
  sim.refresh(h)
  function attack(t = foe, crit = false) {
    const ctx = { kind: 'attack', type: 'physical', crit, base: 100 }
    launch(sim, h, t, ctx)
    return sim.damage(h, t, crit ? 200 : 100, false, 0, ctx)
  }
  return { sim, h, foe, other, last, attack }
}

test('real projectile carries physical and magic on-hit bonuses exactly once at impact', () => {
  const { sim, h, foe } = match(1, 1043, 3091, 3115)
  sim.input(h.id, { attack: true, target: foe.id })
  sim.tick()
  while (h._swing) sim.tick()
  assert.equal(foe.hp, 5000)
  sim.input(h.id, { stop: true })
  for (let i = 0; i < 3; i++) sim.tick()
  assert.equal(5000 - foe.hp, h.atk + 15 + 45 + 15 + 0.15 * h.ap)
})

test('a phantom hit follows four attack speed stacks and three more attacks, then expires', () => {
  const { sim, h, foe, attack } = match(1, 3124, 1043)
  for (let i = 0; i < 7; i++) attack()
  sim.refresh(h)
  assert.equal(h.gearStats.attackSpeed, 0.25 + 0.15 + 0.32)
  assert.equal(5000 - foe.hp, 7 * 145)
  for (let i = 0; i < 3; i++) sim.tick()
  assert.equal(5000 - foe.hp, 7 * 145 + 45)
  sim.time = h.now = 4
  sim.refresh(h)
  assert.equal(h.gearStats.attackSpeed, 0.4)
})

test('secondary bolts only acquire visible front targets, carry effects and never fire again', () => {
  const { sim, h, foe, other, last, attack } = match(1, 3085, 1043)
  last.x = 59
  attack(foe, true)
  assert.equal(5000 - foe.hp, 215)
  assert.deepEqual(sim.events.filter(e => e.kind === 'attack').map(e => e.target), [other.id])
  for (let i = 0; i < 9; i++) sim.tick()
  assert.equal(5000 - other.hp, Math.round(h.atk * 1.2) + 15)
  assert.equal(last.hp, 5000)
})

test('one shared full charge discharges once and only secondary lightning hits repeat on-hit effects', () => {
  const { sim, h, foe, other, last, attack } = match(1, 3087, 3094, 3095, 1043)
  tick(sim, h, 0.05)
  h.x -= 20
  tick(sim, h, 0.05)
  sim.refresh(h)
  assert.equal(h.range, heroes[1].range + 150 / 125)
  attack()
  assert.deepEqual([foe, other, last].map(t => 5000 - t.hp), [100 + 15 + 40 + 100 + 60, 75, 75])
  sim.refresh(h)
  assert.equal(h.range, heroes[1].range)
  assert.equal(h.gearStats.movePct, 0.04 + 0.04 + 0.45)
  attack()
  assert.equal(h.gear.charge, 15)
  assert.equal(5000 - other.hp, 75)
})

test('ultimate grants three empowered attacks with distinct forced and natural critical hits', () => {
  const { sim, h, foe, attack } = match(1, 2512, 3073)
  cast(sim, h, 2)
  sim.refresh(h)
  assert.equal(h.ultHaste, 60)
  assert.equal(h.gearStats.movePct, 0.04 + 0.1)
  assert.equal(h.gearStats.attackSpeed, 0.45 + 0.2 + 0.5 + 0.25)
  assert.equal(attack(), 160)
  assert.equal(attack(foe, true), 200)
  assert.equal(attack(), 160)
  cast(sim, h, 2)
  assert.equal(attack(), 100)
  assert.equal(5000 - foe.hp, 160 + 230 + 160 + 100)
})

test('per-target criticals heal, convert only excess into temporary health, then cool down', () => {
  const { h, other, attack } = match(0, 6610)
  h.hp -= 300
  const start = h.hp
  assert.equal(attack(), 160)
  assert.equal(h.hp - start, Math.round(h.baseAtk * 0.9 + 300 * 0.04))
  assert.equal(attack(), 100)
  const max = h.hp = h.maxHp
  assert.equal(attack(other), 160)
  assert.equal(h.maxHp - max, Math.round(h.baseAtk * 0.9))
  assert.equal(h.hp, h.maxHp)
})

test('life steal overheal uses an independent barrier capped by level', () => {
  const { sim, h } = match(1, 3072)
  h.hp -= 10
  leech(sim, h, 30)
  assert.equal(shields(h), 20)
  leech(sim, h, 400)
  assert.equal(shields(h), 165)
  h.level = 18
  leech(sim, h, 400)
  assert.equal(shields(h), 315)
})

test('overheal is computed after healing bonuses and wounds, before shield reductions', () => {
  const { sim, h, attack } = match(0, 3072, 3065, 6610)
  h.buffs.grievous = 3
  h.gear.shieldCut = 0.5
  h.hp -= 15
  leech(sim, h, 100)
  assert.equal(h.hp, h.maxHp)
  assert.equal(shields(h), (100 * 1.25 * 0.6 - 15) / 2)
  const max = h.maxHp
  attack()
  assert.equal(h.maxHp - max, Math.round(h.baseAtk * 0.9 * 1.25 * 0.6))
})

test('the fifth siege strike supplies a life steal barrier independent of the basic hit', () => {
  const { h, attack } = match(0, 3181, 3072)
  for (let i = 0; i < 4; i++) attack()
  assert.equal(shields(h), 0)
  attack()
  assert.equal(shields(h), Math.round(Math.round(1.2 * h.baseAtk + 0.05 * h.maxHp) * h.lifesteal))
})

test('on-hit stacks alternate resists and penetration and reapply without counting secondary arrows', () => {
  const { sim, h, foe } = match(1, 3302, 3153)
  for (let i = 0; i < 6; i++) onHit(sim, h, foe, foe.hp)
  assert.equal(foe._slow, 0.3)
  sim.refresh(h)
  assert.equal(h.gearStats.armor, 18)
  assert.equal(h.gearStats.mr, 18)
  assert.ok(Math.abs(h.gearStats.armorPen - 0.3) < 1e-7)
  assert.equal(h.gearStats.armorPen, h.gearStats.magicPenPct)
  sim.time = h.now = 6
  onHit(sim, h, foe, foe.hp, true)
  sim.refresh(h)
  assert.equal(h.gearStats.armor, 0)
  assert.equal(h.gearStats.magicPenPct, 0)
})

test('ranged third-hit damage scales with missing health and basic cooldowns use the remainder', () => {
  const { h, foe, attack } = match(1, 6672, 6675)
  h.cd = [10, 2, 65, 6, 10, 20]
  attack()
  assert.deepEqual(h.cd, [8.5, 1.7, 65, 5.1, 10, 20])
  attack()
  foe.hp = foe.maxHp / 2
  attack()
  assert.equal(2500 - foe.hp, 100 + 120 * 1.375)
})

test('range scaling and the takedown bonus use distinct distance and duration limits', () => {
  const { sim, h, foe, other, attack } = match(1, 2523)
  assert.equal(attack(), 105)
  assert.equal(attack(other), 110)
  foe.hp = 1
  attack()
  sim.refresh(h)
  assert.equal(h.range, heroes[1].range + 100 / 125)
  sim.time = h.now = 8
  sim.refresh(h)
  assert.equal(h.range, heroes[1].range)
})

test('attack growth is capped while combat speed and flat move speed expire separately', () => {
  const { sim, h, foe, attack } = match(1, 3032, 3044)
  attack()
  sim.refresh(h)
  assert.equal(h.crit, 0.002)
  assert.equal(h.gearStats.move, 10)
  assert.equal(h.gearStats.attackSpeed, 0.75)
  assert.equal(h.gearCd[3032], 29)
  attack(foe, true)
  assert.equal(h.gearCd[3032], 27)
  for (let i = 0; i < 125; i++) launch(sim, h, foe, {})
  sim.time = h.now = 2
  sim.refresh(h)
  assert.equal(h.crit, 0.25)
  assert.equal(h.gearStats.move, 0)
  sim.time = h.now = 6
  sim.refresh(h)
  assert.equal(h.gearStats.attackSpeed, 0.45)
})

test('movement charges armor and a spell consumes only the energized proc', () => {
  const { sim, h, foe, attack } = match(0, 3742, 6699)
  tick(sim, h, 0.05)
  for (let i = 0; i < 75; i++) {
    h.x += 0.3
    tick(sim, h, 0.05)
  }
  sim.refresh(h)
  assert.equal(h.gearStats.move, 20)
  assert.equal(h.gearStats.slowResist, 0.15)
  sim.damage(h, foe, 100, false, 0, { kind: 'spell', type: 'physical', slot: 1 })
  sim.refresh(h)
  assert.equal(5000 - foe.hp, 500)
  assert.equal(h.gearStats.lethality, 25)
  assert.equal(h.gearStats.move, 20)
  attack()
  sim.refresh(h)
  assert.equal(h.gearStats.move, 0)
  assert.equal(4500 - foe.hp, 100 + 40 + h.baseAtk)
})

test('enchanted bolt reserves one spellblade and two on-hit applications without extra basic attacks', () => {
  const { sim, h, foe } = match(1, 2510, 1043)
  Object.assign(foe, { armor: 100, mr: 0 })
  primeSpellblade(h, sim.time)
  sim.input(h.id, { attack: true, target: foe.id })
  for (let i = 0; i < 11; i++) sim.tick()
  const blade = Math.round(h.baseAtk * 0.75 + h.ap * 0.1)
  assert.equal(5000 - foe.hp, Math.round(h.atk / 2) + blade + 2 * Math.round(15 / 2))
  assert.equal(h._hits, 1)
  assert.equal(h._bladeUntil, 0)
})

test('ghosted movement ignores soldiers but preserves separate-building collision', () => {
  const { sim, h, foe, other, last } = match(1, 3046)
  other.x = last.x = 70
  const unit = { kind: 'minion', x: 60.1, y: 60, hp: 100, r: 0.5, team: foe.team }
  sim.units = [h, unit]
  sim.separate(h)
  assert.equal(h.x, 60)
  unit.kind = 'tower'
  sim.separate(h)
  assert.ok(h.x < 60)
})
