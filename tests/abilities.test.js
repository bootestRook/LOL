import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { heroes, items, recommend, canLearn, cooldown, cooldownRange, manaCost, skillOrder, skillKeys } from '../shared/data.js'
import { basicValues } from '../shared/basic-values.js'
import { effectValue, kite } from '../shared/skill-values.js'
import { blocked, clearLine, map } from '../shared/map.js'
import { cast, passive } from '../server/abilities.js'
import { launch } from '../server/items/marks.js'
import { Simulation } from '../server/simulation.js'

function duel(type, level = 6) {
  const seat = type % 5
  const sim = new Simulation(Array.from({ length: 10 }, (_, id) => ({
    name: String(id), bot: false, hero: id === seat ? type : id % 5,
  })))
  const hero = Object.assign(sim.heroes[seat], { x: 60, y: 60, angle: 0 })
  while (hero.level < level) sim.gainXp(hero, hero.nextXp)
  for (const learn of skillOrder.slice(0, 4)) sim.input(hero.id, { learn })
  const foe = Object.assign(sim.heroes[5], { x: 62, y: 60 })
  const ally = sim.heroes[(seat + 1) % 5]
  const advance = (frames) => {
    const events = []
    for (let i = 0; i < frames; i++) {
      sim.tick(0.05)
      events.push(...sim.events)
    }
    return events
  }
  return { sim, hero, foe, ally, advance }
}

const amounts = (events, kind, source, target) => events
  .filter(e => e.kind === kind && e.src === source.id && e.target === target.id)
  .map(e => e.value)

const mitigated = (amount, resistance) => Math.round(amount * 100 / (100 + resistance))

function spellDuel(type, index, level) {
  const match = duel(type, level)
  if (type === 8) {
    const { sim, hero, foe } = match
    // Put the target on the outer edge so only the body connects. A double
    // hit would also trigger the passive and reset both basic cooldowns.
    if (index === 0) foe.y -= 1
    if (index === 3) foe.y -= 2.4
    if (index === 1) {
      assert.equal(cast(sim, hero, 1), false)
      foe.x = 66
      assert.ok(cast(sim, hero, 3))
      foe.x = 62
      sim.events.length = 0
    }
  }
  return match
}

function castCooldown(hero, index) {
  if (hero.type === 8 && index === 1) return hero.swapRecharge
  if (hero.type === 8 && index === 2) return hero._kiteUltCd
  return heroes[hero.type].skills[index].charges ? hero.recharge : hero.cd[index]
}

// Aim two metres ahead, leaving room for 天风引 to pull the opponent between the two bodies.
function castFirst(sim, hero, index) {
  if (hero.type === 7 && index === 2 && !hero.cd[index]) {
    for (let i = 0; i < 6; i++) passive(sim, hero, sim.heroes[5])
  }
  if (hero.type === 8 && index === 2) return cast(sim, hero, index, 3.5, 0)
  return cast(sim, hero, index, heroes[hero.type].skills[index].target === 'ally' ? 0 : 2, 0)
}

// 夜衡's two free Q follow-ups precede the main cooldown.
function finishStarDash(sim, hero) {
  for (const returning of [false, true]) {
    assert.equal(hero.returning, returning)
    assert.equal(hero.recast[0], 5)
    assert.equal(manaCost(hero, 0), 0)
    assert.ok(cast(sim, hero, 0, 2, 0))
  }
  assert.deepEqual([hero.x, hero.y, hero.recast[0]], [60, 60, 0])
}

test('opening attacks and QWER costs preserve attack cadence, health and resource pools', () => {
  const opening = [
    // HP, mana, attack, attack interval, QWER mana, QWER base cooldowns
    [635, 325, 65, 1 / 0.65, [40, 50, 45, 100], [10, 12, 13, 110]],
    [600, 320, 60, 1 / 0.66, [55, 60, 50, 100], [10, 15, 20, 110]],
    [585, 460, 54, 1 / 0.658, [65, 60, 60, 100], [9, 14, 13, 120]],
    [665, 350, 62, 1 / 0.69, [55, 45, 60, 100], [15, 9, 16, 130]],
    [565, 360, 50, 1 / 0.63, [55, 60, 70, 100], [12, 16, 12, 140]],
    [625, 285, 64, 1 / 0.66, [45, 60, 0, 100], [4.5, 22, 17, 155]],
    [642, 200, 66, 1 / 0.651, [50, 50, 50, 0], [10, 8, 8, 110]],
    [635, 360, 65, 1 / 0.66, [45, 60, 35, 80], [12, 20, 9, 95]],
    [600, 355, 64, 1 / 0.66, [30, 40, 0, 80], [9, 11, 10, 105]],
    [590, 340, 60, 1 / 0.65, [55, 45, 45, 80], [20, 12.5, 12, 75]],
  ]
  const sim = new Simulation(heroes.map((_, hero) => ({ hero, bot: false })))
  for (const h of sim.heroes) {
    const qwer = skillOrder.slice(0, 4).map((i) => heroes[h.type].skills[i])
    assert.deepEqual([
      h.maxHp, h.maxMana, h.atk, h.interval, qwer.map((s) => s.mana), qwer.map((s) => s.cd),
    ], opening[h.type])
    for (const i of skillOrder) assert.equal(cooldown(h, i), heroes[h.type].skills[i].cd)
  }
})

