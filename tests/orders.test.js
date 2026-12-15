import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createOrders } from '../client/orders.js'
import { Simulation } from '../server/simulation.js'
import { map } from '../shared/map.js'

const ground = { x: 68, y: 62 }
const unit = (id, x, props) => ({ id, x, y: ground.y, team: 1, hp: 100, r: 0.5, ...props })

function setup(...units) {
  const me = unit(1, 60, { team: 0, range: 5, speed: 3.4 })
  const sent = []
  const orders = createOrders((packet) => sent.push(packet), () => me, () => units)
  return { me, orders, update: () => orders.update(null, null, true), last: () => sent.at(-1) }
}

test('a confirmed Q dash drops the old route and strikes the champion even in a minion wave', () => {
  const hero = unit(0, 64, { kind: 'hero' })
  const { me, orders, update, last } = setup(unit(5, 61, { kind: 'minion' }), hero)
  me.type = 6
  orders.issue(ground, null, false)
  orders.cast({ skill: 0, second: true })
  assert.ok(last().cast.second)
  update()
  assert.ok(orders.destination(), 'an early Q press alone cannot cancel a walk')
  Object.assign(me, { dashing: true, qTarget: hero.id })
  update()
  assert.equal(last().x, 0)
  assert.equal(last().attack, false)
  Object.assign(me, { dashing: false, qTarget: null })
  orders.landStrike(hero.id)
  update()
  assert.equal(last().target, hero.id)
  assert.equal(orders.destination(), null)
  hero.x = 69
  update()
  assert.equal(last().x, 0, 'do not chase a displaced target')
  assert.equal(last().attack, false, 'do not fall back to the nearby minion')
  hero.x = 64
  update()
  assert.equal(last().attack, false, 'do not reacquire a target returning to range')
})

test('a dash landing never overwrites a fresh order or acquires an invalid target', () => {
  for (const reason of ['move', 'stop', 'switch', 'kick', 'stick', 'hidden', 'dead', 'range', 'minion']) {
    const hero = unit(0, 64, { kind: 'hero' })
    const other = unit(5, 61)
    const { me, orders, last } = setup(hero, other)
    me.type = 6
    orders.cast({ skill: 0, second: true })
    if (reason === 'move') orders.issue(ground, null, false)
    if (reason === 'stop') orders.stop(false, { stop: true })
    if (reason === 'switch') orders.issue(other, other, false)
    if (reason === 'kick') orders.cast({ skill: 2, target: hero.id })
    if (reason === 'stick') orders.update({ x: -1, y: 0 }, null, true)
    if (reason === 'hidden') hero.hidden = true
    if (reason === 'dead') hero.hp = 0
    if (reason === 'range') hero.x = 68
    if (reason === 'minion') hero.kind = 'minion'
    const before = last()
    orders.landStrike(hero.id)
    assert.equal(last(), before, reason)
  }
})

test('right click and A-click on a unit chase that target even with a closer enemy in range', () => {
  for (const attackMove of [false, true]) {
    const target = unit(0, 69)
    const { orders, update, last } = setup(unit(5, 61), target)
    orders.issue(ground, target, attackMove)
    assert.equal(orders.attackTarget(), target.id)
    assert.equal(last().target, target.id)
    assert.equal(last().attack, true)
    assert.ok(last().x > 0)
    target.x = 64
    update()
    assert.equal(last().target, target.id)
    assert.equal(last().x, 0)
    target.hidden = true
    update()
    assert.notEqual(last().target, target.id)
    assert.notEqual(orders.attackTarget(), target.id)
    assert.equal(last().x, 0)
  }
})

test('A-click on ground picks the enemy nearest the click within attack range', () => {
  const nearHero = unit(5, 61)
  const nearClick = unit(0, 64)
  const { me, orders, update, last } = setup(nearHero, nearClick, unit(7, 67))
  update()
  assert.equal(last().target, nearHero.id)
  Object.assign(me, { windup: 0.15, target: nearHero.id })
  orders.issue(ground, null, true)
  assert.equal(last().target, nearClick.id)
  assert.equal(last().x, 0)
  me.windup = 0
  nearHero.x = 65
  update()
  assert.equal(last().target, nearClick.id, 'moving units should not steal a locked target')
  orders.issue(ground, null, true)
  assert.equal(last().target, nearHero.id, 'a fresh click must re-evaluate distances')
})

test('a lantern requires a direct attack by its owner or an opponent', () => {
  const mine = unit(8, 61, { kind: 'keg', team: 0, owner: 1 })
  const theirs = unit(9, 62, { kind: 'keg', team: 1, owner: 5 })
  const ally = unit(10, 63, { kind: 'keg', team: 0, owner: 2 })
  for (const sweep of [false, true]) {
    const { orders, update } = setup(mine, theirs, ally)
    update()
    assert.equal(orders.attackTarget(), null)
    orders.issue(ground, null, sweep)
    assert.equal(orders.attackTarget(), null)
    orders.issue(mine, mine, sweep)
    assert.equal(orders.attackTarget(), mine.id)
    orders.issue(theirs, theirs, sweep)
    assert.equal(orders.attackTarget(), theirs.id)
    orders.issue(ally, ally, sweep)
    assert.equal(orders.attackTarget(), null)
  }
})

