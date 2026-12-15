import test from 'node:test'
import assert from 'node:assert/strict'
import { heroes, items, recommend, canLearn, cooldown, cooldownRange, manaCost, skillOrder, skillKeys } from '../shared/data.js'
import { blocked, clearLine, map } from '../shared/map.js'
import { cast, passive } from '../server/abilities.js'
import { Simulation } from '../server/simulation.js'

function duel(type) {
  const seat = type % 5
  const sim = new Simulation(Array.from({ length: 10 }, (_, id) => ({
    name: String(id), bot: false, hero: id === seat ? type : id % 5,
  })))
  const hero = Object.assign(sim.heroes[seat], {
    x: 60, y: 60, level: 6, angle: 0, points: 6,
  })
  for (const learn of skillOrder.slice(0, 4)) sim.input(hero.id, { learn })
  if (!heroes[type].energy) hero.mana = hero.maxMana = heroes[type].mana + 22 * (hero.level - 1)
  const foe = Object.assign(sim.heroes[5], { x: 62, y: 60 })
  const ally = sim.heroes[(seat + 1) % 5]
  const advance = (frames) => {
    for (let i = 0; i < frames; i++) sim.tick(0.05)
  }
  return { sim, hero, foe, ally, advance }
}

// Aim at the opponent two metres away, or self-cast an ally-only spell.
function castFirst(sim, hero, index) {
  if (hero.type === 7 && index === 2 && !hero.cd[index]) {
    for (let i = 0; i < 6; i++) passive(sim, hero, sim.heroes[5])
  }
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
    [1180, 330, 64, 0.89, [55, 60, 55, 100], [11, 12, 12, 100]],
    [930, 320, 59, 0.81, [70, 75, 60, 100], [14, 16, 18, 100]],
    [950, 430, 54, 1.08, [70, 60, 60, 100], [10, 14, 12, 100]],
    [1510, 350, 62, 1.05, [60, 60, 65, 100], [12, 13, 14, 120]],
    [1060, 420, 54, 1.02, [60, 65, 75, 100], [12, 14, 10, 120]],
    [1120, 280, 64, 0.95, [50, 60, 0, 100], [4.5, 22, 17, 160]],
    [1160, 200, 66, 1 / 0.651, [50, 50, 50, 0], [10, 8, 8, 110]],
    [1060, 340, 66, 0.86, [50, 65, 35, 90], [11, 17, 13, 36]],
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
  for (const [type, def] of heroes.entries()) {
    for (const [i, skill] of def.skills.slice(0, 4).entries()) {
      const maxRank = i === 2 ? 3 : 5
      let previous = Infinity
      for (let rank = 1; rank <= maxRank; rank++) {
        const { sim, hero } = duel(type)
        hero.level = 18
        hero.cdr = 0.25
        hero.points = rank - 1
        for (let n = 1; n < rank; n++) sim.input(hero.id, { learn: i })
        assert.equal(hero.ranks[i], rank)
        const expected = (skill.cd - (rank - 1) * skill.cdPerRank) * 0.75
        if (type === 5 && i === 0) assert.equal(expected, 4.5 * 0.75)
        else if (type === 6 && (i === 1 || i === 3)) assert.equal(expected, 8 * 0.75)
        else assert.ok(expected > 0 && expected < previous, skill.name)
        assert.equal(cooldown(hero, i), expected, skill.name)
        const cost = type === 5 && i === 0 ? 55 - 5 * rank : type === 5 && i === 3 ? 50 + 10 * rank : skill.mana
        assert.equal(manaCost(hero, i), cost, skill.name)
        assert.ok(castFirst(sim, hero, i), skill.name)
        if (type === 7 && i === 0) finishStarDash(sim, hero)
        if (type === 6 && i === 3) {
          assert.equal(hero.cd[i], 0)
          assert.equal(hero.recast[i], 3)
          assert.equal(hero._tideCd[i], expected)
        } else assert.equal(skill.charges ? hero.recharge : hero.cd[i], expected, skill.name)
        if (skill.charges) {
          assert.equal(hero.cd[i], 0.5)
          assert.equal(hero.charges, [3, 3, 4, 4, 5][rank - 1] - 1)
        }
        assert.equal(hero.mana, hero.maxMana - cost, skill.name)
        previous = expected
      }
      assert.equal(cooldownRange(skill, i), skill.cdPerRank ? `${skill.cd} → ${previous / 0.75}` : skill.cd)
    }
  }
})