test('skill ranks determine cooldowns, recharge and mana before cooldown reduction', () => {
  // QWER order. Zero means the base cooldown or recharge is constant.
  const perRank = [
    [1, 1, 1, 20], [1, 1, 2, 15], [0.75, 1, 0.75, 20], [1, 0.75, 1, 15],
    [0.5, 1, 0.5, 20], [0, 2, 1, 20], [1, 0, 0, 25], [1, 1, 1, 20],
    [0.75, 1, 0, 20], [1.5, 1, 1, 15],
  ]
  for (const [type, def] of heroes.entries()) {
    for (const [i, skill] of def.skills.slice(0, 4).entries()) {
      const maxRank = i === 2 ? 3 : 5
      const step = perRank[type][skillOrder.indexOf(i)]
      assert.equal(skill.cdPerRank, step, skill.name)
      let previous = Infinity
      for (let rank = 1; rank <= maxRank; rank++) {
        const { sim, hero } = spellDuel(type, i, 18)
        hero.abilityHaste = 25
        hero.points = rank - 1
        for (let n = 1; n < rank; n++) sim.input(hero.id, { learn: i })
        assert.equal(hero.ranks[i], rank)
        const expected = (skill.cd - (rank - 1) * step) / 1.25
        assert.ok(expected > 0, skill.name)
        if (rank > 1) assert.ok(step ? expected < previous : expected === previous, skill.name)
        assert.equal(cooldown(hero, i), expected, skill.name)
        const cost = skill.mana + (skill.manaPerRank || 0) * (rank - 1)
        assert.equal(manaCost(hero, i), cost, skill.name)
        const before = hero.mana
        assert.ok(castFirst(sim, hero, i), skill.name)
        assert.equal(hero.mana, before - cost, skill.name)
        if (type === 7 && i === 0) finishStarDash(sim, hero)
        if (type === 6 && i === 3) {
          assert.equal(hero.cd[i], 0)
          assert.equal(hero.recast[i], 3)
          assert.equal(hero._tideCd[i], expected)
        } else assert.equal(castCooldown(hero, i), expected, skill.name)
        if (skill.charges) {
          assert.equal(hero.cd[i], 0.5)
          assert.equal(hero.charges, [3, 3, 4, 4, 5][rank - 1] - 1)
        }
        previous = expected
      }
      assert.equal(cooldownRange(skill, i), step ? `${skill.cd} → ${previous * 1.25}` : skill.cd)
    }
  }
})

test('level-six first-rank spells apply defenses to each hit, independent of passive regeneration', () => {
  const pulses = { '0W': 2, '1R': 4, '4R': 4, '5R': 12, '7R': 5, '8R': 6 }
  for (const type of heroes.keys()) {
    for (const [slot, i] of skillOrder.slice(0, 4).entries()) {
      const { sim, hero, foe, advance } = spellDuel(type, i)
      const key = type + skillKeys[i]
      const { atk, maxHp } = hero
      const raw = [
        [65, 45, 60, 145],
        [25 + 1.1 * atk, 75, 55, 35 + 0.4 * atk],
        [75, 45, 70, 180],
        [75, 60, 0, 140 + 0.03 * maxHp],
        [65, 0, 50, 25],
        [10 + atk, 0, 0, 35],
        [60, 0, 35 + 0.9 * atk, 155],
        [50, 35, 0, 40 + 0.35 * 17],
        [effectValue(hero, kite.Q.damage), effectValue(hero, kite.W.damage), 0, 0],
        [60, 60 * 1.75, 55 * 2, 0],
      ][type][slot]
      const shields = { '0E': 60, '2W': 60, '3E': 20 + 0.05 * maxHp, '4W': 60, '6W': 65 }
      const heals = {
        '3W': 12 + 0.0125 * maxHp, '4E': 50, '4R': 40, '5W': 50 + 0.13 * (maxHp - 100),
        '8W': effectValue(hero, kite.W.heal), '8R': effectValue(hero, kite.R.heal),
      }
      const resistance = [2, 3, 4].includes(type) || key === '5R' || key === '6E' ? foe.mr : foe.armor
      const count = pulses[key] ?? 1
      hero.hp = 100
      assert.ok(castFirst(sim, hero, i), key)
      assert.equal(hero.shield, Math.round(shields[key] ?? 0), key)
      const events = [...sim.events, ...advance(key === '5R' ? 165 : i === 2 ? 61 : 16)]
      assert.deepEqual(amounts(events, 'damage', hero, foe), raw ? Array(count).fill(mitigated(raw, resistance)) : [], key)
      assert.deepEqual(amounts(events, 'heal', hero, hero), heals[key] ? Array(count).fill(Math.round(heals[key])) : [], key)
    }
  }
})

