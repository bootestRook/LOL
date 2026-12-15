import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { canTargetSpell } from '../shared/aim.js'
import { summoners } from '../shared/data.js'
import { map } from '../shared/map.js'
import { Simulation } from '../server/simulation.js'
import { applySummoner } from '../server/summoners.js'
import { hit, incoming, kill, outgoing, sharedLastHit, smiteDamage, stats, tick } from '../server/items/quests.js'

const attack = { kind: 'attack', type: 'physical' }
const spell = { kind: 'spell', type: 'magic' }
const smite = summoners.find(s => s.spell === 'smite')

function scenario(lane, item) {
  const unit = (id, team) => ({
    id, team, x: 75, y: 75, r: 0.6, kind: 'hero', type: 0, level: 5, lane,
    baseHp: 1000, hp: 800, maxHp: 1000, maxMana: 300, mana: 200,
    atk: 60, baseAtk: 60, ap: 0, gear: {}, gearStats: { armor: 0, mr: 0 },
    items: [item], stacks: [1], _undo: [{}], now: 0, gold: 0, cs: 0, fightLast: -100, _combat: -10,
  })
  const h = unit(0, 0), ally = unit(1, 0), foe = unit(5, 1)
  const camp = { kind: 'monster', type: 'blue', team: 2, hp: 1200, x: 77, y: 75, r: 0.7 }
  const pending = []
  const sim = {
    time: 0, heroes: [h, ally, foe], units: [h, ally, foe, camp],
    after(delay, run) { pending.push({ at: this.time + delay, run }) },
    damage(src, t, amount) { t.hp -= amount },
    itemDamage(src, t, amount) { t.hp -= amount },
    heal(src, t, amount) { t.hp = Math.min(t.maxHp, t.hp + amount) },
    shieldAmount(src, t, amount) { return amount },
    slow(t, fraction, duration) { t.slow = [fraction, duration] },
    gainXp(t, amount) { t.xp = amount },
  }
  function step(time, dt = 0.05) {
    sim.time = h.now = time
    tick(sim, h, dt)
    for (const p of pending.filter(p => p.at <= time)) {
      pending.splice(pending.indexOf(p), 1)
      p.run()
    }
  }
  step(0)
  return { sim, h, ally, foe, camp, step }
}

test('jungle companion assists one camp and cannot finish an epic monster', () => {
  const { sim, h, camp, step } = scenario(1, 1102)
  h.level = 1
  assert.equal(incoming(sim, camp, h, 100), 50)
  assert.equal(Math.round(outgoing(sim, h, camp, 100, attack)), 110)
  assert.equal(outgoing(sim, h, camp, 600, { type: 'true' }), 600)
  hit(sim, h, camp, 30, attack)
  step(0.1)
  assert.equal(camp.hp, 1180)
  assert.equal(h.hp, 806)
  camp.type = 'dragon'
  camp.hp = 5
  assert.equal(incoming(sim, camp, h, 100), 100)
  step(1.1)
  assert.equal(camp.hp, 1)
})

test('bonus treat advances Smite, then the fully evolved companion vacates its slot', () => {
  const { sim, h, camp, foe, step } = scenario(1, 1101)
  assert.equal(smiteDamage(h), 600)
  assert.equal(canTargetSpell(h, smite, foe), false)
  for (let i = 0; i < 13; i++) kill(sim, h, camp)
  step(150)
  kill(sim, h, camp)
  assert.equal(h.gold, 20)
  assert.equal(h.jungleTreats, 15)
  assert.equal(smiteDamage(h), 1000)
  assert.equal(canTargetSpell(h, smite, foe), true)
  applySummoner(sim, h, 'smite', foe)
  assert.equal(foe.hp, 760)
  assert.deepEqual(foe.slow, [0.2, 2])
  h.items.push(1036)
  h.stacks.push(1)
  for (let i = 0; i < 20; i++) kill(sim, h, camp)
  assert.equal(smiteDamage(h), 1400)
  assert.equal(h.jungleDone, true)
  assert.deepEqual(h.items, [1036])
  assert.deepEqual(h.stacks, [1])
  assert.equal(h._undo.length, 0)
  hit(sim, h, foe, 100, spell)
  assert.equal(foe.slow[0], 0.3)
  step(154)
  assert.equal(foe.hp, 710)
  kill(sim, h, camp)
  assert.equal(h.xp, 10)
  assert.equal(h.gold, 30)
})