test('a second finger can issue a lantern attack while holding the stick', () => {
  const mine = unit(8, 61, { kind: 'keg', team: 0, owner: 1 })
  const { orders, last } = setup(mine)
  const joy = { x: 0.75, y: 0 }
  orders.update(joy, null, true)
  orders.issue(mine, mine, false)
  orders.update(joy, null, true)
  assert.equal(last().target, mine.id)
  assert.equal(last().x, 0)
  orders.clear()
  orders.update(joy, null, true)
  assert.equal(last().target, null)
  assert.equal(last().x, 0.75)
})

test('an attack move acquires and replaces targets relative to the original click while travelling', () => {
  const first = unit(5, 62, { y: 52 })
  const next = unit(6, 61, { y: 53 })
  const nearHero = unit(7, 60, { y: 54 })
  const point = { x: 60, y: 50 }
  const { me, orders, update, last } = setup(first, next, nearHero)
  orders.issue(point, null, true)
  assert.equal(last().attack, false)
  assert.ok(last().y < 0)
  me.y = 56
  update()
  assert.equal(last().target, first.id)
  first.hidden = true
  update()
  assert.equal(last().target, next.id)
  next.hp = 0
  update()
  assert.equal(last().target, nearHero.id)
  nearHero.hidden = true
  update()
  assert.equal(last().target, null)
  assert.ok(last().y < 0)
})

test('an automatic sweep holds its swing until release, but a new attack or move wins immediately', () => {
  const first = unit(0, 65)
  const second = unit(2, 62)
  const { me, orders, update, last } = setup(first, second)
  orders.issue(ground, null, true)
  Object.assign(me, { windup: 0.15, target: first.id })
  second.x = 65.25
  update()
  assert.equal(orders.attackTarget(), first.id)
  first.x = 66
  orders.issue({ x: 69, y: 60 }, null, true, true)
  assert.equal(orders.attackTarget(), first.id)
  assert.equal(last().x, 0)
  me.windup = 0
  update()
  assert.equal(orders.attackTarget(), second.id)
  Object.assign(me, { windup: 0.1, target: second.id })
  orders.issue(ground, first, false)
  update()
  assert.equal(orders.attackTarget(), first.id)
  assert.ok(last().x > 0)
  orders.issue(ground, null, false)
  update()
  assert.equal(orders.attackTarget(), null)
  assert.equal(last().attack, false)
  assert.ok(last().x > 0)
})

test('a locked target can step out of range during windup, but loss of sight drops it immediately', () => {
  const target = unit(0, 62)
  const { me, orders, update, last } = setup(target)
  orders.issue(ground, target, false)
  Object.assign(me, { windup: 0.15, target: target.id })
  target.x = 66
  update()
  assert.equal(orders.attackTarget(), target.id)
  assert.equal(last().x, 0)
  target.hidden = true
  update()
  assert.equal(orders.attackTarget(), null)
  assert.equal(last().attack, false)
})

function brushEncounter() {
  const { x, y } = map.brush[12]
  const minion = unit(8, x, { kind: 'minion', y: y + 3.5 })
  const hero = unit(2, x + 3.5, { kind: 'hero', y })
  return { ...setup(minion, hero), minion, hero, brush: { x, y } }
}

test('walking into brush and stopping does not auto-attack a passing minion or hero', () => {
  const { me, orders, update, last, minion, hero, brush } = brushEncounter()
  const outside = { x: brush.x, y: brush.y + 4 }
  Object.assign(me, outside)
  update()
  assert.equal(last().target, minion.id)
  orders.issue(brush, null, false)
  assert.equal(last().attack, false)
  Object.assign(me, brush)
  update()
  assert.equal(orders.destination(), null)
  update()
  assert.equal(last().attack, false)
  minion.hp = 0
  update()
  assert.equal(last().attack, false)
  Object.assign(me, outside)
  update()
  assert.equal(last().target, hero.id)
})

test('in brush only explicit commands engage, and a lost lock does not start auto-attacking', () => {
  const { me, orders, update, last, minion, hero, brush } = brushEncounter()
  Object.assign(me, brush)
  orders.issue({ x: brush.x + 5, y: brush.y }, null, true)
  assert.equal(last().target, hero.id)
  orders.issue(minion, minion, false)
  assert.equal(last().target, minion.id)
  minion.hidden = true
  update()
  assert.equal(last().attack, false)
  orders.stop(true, { stop: true })
  update()
  assert.equal(last().target, hero.id)
  orders.stop(true, { recall: true })
  update()
  assert.equal(last().attack, false)
  orders.update(null, 'hero', true)
  assert.equal(last().priority, 'hero')
  update()
  assert.equal(last().attack, false)
})