test('total attack, bonus attack, bonus health and spell power affect the intended effects', () => {
  const [fighter, archer, mage, tank, support] = basicValues
  const base = { atk: 120, baseAtk: 120, ap: 0, maxHp: 2400, baseHp: 2400 }
  const geared = { ...base, atk: 220, ap: 200, maxHp: 3400 }
  assert.equal(effectValue(base, fighter.Q.damage, 5), 205)
  assert.equal(effectValue(geared, fighter.Q.damage, 5), 300)
  assert.equal(effectValue(geared, fighter.E.shield, 5), 235)
  assert.equal(effectValue(geared, archer.Q.damage, 5), 387)
  assert.equal(effectValue(geared, archer.R.damage, 3), 173)
  assert.equal(effectValue(geared, mage.Q.damage, 5), 415)
  assert.equal(effectValue(geared, mage.W.shield, 5), 280)
  assert.equal(effectValue(geared, mage.R.damage, 3), 570)
  assert.equal(effectValue(base, tank.W.damage, 5), 180)
  assert.equal(effectValue(geared, tank.W.damage, 5), 250)
  assert.equal(effectValue(geared, tank.E.shield, 5), 270)
  assert.equal(effectValue(geared, tank.R.damage, 3), 542)
  assert.equal(effectValue(geared, support.p.heal), 45)
  assert.equal(effectValue(geared, support.W.shield, 5), 230)
  assert.equal(effectValue(geared, support.E.heal, 5), 220)
  assert.equal(effectValue(geared, support.R.heal, 3), 130)
  assert.equal(effectValue(geared, support.R.damage, 3), 75)
})

test('the sword finisher reads missing health on impact and caps only its monster bonus', () => {
  const { sim, hero, foe, advance } = duel(0)
  const titan = sim.add({
    kind: 'monster', type: 'titan', team: 2, x: 64, y: 60, home: { x: 64, y: 60 },
    hp: 8000, armor: 0, mr: 0, r: 0.7, stun: 1,
  })
  titan.hp = 4000
  assert.ok(cast(sim, hero, 2, 4, 0))
  advance(5)
  foe.hp -= 200
  const events = advance(1)
  assert.deepEqual(amounts(events, 'damage', hero, foe), [mitigated(145 + 40, foe.armor)])
  assert.deepEqual(amounts(events, 'damage', hero, titan), [145 + 300])
})

function equipWard(sim, hero, id) {
  hero.items = [id]
  hero.stacks = [1]
  sim.refresh(hero)
}

test('a spell ward stops the blocked hit and its control but not subsequent hits', () => {
  for (const [type, slot, frames] of [[1, 0, 3], [2, 1, 4], [3, 3, 0], [4, 0, 4]]) {
    const { sim, hero, foe, advance } = duel(type)
    equipWard(sim, foe, 3102)
    hero.hp -= 100
    const before = hero.hp
    assert.ok(castFirst(sim, hero, slot))
    advance(frames)
    assert.ok(foe.gearCd[3102] > 0)
    assert.deepEqual([foe.hp, foe.stun, foe._slow], [foe.maxHp, 0, 0])
    if (type === 3) assert.equal(hero.hp, before)
  }
  const { sim, hero, foe, advance } = duel(1)
  equipWard(sim, foe, 4632)
  castFirst(sim, hero, 2)
  advance(7)
  assert.deepEqual([foe.hp, foe._slow], [foe.maxHp, 0])
  advance(10)
  assert.ok(foe.hp < foe.maxHp && foe._slow > 0)
})

test('one ward does not stop control from another spell arriving on the same frame', () => {
  const { sim, hero, foe } = duel(3)
  equipWard(sim, foe, 3814)
  hero.hp = 100
  assert.ok(castFirst(sim, hero, 0))
  assert.deepEqual([foe.hp, foe.stun], [foe.maxHp, 0])
  assert.ok(castFirst(sim, hero, 3))
  assert.ok(foe.hp < foe.maxHp && foe._slow > 0 && hero.hp > 100)
})