test('first-rank spells at base stats include every hit, shield and heal', () => {
  // QWER totals against a stationary, full-health target with no armor.
  const damage = [
    [80, 2 * 45, 60, 150],
    [90, 75, 50, 4 * 65],
    [85, 40, 70, 220],
    [75, 55, 0, 170],
    [70, 0, 55, 4 * 35],
    [74, 0, 0, 12 * 40],
    [60, 0, Math.round(35 + 0.9 * 66), 150],
    [55, 45, 0, 5 * Math.round(40 + 0.38 * 17)],
  ]
  const shields = { '0E': 65, '2W': 65, '3E': 83, '4W': 60, '6W': 60 }
  const heals = { '3W': 21, '4E': 65, '4R': 4 * 50, '5W': 178 }
  for (const type of heroes.keys()) {
    for (const [slot, i] of skillOrder.slice(0, 4).entries()) {
      const { sim, hero, foe, advance } = duel(type)
      const key = type + skillKeys[i]
      if (i !== 2) hero.level = 1
      sim.damage(foe, hero, hero.hp - 100)
      assert.ok(castFirst(sim, hero, i), key)
      assert.equal(hero.shield, shields[key] ?? 0, key)
      advance(key === '5R' ? 165 : i === 2 ? 61 : 16)
      assert.equal(foe.maxHp - foe.hp, damage[type][slot], key)
      assert.equal(hero.hp - 100, heals[key] ?? 0, key)
    }
  }
})

test('each build can be completed in six unique purchases', () => {
  for (const type of heroes.keys()) {
    const { sim, hero } = duel(type)
    Object.assign(hero, map.spawns[hero.team])
    const ids = recommend(type)
    assert.equal(ids.length, 6)
    assert.equal(new Set(ids).size, 6)
    assert.ok(ids.every((i) => items[i].cost > 0))
    hero.gold = ids.reduce((gold, i) => gold + items[i].cost, 0)
    for (const i of ids) sim.buy(hero, i)
    assert.equal(hero.gold, 0)
    assert.deepEqual(hero.items, ids)
    assert.ok(hero.speed > heroes[type].speed)
    assert.ok(hero.cdr > 0)
    const manaBonus = ids.reduce((sum, i) => sum + (items[i].mana || 0), 0)
    assert.equal(hero.maxMana, type === 6 ? 200 : heroes[type].mana + 22 * (hero.level - 1) + manaBonus)
  }
})

