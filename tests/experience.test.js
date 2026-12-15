import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'

function match() {
  return new Simulation(Array.from({ length: 10 }, (_, i) => ({ hero: i % 5, bot: false })))
}

const place = (h, x = 60) => Object.assign(h, { x, y: 60 })
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`)
function farm(sim, type, source = sim.cores[0], level = 1) {
  const m = sim.add({ kind: 'minion', type, team: 1, hp: 1, level, gold: 20, x: 60, y: 60 })
  sim.damage(source, m, 1)
}

test('no ambient XP or structure XP, exact level thresholds, skill points and overflow', () => {
  const s = match()
  const h = s.heroes[0]
  for (let i = 0; i < 20 * 30; i++) s.tick()
  assert.equal(h.gold, 590)
  const tower = s.structures.find((u) => u.team === 1)
  tower.locked = false
  s.damage(h, tower, tower.hp, true)
  assert.deepEqual([h.level, h.xp, h.nextXp], [1, 0, 280])
  s.gainXp(h, 2399)
  assert.deepEqual([h.level, h.xp, h.nextXp], [5, 679, 680])
  s.gainXp(h, 1)
  assert.deepEqual([h.level, h.xp, h.nextXp, h.points], [6, 0, 780, 6])
  s.gainXp(h, 18360 - 2400 - 1)
  assert.deepEqual([h.level, h.xp, h.nextXp], [17, 1879, 1880])
  s.gainXp(h, 42)
  s.gainXp(h, 75)
  assert.deepEqual([h.level, h.xp, h.nextXp, h.points], [18, 0, 0, 18])
})

test('solo and duo lanes reach level two on the seventh and ninth minions respectively', () => {
  for (const count of [1, 2]) {
    const s = match()
    const party = s.heroes.slice(0, count)
    for (const h of party) place(h)
    for (const type of ['melee', 'melee', 'melee', 'ranged', 'ranged', 'ranged']) farm(s, type)
    for (const h of party) {
      assert.equal(h.level, 1)
      close(h.xp, count === 1 ? 279 : 181.35)
      assert.equal(h.cs, 0)
    }
    const taken = count === 1 ? 1 : 3
    for (let i = 0; i < taken; i++) {
      assert.equal(party[0].level, 1)
      farm(s, 'melee', party[0])
    }
    for (const h of party) {
      assert.equal(h.level, 2)
      close(h.xp, count === 1 ? 61 : 22.25)
    }
    assert.equal(party[0].cs, taken)
    assert.equal(s.snapshot(0).units[0].xp, count === 1 ? 61 : 22)
  }
})

test('local XP includes the 12 m boundary, excludes dead bystanders and always counts a distant last hit once', () => {
  const s = match()
  const [killer, inside, outside, dead, ally, enemy] = s.heroes
  place(inside, 72)
  place(outside, 72.01)
  place(dead).hp = 0
  place(ally)
  place(enemy)
  farm(s, 'cannon', killer)
  for (const h of [killer, inside, ally]) close(h.xp, 75 * 1.3 / 3)
  for (const h of [outside, dead, enemy]) assert.equal(h.xp, 0)
  killer.hp = 0
  farm(s, 'super', killer)
  assert.equal(killer.cs, 2)
  close(killer.xp, 65)
  place(outside)
  dead.hp = killer.hp = 1
  for (const h of s.heroes.slice(0, 5)) place(h)
  farm(s, 'melee', killer)
  close(killer.xp, 65 + 62 * 1.3 / 5)
  close(dead.xp, 62 * 1.3 / 5)
})

test('minion comeback XP depends on the opposing wave level at spawn and the recipient’s lead or deficit', () => {
  const s = match()
  const h = place(s.heroes[0])
  farm(s, 'melee', h, 5)
  assert.equal(h.xp, 62)
  for (const enemy of s.heroes.slice(5)) s.gainXp(enemy, 2400)
  s.spawnWave()
  const m = s.units.find((u) => u.hp && u.kind === 'minion' && u.team === 1)
  assert.equal(m.level, 6)
  for (const enemy of s.heroes.slice(5)) s.gainXp(enemy, 780)
  s.damage(h, place(m), m.hp, true)
  close(h.xp, 62 + 62 * (1 + (5 - 62 / 280) * 0.4))
})

test('champion XP includes distant participants and nearby bystanders without granting extra assists', () => {
  const s = match()
  const [killer, assist, nearby, far, recent, victim] = s.heroes
  place(victim)
  place(nearby, 72.8)
  place(far, 72.81)
  s.damage(s.cores[1], place(recent), recent.hp, true)
  s.damage(assist, victim, 1)
  s.damage(s.cores[1], assist, assist.hp, true)
  s.damage(killer, victim, victim.hp, true)
  for (const h of [killer, assist, nearby, recent]) close(h.xp, 42 * 0.666 / 4)
  assert.deepEqual([killer.k, assist.a, nearby.a, far.xp, recent.a], [1, 1, 0, 0, 0])
})

test('executions by structures grant local XP, neutral executions and old deaths do not', () => {
  const s = match()
  const [h, dead, , , , victim, other] = s.heroes
  s.damage(s.cores[1], place(dead), dead.hp, true)
  s.time = 10.05
  place(h)
  s.damage(s.units.find((u) => u.kind === 'monster'), place(other), other.hp, true)
  assert.equal(h.xp, 0)
  s.damage(s.cores[0], place(victim), victim.hp, true)
  assert.deepEqual([h.xp, dead.xp, h.k], [42, 0, 0])
})

test('champion kill XP accounts for fractional levels beyond the first level of difference and bottoms out at 40%', () => {
  const s = match()
  const [h, ahead, , , , victim, other] = s.heroes
  s.gainXp(victim, 660 + 240)
  s.damage(h, victim, victim.hp, true)
  close(h.xp, 144 * 1.3)
  s.gainXp(ahead, 2400)
  s.damage(ahead, other, other.hp, true)
  close(ahead.xp, 42 * 0.4)
})

test('only the ordinary camp killer earns XP, with jungle breakpoints on camps one, three and six', () => {
  const s = match()
  const [ally, jungle, smite] = s.heroes
  const levels = []
  for (const type of ['blue', 'small', 'small', 'red', 'small', 'small']) {
    const m = s.units.find((u) => u.hp && u.type === type)
    Object.assign(ally, { x: m.x, y: m.y })
    s.damage(jungle, m, m.hp, true)
    levels.push(jungle.level)
  }
  assert.deepEqual(levels, [2, 2, 3, 3, 3, 4])
  assert.equal(ally.xp, 0)
  smite.spells = [0, 6]
  const blue = s.units.find((u) => u.hp && u.type === 'blue')
  s.damage(smite, blue, blue.hp, true)
  assert.equal(smite.level, 2)
})

test('a boosted clear reduces only the jungler’s lane XP until behind or minute 20', () => {
  for (const [time, behind, rate] of [[0, false, 0.3], [600, false, 0.65], [1200, false, 1], [600, true, 1]]) {
    const s = match()
    const [ally, jungle] = s.heroes
    const blue = s.units.find(u => u.type === 'blue')
    s.damage(jungle, blue, blue.hp, true)
    if (behind) for (const h of s.heroes) if (h !== jungle) s.gainXp(h, 2400)
    s.time = time
    place(ally)
    place(jungle)
    const start = jungle.xp
    farm(s, 'melee')
    close(jungle.xp - start, 40.3 * rate)
    close(ally.xp, 40.3)
  }
})

test('dragon splits locally and titan grants team XP while both buffs remain team-wide', () => {
  const s = match()
  const [h, ally, dead, distant] = s.heroes
  place(h)
  place(ally)
  place(dead).hp = 0
  for (const kind of ['dragon', 'titan']) {
    s.spawnMonster({ x: 60, y: 60, kind })
    const m = s.units.at(-1)
    s.damage(h, m, m.hp, true)
    assert.ok(distant.buffs[kind])
  }
  assert.deepEqual([h.xp, ally.xp, dead.xp, distant.xp], [220, 220, 140, 140])
})