test('moon wards stop the opening slow and delayed stun per target, ordinary shields absorb only damage', () => {
  const { sim, hero, foe, advance } = duel(2)
  const ordinary = Object.assign(sim.heroes[6], { x: 64, y: 60 })
  const late = sim.heroes[7]
  equipWard(sim, foe, 3102)
  equipWard(sim, late, 3814)
  sim.shield(ordinary, 500, 3)
  assert.ok(castFirst(sim, hero, 2))
  advance(2)
  assert.ok(foe.gearCd[3102] > 0 && !foe._slow)
  assert.ok(ordinary._slow > 0)
  Object.assign(late, { x: 62, y: 63 })
  advance(19)
  assert.ok(late.gearCd[3814] > 0)
  for (const target of [foe, late]) {
    assert.deepEqual([target.hp, target.stun, target._slow], [target.maxHp, 0, 0])
  }
  assert.ok(ordinary.shield < 500 && ordinary.stun > 0 && ordinary.hp === ordinary.maxHp)
})

test('a ward stops the kick before it can root, interrupt movement or lift a target', () => {
  const { sim, hero, foe, advance } = duel(6)
  equipWard(sim, foe, 4632)
  foe._dash = { safe: { x: 63, y: 61 } }
  assert.ok(castFirst(sim, hero, 2))
  assert.ok(foe._dash && !foe.root && foe.gearCd[4632] > 0)
  foe._dash = null
  advance(6)
  assert.ok(hero.cd[2] > 0)
  assert.deepEqual([foe.hp, foe.x, foe.y, foe.airborne], [foe.maxHp, 62, 60, 0])
})

test('each build can be completed in six unique purchases', () => {
  for (const type of heroes.keys()) {
    const { sim, hero } = duel(type)
    Object.assign(hero, map.spawns[hero.team])
    const ids = recommend(type)
    assert.equal(ids.length, 6)
    assert.equal(new Set(ids).size, 6)
    assert.ok(ids.every((i) => items[i].cost > 0))
    const baseMana = hero.maxMana
    hero.gold = ids.reduce((gold, i) => gold + items[i].cost, 0)
    for (const i of ids) sim.buy(hero, i)
    assert.equal(hero.gold, 0)
    assert.deepEqual(hero.items, ids)
    assert.ok(hero.speed > heroes[type].speed)
    const haste = ids.reduce((sum, i) => sum + (items[i].stats.abilityHaste || 0), 0)
    assert.ok(hero.abilityHaste >= haste)
    const manaBonus = ids.reduce((sum, i) => sum + (items[i].stats.mana || 0), 0)
    assert.equal(hero.maxMana, type === 6 ? 200 : baseMana + manaBonus)
  }
})