test('companion shield and brush speed persist without an inventory slot', () => {
  for (const item of [1102, 1103]) {
    const { sim, h, camp, step } = scenario(1, item)
    h.jungleTreats = 34
    h.level = 18
    Object.assign(h, map.brush[1])
    kill(sim, h, camp)
    step(3)
    if (item === 1103) {
      assert.equal(h.gear.barriers[0].amount, 360)
    } else {
      const s = { movePct: 0 }
      stats(h, s)
      assert.equal(s.movePct, 0.45)
      Object.assign(h, { x: 75, y: 75 })
      step(3.1)
      step(4.6)
      s.movePct = 0
      stats(h, s)
      assert.equal(s.movePct, 0)
    }
  }
})

test('support charges share CS with only the nearest ally and gate both ward upgrades', () => {
  const { sim, h, ally, foe, step } = scenario(4, 3865)
  const t = { kind: 'minion', type: 'melee', hp: 550, maxHp: 1000, shield: 0, gold: 20 }
  assert.equal(sharedLastHit(sim, h, t), false)
  step(65)
  hit(sim, h, t, 80, attack)
  assert.equal(t.hp, 550)
  t.hp -= 80
  hit(sim, h, t, 80, attack)
  assert.equal(t.hp, 0)
  assert.equal(sharedLastHit(sim, h, t), true)
  assert.equal(ally.cs, 1)
  assert.equal(ally.gold, t.gold)
  assert.equal(h.gold, 18)
  assert.equal(sharedLastHit(sim, h, t), false)
  h.supportGold = 397
  h.fightLast = 73
  step(75, 10)
  assert.equal(h.supportGold, 400)
  assert.deepEqual(h.items, [3865])
  step(78)
  assert.deepEqual(h.items, [3866])
  assert.deepEqual(h.stacks, [3])
  step(85)
  h.supportGold = 779
  hit(sim, h, foe, 10, attack)
  assert.equal(h.supportGold, 800)
  step(86)
  assert.equal(h.supportDone, true)
  assert.deepEqual(h.items, [3867])
  assert.deepEqual(h.stacks, [4])
  assert.equal(h.gear.support.charges, 0)
  assert.equal(h._undo.length, 0)
})

test('mid-lane quest banks roaming time, pauses on recall and upgrades the equipped boots once', () => {
  const { sim, h, foe, step } = scenario(2, 3020)
  step(185, 120)
  assert.equal(h.midPoints, 180)
  Object.assign(h, { x: 40, y: 70 })
  step(245, 60)
  assert.equal(h.midPoints, 270)
  h.gear.recalledAt = 245
  step(246)
  assert.equal(h.midPoints, 270)
  h.midPoints = 1322
  hit(sim, h, foe, 100, spell)
  kill(sim, h, foe, true)
  assert.equal(h.bootsUnlocked, true)
  assert.deepEqual(h.items, [3175])
  assert.equal(h._undo.length, 0)
  const s = { atk: 100, ap: 100 }
  stats(h, s)
  assert.deepEqual(s, { atk: 108, ap: 108 })
})

test('match input and snapshots carry evolved quests, shared minion gold, and support upgrade charges', () => {
  const sim = new Simulation([
    { hero: 6, lane: 1, spells: [0, 6] }, { hero: 4, lane: 4 }, { hero: 2, lane: 2 },
  ])
  const [jungle, support, mid] = sim.heroes
  mid.gold = 2000
  for (const [id, buy] of [1103, 3865, 3020].entries()) sim.input(id, { buy })
  sim.tick()
  sim.time = 70
  mid.midPoints = 1349.99
  sim.tick()
  assert.deepEqual(mid.items, [3175])
  const camp = sim.units.find(t => t.kind === 'monster')
  jungle.jungleTreats = 34
  sim.damage(jungle, camp, camp.hp, true)
  const minion = sim.units.find(t => t.kind === 'minion' && t.team === 1)
  Object.assign(support, { x: 135, y: 77, level: 5 })
  Object.assign(jungle, { x: 135, y: 76 })
  const gold = jungle.gold
  sim.damage(support, minion, minion.hp, true)
  assert.equal(jungle.gold, gold + minion.gold)
  assert.equal(support.supportGold, 18)
  support.supportGold = 400
  sim.tick()
  assert.deepEqual(support.stacks, [3])
  support.supportGold = 800
  sim.tick()
  assert.deepEqual(support.stacks, [4])
  Object.assign(support, map.spawns[0])
  sim.input(1, { buy: 3870 })
  sim.tick()
  const snapshot = sim.snapshot(0)
  const own = snapshot.units.find(u => u.id === 0)
  assert.equal(own.jungleTreats, 35)
  assert.deepEqual(own.items, [])
  assert.ok(own.shield >= 200)
  assert.deepEqual(support.items, [3870])
  assert.deepEqual(support.stacks, [4])
})