test('all 32 hero abilities and D/F spend resources once per cast and have an effect', () => {
  assert.equal(heroes.length, 8)
  assert.equal(skillOrder.map((i) => skillKeys[i]).join(''), 'QWERDF')
  for (const [type, def] of heroes.entries()) {
    assert.equal(def.skills.length, 6)
    for (const [i, skill] of def.skills.entries()) {
      const { sim, hero, foe, advance } = duel(type)
      hero.cdr = 0.25
      if (type === 5 && i === 3) sim.stun(hero, 2)
      const before = hero.mana
      const preview = cooldown(hero, i)
      assert.equal(castFirst(sim, hero, i), true, skill.name)
      assert.equal(preview, skill.cd * (i < 4 ? 0.75 : 1))
      assert.equal(hero.mana, before - skill.mana)
      const events = sim.events.filter((e) => e.kind === 'cast')
      assert.equal(events.length, 1)
      const { x, y, tx, ty, src, skill: index } = events[0]
      assert.deepEqual([x, y, src, index], [60, 60, hero.id, i])
      assert.ok(Math.hypot(tx - x, ty - y) <= skill.range + 1e-8, skill.name)
      // Finish spells with immediate follow-ups before checking their cooldown.
      const selfShield = type === 6 && i === 3
      const dash = type === 7 && i === 0
      if (dash) finishStarDash(sim, hero)
      if (selfShield) {
        assert.equal(manaCost(hero, i), 25)
        assert.equal(cast(sim, hero, i), true)
        assert.equal(hero.buffs.omnivamp, 4)
      }
      assert.equal(castFirst(sim, hero, i), false, skill.name)
      assert.equal(preview, skill.charges ? hero.recharge : hero.cd[i])
      assert.equal(hero.mana, before - skill.mana - (selfShield ? 25 : 0))
      assert.equal(sim.events.filter((e) => e.kind === 'cast').length, dash ? 3 : selfShield ? 2 : 1)
      if (i === 4) assert.equal(hero.x, 62)
      if (i === 5) assert.ok(hero.speed > def.speed)
      if (i >= 4) continue
      advance(24)
      if ((type === 3 && i === 1) || (type === 4 && i === 3) || selfShield) assert.ok(hero.shield > 0)
      else if (skill.charges) {
        assert.equal(hero.charges, 2)
        assert.equal(sim.units.filter((u) => u.kind === 'keg' && u.owner === hero.id).length, 1)
      } else if (type === 5 && i === 3) assert.equal(hero.stun, 0)
      else if (type === 7 && i === 1) {
        assert.ok(hero.empower > 0)
        assert.equal(hero.range, 4.2)
      } else assert.ok(foe.hp < foe.maxHp, skill.name)
    }
  }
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
    const { sim, hero, foe } = duel(4)
    hero.level = 10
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
  blade.advance(3)
  const hp = blade.foe.hp
  assert.ok(hp < blade.foe.maxHp)
  blade.foe.y += 4
  blade.advance(11)
  assert.equal(blade.foe.hp, hp)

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
  const hp = foe.hp
  advance(8)
  assert.ok(foe.hp < hp)
  const afterPulse = foe.hp
  foe.y += 6
  advance(31)
  assert.equal(foe.hp, afterPulse)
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
  sim.damage(foe, hero, hero.hp)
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
    const { sim, hero, foe, ally, advance } = duel(type)
    Object.assign(ally, { x: 60, y: 56, hp: 50 })
    hero.hp -= 200
    if (type === 0) {
      const before = hero.hp
      passive(sim, hero, foe)
      assert.equal(hero.hp, before)
      cast(sim, hero, 1)
      const hp = foe.hp
      passive(sim, hero, foe)
      assert.equal(hero.hp - before, 27)
      assert.equal(hp - foe.hp, 26)
      const healed = hero.hp
      passive(sim, hero, foe)
      assert.equal(hero.hp, healed)
    } else if (type === 2) {
      passive(sim, hero, foe)
      assert.ok(foe._slow > 0)
    } else if (type === 5) {
      hero.level = 1
      sim.input(hero.id, { attack: true, target: foe.id })
      advance(1 + heroes[type].windup * 20)
      assert.equal(hero.burnCd, 15)
      assert.equal(foe.maxHp - foe.hp, hero.atk)
      sim.input(hero.id, { stop: true })
      advance(50)
      assert.equal(foe.maxHp - foe.hp, hero.atk + 50)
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
    } else {
      for (let n = 0; n < 2; n++) passive(sim, hero, foe)
      assert.deepEqual([foe.hp, hero.shield, ally.hp], [foe.maxHp, 0, 50])
      passive(sim, hero, foe)
      if (type === 1) assert.equal(foe.maxHp - foe.hp, 27)
      if (type === 3) assert.equal(hero.shield, 45)
      if (type === 4) assert.equal(ally.hp - 50, 29)
    }
  }
})