test('all hero abilities and D/F spend resources once per cast and have an effect', () => {
  assert.equal(skillOrder.map((i) => skillKeys[i]).join(''), 'QWERDF')
  for (const [type, def] of heroes.entries()) {
    assert.equal(def.skills.length, 6)
    for (const [i, skill] of def.skills.entries()) {
      const { sim, hero, foe, advance } = spellDuel(type, i)
      hero.abilityHaste = 25
      if ((type === 5 && i === 3) || (type === 9 && i === 2)) sim.stun(hero, 2)
      const before = hero.mana
      const swaps = hero.swaps
      const preview = cooldown(hero, i)
      assert.equal(castFirst(sim, hero, i), true, skill.name)
      assert.equal(preview, skill.cd / (i < 4 ? 1.25 : 1))
      assert.equal(hero.mana, before - skill.mana)
      const events = sim.events.filter((e) => e.kind === 'cast')
      assert.equal(events.length, 1)
      const { x, y, tx, ty, src, skill: index } = events[0]
      assert.deepEqual([x, y, src, index], [60, 60, hero.id, i])
      if (skill.swap) {
        assert.deepEqual([tx, ty], [hero.kite.x, hero.kite.y])
        assert.equal(hero.swaps, swaps - 1)
        assert.equal(hero.recast[1], 0)
      } else assert.ok(Math.hypot(tx - x, ty - y) <= skill.range + 1e-8, skill.name)
      // Finish spells with immediate follow-ups before checking their cooldown.
      const selfShield = type === 6 && i === 3
      const dash = type === 7 && i === 0
      const field = type === 8 && i === 2
      if (dash) finishStarDash(sim, hero)
      if (field) {
        assert.equal(foe.x, (x + tx) / 2)
        assert.equal(foe.root, 1)
        assert.equal(hero.recast[2], 10)
        assert.equal(manaCost(hero, i), 0)
        assert.ok(cast(sim, hero, i))
        assert.equal(hero.swaps, swaps - 1)
        assert.equal(hero.cd[1], hero.cd[2])
        assert.equal(cast(sim, hero, 1), false)
      }
      if (selfShield) {
        assert.equal(manaCost(hero, i), 25)
        assert.equal(cast(sim, hero, i), true)
        assert.equal(hero.buffs.omnivamp, 4)
      }
      assert.equal(castFirst(sim, hero, i), false, skill.name)
      assert.equal(preview, castCooldown(hero, i))
      assert.equal(hero.mana, before - skill.mana - (selfShield ? 25 : 0))
      const casts = sim.events.filter((e) => e.kind === 'cast')
      assert.equal(casts.length, dash ? 3 : selfShield || field ? 2 : 1)
      if (field) assert.ok(casts[1].second)
      if (i === 4) assert.equal(hero.x, 62)
      if (i === 5) assert.ok(hero.speed > def.speed)
      if (i >= 4) continue
      if (type === 9 && i === 2) {
        assert.deepEqual([hero.stun, hero.untargetable], [0, 0.35])
        assert.equal(hero.x, x)
      }
      advance(24)
      if ((type === 3 && i === 1) || (type === 4 && i === 3) || selfShield) assert.ok(hero.shield > 0)
      else if (skill.charges) {
        assert.equal(hero.charges, 2)
        assert.equal(sim.units.filter((u) => u.kind === 'keg' && u.owner === hero.id).length, 1)
      } else if (type === 5 && i === 3) assert.equal(hero.stun, 0)
      else if (type === 7 && i === 1) {
        assert.ok(hero.empower > 0)
        assert.equal(hero.range, 4.2)
      } else if (skill.swap || field) {
        assert.deepEqual([hero.x, hero.y], field ? [x, y] : [tx, ty])
        assert.equal(foe.hp, foe.maxHp)
        assert.equal(foe.root, 0)
      } else if (type === 9 && i === 2) {
        assert.equal(hero.untargetable, 0)
        assert.ok(hero.x > x)
        assert.equal(foe.hp, foe.maxHp)
      } else assert.ok(foe.hp < foe.maxHp, skill.name)
    }
  }
})

test('绫鸢 receives takedown refunds during the field, in flight and from the last shards', () => {
  const { sim, hero, foe, advance } = duel(8)
  hero.items = [6696]
  hero.stacks = [1]
  sim.refresh(hero)
  const total = cooldown(hero, 2)
  const refund = total * (0.1 + 0.0025 * hero.gearStats.lethality)
  const other = Object.assign(sim.heroes[6], { x: 62, y: 62 })
  const last = Object.assign(sim.heroes[7], { x: 62, y: 58, hp: 1 })
  assert.ok(cast(sim, hero, 2, 4, 0))
  sim.damage(hero, foe, foe.hp, true)
  assert.equal(hero._kiteUltCd, total - refund)
  assert.ok(cast(sim, hero, 1))
  const lock = hero.cd[1]
  sim.damage(hero, other, other.hp, true)
  assert.deepEqual([hero.cd[1], hero.cd[2]], [lock, lock])
  advance(5)
  hero.x = 56
  advance(1)
  assert.equal(last.hp, 0)
  assert.equal(hero.kiteField, null)
  assert.ok(Math.abs(hero.cd[2] - (total - 3 * refund - 0.3)) < 1e-7)
})

test('basic haste items advance swap recharge without accelerating flight or the field cooldown', () => {
  const { sim, hero, foe, advance } = duel(8)
  hero.items = [2522, 6675]
  hero.stacks = [1, 1]
  sim.refresh(hero)
  sim.input(hero.id, { useItem: { slot: 0, x: hero.x, y: hero.y } })
  advance(1)
  assert.ok(hero.buffs.actualizer)
  assert.ok(cast(sim, hero, 2, 4, 0))
  assert.ok(cast(sim, hero, 1))
  const lock = hero.cd[1]
  const recharge = cooldown(hero, 1)
  advance(1)
  assert.ok(Math.abs(hero.swapRecharge - (recharge - 0.065)) < 1e-7)
  assert.deepEqual([hero.cd[1], hero.cd[2]], [lock - 0.05, lock - 0.05])
  advance(4)
  assert.ok(cast(sim, hero, 2))
  advance(5)
  assert.equal(hero.swaps, 0)
  const before = hero.swapRecharge
  // Observe the item on release, before the hit itself grants a new swap.
  launch(sim, hero, foe, {})
  assert.equal(hero.swapRecharge, before * 0.85)
  assert.deepEqual([hero.cd[1], hero.cd[2]], [hero.swapRecharge, hero.swapRecharge])
  assert.ok(Math.abs(hero._kiteUltCd - (cooldown(hero, 2) - 0.5)) < 1e-7)
})

