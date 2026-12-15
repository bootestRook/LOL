import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import * as tank from '../server/items/tank.js'

function match(...items) {
  const hero = (id, x) => ({
    kind: 'hero', team: id ? 1 : 0, id, type: 0, x, y: 0, r: 0.6, level: 18,
    items: [], gear: {}, gearStats: { sizePct: 0 }, baseAtk: 100,
    baseHp: 1000, maxHp: 3000, hp: 2000, fightStart: -100, fightLast: -100,
  })
  const h = hero(0, 0), enemy = hero(1, 2), far = hero(2, 6)
  h.items = items
  const sim = {
    heroes: [h, enemy, far], units: [h, enemy, far], time: 0,
    refresh() {},
    heal(src, t, n) { t.hp += Math.round(n) },
    itemDamage(src, t, n, type = 'physical') {
      const amount = Math.round(n)
      t.hp -= amount
      tank.hit(this, src, t, amount, { kind: 'item', type })
      return amount
    },
  }
  const advance = (seconds, target = h) => {
    for (let i = 0; i < seconds * 20; i++) {
      sim.time = Math.round((sim.time + 0.05) * 20) / 20
      tank.tick(sim, target, 0.05)
    }
  }
  const attack = t => tank.hit(sim, h, t, 100, { kind: 'attack' })
  return { sim, h, enemy, far, advance, attack }
}

test('drain waits for combat, affects only nearby champions and stops after disengaging', () => {
  const { sim, h, enemy, far, advance } = match(2502)
  advance(2)
  h.fightStart = h.fightLast = sim.time
  advance(3.95)
  assert.equal(enemy.hp, 2000)
  advance(0.05)
  assert.deepEqual([h.hp, enemy.hp, far.hp], [2150, 1940, 2000])
  advance(4)
  assert.equal(h.hp, 2150)
})

test('fire pulses three times with distinct creep damage, without recursive extension', () => {
  for (const [id, heroDmg, minionDmg, monsterDmg] of [
    [6660, 15, 23, 30], [3068, 50, 75, 90], [6664, 35, 44, 44],
  ]) {
    const { sim, h, enemy, far, advance, attack } = match(id)
    const creep = { ...enemy, kind: 'minion' }, monster = { ...enemy, kind: 'monster' }
    sim.units.push(creep, monster)
    attack(enemy)
    advance(5)
    assert.equal(enemy.hp, 2000 - 3 * heroDmg)
    assert.equal(creep.hp, 2000 - 3 * minionDmg)
    assert.equal(monster.hp, 2000 - 3 * monsterDmg)
    assert.equal(far.hp, 2000)
    tank.hurt(sim, enemy, h)
    creep.hp = minionDmg * 2
    advance(1)
    assert.equal(creep.hp, 0)
  }
})

test('blast on a recent champion takedown has a larger radius than a minion blast', () => {
  const { sim, h, enemy, far } = match(6664)
  enemy._hitBy = new Map([[h.id, 0]])
  sim.time = 4
  tank.kill(sim, h, enemy, true)
  assert.equal(far.hp, 2000)
  enemy._hitBy.set(h.id, 1)
  tank.kill(sim, h, enemy, true)
  assert.equal(far.hp, 1860)
  tank.kill(sim, h, { ...enemy, kind: 'minion' }, false)
  assert.equal(far.hp, 1860)
  assert.equal(enemy.hp, 1930)
})

test('regeneration scales item HP only, uses the longer lockout and checks the bonus HP threshold', () => {
  const { sim, h, enemy, advance } = match(3083)
  const s = { hp: 1000 }
  h.gear.heartHp = 50
  tank.stats(h, s)
  assert.equal(s.hp, 1170)
  tank.hurt(sim, enemy, h)
  advance(1)
  tank.hurt(sim, { kind: 'minion' }, h)
  advance(6.95)
  assert.equal(h.hp, 2000)
  advance(0.55)
  assert.equal(h.hp, 2090)
  h.maxHp--
  advance(1)
  assert.equal(h.hp, 2090)
})

test('charged health strike uses independent targets and keeps permanent health after death', () => {
  const { h, enemy, far, advance, attack } = match(3084)
  far.x = 2
  advance(2.95)
  attack(enemy)
  assert.equal(enemy.hp, 2000)
  advance(0.05)
  attack(enemy)
  attack(far)
  advance(3)
  attack(enemy)
  assert.deepEqual([enemy.hp, far.hp, h.gear.heartHp], [1750, 1750, 50])
  h.hp = 0
  advance(2)
  h.hp = 3000
  const s = { hp: 900, sizePct: 0 }
  tank.stats(h, s)
  assert.equal(s.hp, 950)
  assert.equal(s.sizePct, 0.09)
  advance(28)
  attack(enemy)
  assert.equal(h.gear.heartHp, 75)
})

test('enemy auras do not stack, do not affect allies and stop on death or leaving range', () => {
  const { sim, h, enemy, far, advance } = match(3110, 8020)
  far.team = h.team
  far.items = h.items
  advance(0.05, enemy)
  const s = { attackSlow: 0, hp: 0 }
  tank.stats(enemy, s)
  assert.equal(s.attackSlow, 0.2)
  const incoming = (target, type) => tank.incoming(sim, h, target, 50, { type })
  assert.equal(Math.round(incoming(enemy, 'magic')), 56)
  assert.equal(incoming(enemy, 'physical'), 50)
  assert.equal(incoming(far, 'magic'), 50)
  far.hp = 0
  enemy.x = 6
  advance(0.05, enemy)
  tank.stats(enemy, Object.assign(s, { attackSlow: 0 }))
  assert.equal(s.attackSlow, 0)
  assert.equal(incoming(enemy, 'magic'), 50)
})

test('siege buffs the right troops, charges on any attacks, and correctly scales ranged damage', () => {
  const { h, sim, enemy, advance, attack } = match(3181)
  const cannon = { ...h, kind: 'minion', type: 'cannon', x: 8 }
  const melee = { ...cannon, type: 'melee' }
  const tower = { ...enemy, kind: 'tower' }
  sim.units.push(cannon, melee)
  advance(0.05)
  assert.equal(cannon.bonusResists, 130)
  assert.equal(melee.bonusResists, undefined)
  const charge = () => { for (let i = 0; i < 4; i++) attack({ kind: 'minion' }) }
  charge()
  attack(tower)
  assert.equal(tower.hp, 1400)
  h.type = 1
  advance(0.05)
  assert.equal(cannon.bonusResists, 65)
  charge()
  attack(enemy)
  assert.equal(enemy.hp, 1811)
  charge()
  advance(10)
  attack(tower)
  assert.equal(tower.hp, 1400)
  h.items = []
  advance(0.05)
  assert.equal(cannon.bonusResists, 0)
})