test('touch release, S and H have distinct effects while a nearby enemy is visible', () => {
  const enemy = unit(0, 62)
  const { orders, update, last } = setup(enemy)
  orders.update(null, 'hero', true)
  assert.equal(last().priority, 'hero')
  update()
  assert.equal(last().attack, false)
  assert.equal(last().stop, undefined)
  update()
  assert.equal(orders.attackTarget(), null)
  const joy = { x: 0.6, y: 0.8 }
  orders.update(joy, 'minion', true)
  orders.update(joy, null, true)
  assert.deepEqual(last(), { ...joy, attack: false, priority: null, target: null })
  update()
  assert.equal(last().x, 0)
  assert.equal(last().y, 0)
  orders.stop(false, { stop: true })
  update()
  assert.equal(last().stop, true)
  assert.equal(orders.attackTarget(), null)
  orders.stop(true, { stop: true })
  update()
  assert.equal(orders.attackTarget(), enemy.id)
})

test('a touch tap before the first tick prioritizes a hero over a nearer minion and stops after one hit', () => {
  const sim = new Simulation(Array.from({ length: 10 }, (_, id) => ({ hero: id % 5, bot: false })))
  const hero = Object.assign(sim.heroes[1], { x: 60, y: 60 })
  const enemy = Object.assign(sim.heroes[5], { x: 65, y: 60 })
  const minion = sim.add({
    kind: 'minion', type: 'super', team: 1, lane: 1,
    x: 58, y: 60, hp: 1600, r: 0.65, range: 1.5, stun: 60,
  })
  const orders = createOrders((cmd) => sim.input(hero.id, cmd), () => hero, () => sim.snapshot(0).units)
  orders.update(null, 'hero', true)
  orders.update(null, null, true)
  const hits = []
  for (let i = 0; i < 44; i++) {
    sim.tick()
    hits.push(...sim.events.filter(e => e.kind === 'damage' && e.src === hero.id))
    orders.update(null, null, true)
  }
  assert.deepEqual(hits.map(e => [e.target, e.value]), [[enemy.id, Math.round(hero.atk * 100 / (100 + enemy.armor))]])
  assert.equal(minion.hp, minion.maxHp)
})

test('a target exactly at displayed range is attacked even when the snapshot rounded inward', () => {
  for (const groundClick of [true, false]) {
    const sim = new Simulation(Array.from({ length: 10 }, (_, id) => ({ hero: id % 5, bot: false })))
    const hero = Object.assign(sim.heroes[1], { x: 60, y: 60 })
    const enemy = Object.assign(sim.heroes[5], { x: 66.004, y: 60 })
    const { units } = sim.snapshot(0)
    const view = units.find((u) => u.id === enemy.id)
    assert.equal(view.x - hero.x, hero.range + enemy.r)
    const orders = createOrders((cmd) => sim.input(hero.id, cmd), () => units[hero.id], () => units)
    orders.issue({ x: 74, y: 60 }, groundClick ? null : view, groundClick)
    sim.tick()
    assert.equal(hero.x, 60)
    assert.ok(sim.snapshot(0).units[hero.id].windup > 0)
    assert.equal(enemy.hp, enemy.maxHp)
    for (let i = 1; i < 12; i++) sim.tick()
    assert.ok(enemy.hp < enemy.maxHp)
    enemy.x = 66.03
    hero.attackCd = 0
    for (let i = 0; i < 12; i++) {
      sim.tick()
      assert.ok(!sim.events.some(e => e.src === hero.id && e.kind === 'damage'))
    }
  }
})

test('attack move ignores allies, concealed, dead and protected units and resumes after combat', () => {
  const target = unit(6, 69)
  const { me, orders, update, last } = setup(
    unit(2, 61, { team: 0 }),
    unit(3, 62, { hidden: true }),
    unit(4, 63, { hp: 0 }),
    unit(5, 64, { locked: true }),
    target,
  )
  orders.issue(ground, null, true)
  assert.equal(last().attack, false)
  assert.ok(last().x > 0)
  me.x = 64
  update()
  assert.equal(last().target, target.id)
  assert.equal(last().x, 0)
  target.hp = 0
  update()
  assert.equal(last().attack, false)
  assert.ok(last().x > 0)
  me.x = ground.x
  update()
  assert.equal(last().x, 0)
  assert.equal(orders.destination(), null)
})

test('ground movement never attacks en route, only explicit attack move can pull a neutral camp', () => {
  const neutral = unit(20, 62, { team: 2, kind: 'monster' })
  const { orders, update, last } = setup(neutral)
  update()
  assert.equal(last(), undefined)
  orders.issue(ground, null, false)
  assert.equal(last().attack, false)
  assert.ok(last().x > 0)
  orders.issue(ground, null, true)
  assert.equal(last().target, neutral.id)
  assert.equal(last().x, 0)
})