test('invalid input, dead, stunned, and under-level casts have no side effects', () => {
  const { sim, hero } = duel(2)
  for (const i of ['0', 6, -1, 0.5]) assert.equal(cast(sim, hero, i), false)
  for (const x of [NaN, Infinity, '1']) assert.equal(cast(sim, hero, 1, x, 0), false)
  hero.level = 5
  assert.equal(cast(sim, hero, 2), false)
  hero.stun = 0.3
  assert.equal(cast(sim, hero, 0), false)
  hero.stun = hero.hp = 0
  assert.equal(cast(sim, hero, 0), false)
  assert.deepEqual(hero.cd, [0, 0, 0, 0, 0, 0])
  assert.equal(sim.events.length, 0)
})

test('basic ability ranks are gated every other level, ultimate ranks at 6/11/16', () => {
  const { hero } = duel(0)
  for (const [index, levels] of [[0, [1, 3, 5, 7, 9]], [2, [6, 11, 16]]]) {
    for (const [rank, level] of levels.entries()) {
      hero.ranks[index] = rank
      hero.level = level - 1
      assert.equal(canLearn(hero, index), false)
      hero.level = level
      assert.equal(canLearn(hero, index), true)
    }
    hero.ranks[index] = levels.length
    hero.level = 18
    assert.equal(canLearn(hero, index), false)
  }
  for (const i of [-1, '0', 0.5, 4, 5]) assert.equal(canLearn(hero, i), false)
  hero.points = 0
  assert.equal(canLearn(hero, 3), false)
})

test('unlearned and unaffordable skills consume neither mana nor cooldown', () => {
  const { sim, hero } = duel(0)
  const cost = heroes[hero.type].skills[3].mana
  hero.mana = cost
  hero.ranks[3] = 0
  assert.equal(cast(sim, hero, 3), false)
  assert.equal(hero.mana, cost)
  hero.ranks[3] = 1
  hero.mana = cost - 1
  assert.equal(cast(sim, hero, 3), false)
  assert.equal(hero.cd[3], 0)
  assert.equal(hero.mana, cost - 1)
  assert.equal(sim.events.length, 0)
  hero.mana = cost
  assert.equal(cast(sim, hero, 3), true)
  assert.equal(hero.mana, 0)
})

test('additional ranks increase damage, shielding and healing', () => {
  function values(rank) {
    const { sim, hero, foe } = duel(4, 10)
    hero.ranks[1] = hero.ranks[3] = rank
    hero.hp = 100
    cast(sim, hero, 1, 1, 0)
    cast(sim, hero, 3, 1, 0)
    return [foe.maxHp - foe.hp, hero.shield, hero.hp - 100]
  }
  const base = values(1)
  assert.ok(values(5).every((value, i) => value > base[i]))
})

test('smart aim ignores enemies in brush, but manual ground targeting can hit them', () => {
  const { sim, hero, foe, advance } = duel(2)
  const { x, y } = map.brush[12]
  Object.assign(hero, { x: x + 5, y: y + 5 })
  Object.assign(foe, { x, y })
  assert.equal(sim.visible(hero.team, foe), false)
  cast(sim, hero, 0)
  assert.ok(sim.events[0].tx > hero.x)
  advance(8)
  assert.equal(foe.hp, foe.maxHp)
  hero.cd[0] = 0
  cast(sim, hero, 0, -5, -5)
  advance(8)
  assert.ok(foe.hp < foe.maxHp)
})

test('piercing attacks hit a line, moon lock only stuns first contact', () => {
  for (const type of [1, 2, 4]) {
    const { sim, hero, foe, advance } = duel(type)
    const rear = Object.assign(sim.heroes[6], { x: 66, y: 60 })
    const side = Object.assign(sim.heroes[7], { x: 64, y: 63 })
    cast(sim, hero, type === 2 ? 1 : 0, 1, 0)
    advance(5)
    assert.ok(foe.hp < foe.maxHp)
    assert.equal(rear.hp === rear.maxHp, type === 2)
    assert.equal(side.hp, side.maxHp)
    if (type === 2) assert.ok(foe.stun > 0)
  }
})

test('projectiles keep their aim angle when clipped to a map edge', () => {
  const { sim, hero } = duel(1)
  Object.assign(hero, { x: 5, y: 50 })
  assert.ok(cast(sim, hero, 0, -1, 1))
  assert.deepEqual([sim.events[0].tx, sim.events[0].ty], [0, 55])
})

test('W second hit is avoidable and delayed explosion is anchored at cast', () => {
  const blade = duel(0)
  cast(blade.sim, blade.hero, 3, 1, 0)
  assert.equal(amounts(blade.advance(3), 'damage', blade.hero, blade.foe).length, 1)
  blade.foe.y += 4
  assert.deepEqual(amounts(blade.advance(11), 'damage', blade.hero, blade.foe), [])

  const ember = duel(1)
  cast(ember.sim, ember.hero, 3, 2, 0)
  ember.hero.y += 5
  ember.advance(13)
  assert.equal(ember.foe.hp, ember.foe.maxHp)
  ember.advance(1)
  assert.ok(ember.foe.hp < ember.foe.maxHp && ember.foe._slow > 0)
})

test('dash stops at the cliff, guardian can leap over it, never land inside', () => {
  const { sim, hero } = duel(3)
  const reset = () => Object.assign(hero, { x: 44.5, y: 91.5, cd: [0, 0, 0, 0, 0, 0] })
  assert.ok(blocked(47.5, 91.5))
  cast(sim, reset(), 0, 6, 0)
  assert.ok(hero.x < 47.5 && !blocked(hero.x, hero.y))
  cast(sim, reset(), 2, 6, 0)
  assert.equal(hero.x, 50.5)
  cast(sim, reset(), 2, 3, 0)
  assert.ok(hero.x < 47.5 && !blocked(hero.x, hero.y))
})

test('blink crosses a thin cliff to a valid location at most four metres away', () => {
  const { sim, hero } = duel(3)
  Object.assign(hero, { x: 45.5, y: 92.75, mana: 0, level: 1, ranks: [0, 0, 0, 0] })
  assert.ok(!clearLine(hero, { x: 49.5, y: 92.75 }))
  assert.ok(cast(sim, hero, 4, 10, 0))
  assert.deepEqual([hero.x, hero.y, hero.cd[4]], [49.5, 92.75, 115])
  assert.ok(!blocked(hero.x, hero.y))
})

test('F heals caster and only the weakest nearby ally, then haste expires', () => {
  const { sim, hero, ally, advance } = duel(4)
  hero.hp = 50
  hero.mana = 0
  Object.assign(ally, { x: 63, y: 60, hp: 100 })
  const other = Object.assign(sim.heroes[2], { x: 60, y: 66, hp: 500 })
  const far = Object.assign(sim.heroes[3], { x: 60, y: 71, hp: 1 })
  const speed = ally.speed
  assert.ok(cast(sim, hero, 5))
  assert.equal(hero.cd[5], 100)
  assert.equal(sim.events[0].target, ally.id)
  assert.ok(hero.hp > 50 && ally.hp > 100)
  assert.equal(other.hp, 500)
  assert.equal(far.hp, 1)
  assert.ok(ally.speed > speed)
  advance(31)
  assert.equal(ally.speed, speed)
})

test('archer quick dodge retreats from danger, arrow rain checks each pulse', () => {
  const { sim, hero, foe, advance } = duel(1)
  cast(sim, hero, 1)
  assert.ok(hero.x < 60 && foe._slow > 0)
  cast(sim, hero, 2, foe.x - hero.x, 0)
  assert.equal(amounts(advance(8), 'damage', hero, foe).length, 1)
  foe.y += 6
  assert.deepEqual(amounts(advance(31), 'damage', hero, foe), [])
})

test('support prioritizes wounded allies and leaves her healing field in place', () => {
  const { sim, hero, ally, advance } = duel(4)
  Object.assign(ally, { x: 60, y: 55, hp: 100 })
  cast(sim, hero, 1)
  assert.equal(sim.events[0].ty, ally.y)
  assert.ok(ally.hp > 100)
  cast(sim, hero, 2)
  const hp = ally.hp
  hero.y += 9
  advance(21)
  assert.ok(ally.hp > hp)
})

test('delayed moon burst cannot cross caster lives', () => {
  const { sim, hero, foe, advance } = duel(2)
  cast(sim, hero, 2, 2, 0)
  advance(3)
  assert.ok(foe._slow > 0)
  sim.damage(foe, hero, hero.hp, true)
  assert.equal(hero.hp, 0)
  advance(21)
  assert.equal(foe.hp, foe.maxHp)
})

test('ability and passive splash never harm teammates or buildings', () => {
  const { sim, hero, foe, ally, advance } = duel(1)
  Object.assign(ally, { x: foe.x, y: foe.y + 1 })
  const tower = sim.structures.find((u) => u.team === foe.team)
  Object.assign(tower, { x: foe.x, y: foe.y - 1, locked: false, attackCd: 1 })
  for (let n = 0; n < 3; n++) passive(sim, hero, foe)
  assert.equal(tower.hp, tower.maxHp)
  cast(sim, hero, 2, 2, 0)
  advance(7)
  assert.equal(tower.hp, tower.maxHp)
  assert.equal(ally.hp, ally.maxHp)
})

test('hero-specific passives trigger only on the correct attacks', () => {
  for (const type of heroes.keys()) {
    const { sim, hero, foe, ally, advance } = duel(type, type === 5 ? 1 : 6)
    Object.assign(ally, { x: 60, y: 56, hp: 50 })
    hero.hp -= 200
    if (type === 0) {
      const before = hero.hp
      passive(sim, hero, foe)
      assert.equal(hero.hp, before)
      cast(sim, hero, 1)
      const hp = foe.hp
      passive(sim, hero, foe)
      assert.equal(hero.hp - before, Math.round(10 + 0.2 * hero.atk))
      assert.equal(hp - foe.hp, mitigated(0.35 * hero.atk, foe.armor))
      const healed = hero.hp
      passive(sim, hero, foe)
      assert.equal(hero.hp, healed)
    } else if (type === 2) {
      passive(sim, hero, foe)
      assert.ok(foe._slow > 0)
    } else if (type === 5) {
      foe.x = hero.x + 1.5
      sim.input(hero.id, { attack: true, target: foe.id })
      const hit = advance(1 + Math.round(heroes[type].windup * 20))
      assert.equal(hero.burnCd, 15)
      assert.deepEqual(amounts(hit, 'damage', hero, foe), [mitigated(hero.atk, foe.armor)])
      sim.input(hero.id, { stop: true })
      const burn = amounts(advance(50), 'damage', hero, foe)
      assert.equal(burn.length, 10)
      assert.equal(burn.reduce((sum, n) => sum + n, 0), 45)
    } else if (type === 6) {
      hero.mana = 100
      passive(sim, hero, foe)
      assert.equal(hero.mana, 100)
      assert.ok(cast(sim, hero, 3))
      for (const expected of [70, 80, 80]) {
        passive(sim, hero, foe)
        assert.equal(hero.mana, expected)
      }
    } else if (type === 7) {
      const atk = hero.atk
      passive(sim, hero, sim.cores[1])
      assert.equal(hero.stars, 0)
      for (let n = 1; n <= 6; n++) {
        passive(sim, hero, foe)
        assert.equal(hero.stars, n)
        assert.equal(hero.atk, atk + (n === 6 ? 11 + hero.level : 0))
      }
    } else if (type === 8) {
      passive(sim, hero, foe)
      assert.equal(foe.hp, foe.maxHp)
      hero.cd[0] = 3
      assert.ok(cast(sim, hero, 3))
      assert.deepEqual([hero.cd[0], hero.cd[3]], [0, 0])
      assert.ok(hero.weaveCd > 0 && hero.kite)
      assert.equal(sim.events.filter(e => e.kind === 'weave').length, 1)
      assert.ok(cast(sim, hero, 0, 2, 0))
      assert.ok(hero.cd[0] > 0 && hero.kiteEmpower > 0)
      sim.input(hero.id, { attack: true, target: foe.id })
      const events = advance(6)
      assert.ok(events.some(e => e.kind === 'kite' && e.src === hero.id && e.skill === -1))
      assert.equal(hero.kiteEmpower, 0)
      assert.ok(hero.cd[0] > 0 && !events.some(e => e.kind === 'weave'))
    } else if (type === 9) {
      const before = hero.hp
      passive(sim, hero, sim.cores[1], 60)
      assert.deepEqual([hero.shards, hero.hp], [0, before])
      passive(sim, hero, foe, 60)
      assert.deepEqual([hero.shards, hero.hp], [3, before + 19])
    } else {
      for (let n = 0; n < 2; n++) passive(sim, hero, foe)
      assert.deepEqual([foe.hp, hero.shield, ally.hp], [foe.maxHp, 0, 50])
      passive(sim, hero, foe)
      if (type === 1) assert.equal(foe.maxHp - foe.hp, mitigated(0.4 * hero.atk, foe.armor))
      if (type === 3) assert.equal(hero.shield, Math.round(0.03 * hero.maxHp))
      if (type === 4) assert.equal(ally.hp - 50, 15)
    }
  }
})
