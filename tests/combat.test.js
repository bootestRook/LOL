import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { heroes } from '../shared/data.js'
import { map } from '../shared/map.js'

const hitDamage = (me, foe) => Math.round(me.atk * 100 / (100 + foe.armor))

function duel(type = 1) {
  const seat = type % 5
  const sim = new Simulation(Array.from({ length: 10 }, (_, id) => ({ hero: id === seat ? type : id % 5, bot: false })))
  const me = Object.assign(sim.heroes[seat], { x: 60, y: 60, ranks: [1, 1, 0, 1] })
  const foe = Object.assign(sim.heroes[5], { x: 60 + Math.min(me.range, 6), y: 60 })
  const send = (data) => sim.input(me.id, data)
  const attack = (target = foe) => send({ attack: true, target: target.id })
  const events = []
  function step(n = 1) {
    for (let i = 0; i < n; i++) {
      sim.tick()
      for (const e of sim.events) if (e.src === me.id) events.push({ ...e, time: sim.time })
    }
  }
  const of = (kind) => events.filter((e) => e.kind === kind)
  const view = () => sim.snapshot(0).units[me.id]
  return { sim, me, foe, send, attack, step, of, view }
}

test('the release frame commits melee damage or launches a projectile for each hero', () => {
  for (const type of heroes.keys()) {
    const { me, foe, attack, step, of, view, send } = duel(type)
    attack()
    step()
    const { windup } = view()
    assert.equal(windup, heroes[type].windup)
    step(windup * 20 - 1)
    assert.equal(foe.hp, foe.maxHp)
    assert.equal(of('attack').length, 0)
    step()
    const [shot] = of('attack')
    assert.equal(shot.time, 0.05 + windup)
    assert.ok(!view().windup)
    assert.equal(shot.flight > 0, [1, 2, 4, 9].includes(type))
    if (shot.flight) assert.equal(foe.hp, foe.maxHp)
    send({ attack: false, target: null, x: -1 })
    step(Math.max(1, shot.flight * 20))
    assert.ok(me.x < 60 && Math.cos(me.angle) < 0)
    assert.equal(foe.maxHp - foe.hp, hitDamage(me, foe))
    assert.ok(Math.abs(of('damage')[0].time - shot.time - shot.flight) < 1e-7)
  }
})

test('moving, stopping, retargeting, recall, control, death and vision loss cancel a swing', () => {
  for (const reason of ['move', 'stop', 'target', 'recall', 'stun', 'death', 'brush', 'blink']) {
    const { sim, me, foe, attack, send, step, of, view } = duel()
    if (reason === 'brush') me.y = foe.y = 62
    attack()
    step(2)
    assert.ok(view().windup)
    if (reason === 'move') send({ attack: false, target: null, x: -1 })
    if (reason === 'stop') send({ stop: true })
    if (reason === 'target') attack(Object.assign(sim.heroes[6], { x: 60, y: 64 }))
    if (reason === 'recall') send({ recall: true })
    if (reason === 'stun') sim.stun(me, 1)
    if (reason === 'death') sim.damage(foe, me, me.hp, true)
    if (reason === 'brush') {
      const { x, y } = map.brush[11]
      Object.assign(foe, { x, y })
      assert.ok(Math.hypot(x - me.x, y - me.y) < me.range)
    }
    if (reason === 'blink') foe.x = 70
    step()
    if (reason === 'target') assert.equal(view().target, 6)
    else assert.ok(!view().windup && !me.attackCd, reason)
    if (reason === 'move') assert.ok(me.x < 60)
    step(10)
    assert.equal(foe.hp, foe.maxHp, reason)
    assert.deepEqual(of('attack').map((e) => e.target), reason === 'target' ? [6] : [], reason)
  }
})

test('a chase plants at maximum range, tolerates a walking target, and a launched shot survives death', () => {
  const { sim, me, foe, send, step, of } = duel()
  foe.x = me.x + me.range + foe.r
  send({ x: 1, attack: true, target: foe.id })
  step()
  foe.x += 0.45
  step(3)
  assert.equal(me.x, 60)
  assert.equal(of('attack').length, 1)
  assert.equal(foe.hp, foe.maxHp)
  sim.damage(foe, me, me.hp, true)
  foe.x += 2
  step(7)
  assert.equal(foe.maxHp - foe.hp, hitDamage(me, foe))
  assert.equal(me.hp, 0)
})

test('on-hit effects wait for impact and are discarded when the target dies in flight', () => {
  for (const dies of [false, true]) {
    const { sim, me, foe, attack, step } = duel(2)
    Object.assign(me, map.spawns[me.team], { gold: 900 })
    sim.buy(me, 1053)
    assert.equal(me.lifesteal, 0.07)
    Object.assign(me, { x: 60, y: 60 })
    me._combat = sim.time
    me.hp = 500
    const hp = me.hp
    attack()
    step(5)
    assert.equal(me.hp, hp)
    assert.equal(foe._slow, 0)
    if (dies) sim.damage(sim.heroes[0], foe, foe.hp, true)
    step(4)
    assert.equal(me.hp, hp + (dies ? 0 : Math.round(hitDamage(me, foe) * 0.07)))
    assert.equal(foe._slow, dies ? 0 : 0.18)
  }
})

test('attack speed shortens windup and sustained fire keeps its interval to within one tick', () => {
  for (const equipped of [false, true]) {
    const { sim, me, foe, step, view, attack, of } = duel()
    if (equipped) {
      Object.assign(me, map.spawns[me.team])
      me.gold = 1100
      sim.buy(me, 3006)
      const base = heroes[me.type]
      assert.equal(me.interval, 1 / (1 / base.interval + base.attackSpeedRatio * 0.3))
      Object.assign(me, { x: 60, y: 60 })
    }
    foe.hp = foe.maxHp = 5000
    attack()
    step()
    assert.equal(view().windup, equipped ? 0.1 : 0.15)
    step(Math.ceil((10 * me.interval + 0.2) * 20))
    const shots = of('attack')
    assert.ok(shots.length >= 11)
    const drift = shots.at(-1).time - shots[0].time - me.interval * (shots.length - 1)
    assert.ok(Math.abs(drift) < 0.05)
  }
})

test('only a successful combat spell interrupts a windup, and the selected target is resumed', () => {
  for (const skill of [0, 2, 5]) {
    const { me, attack, send, step, view, of } = duel()
    attack()
    step()
    send({ cast: { skill, x: 0, y: 1 } })
    step()
    assert.equal(!!view().windup, skill !== 0)
    assert.equal(!!me.cd[skill], skill !== 2)
    step(8)
    assert.deepEqual(of('attack').map((e) => e.time), [skill === 0 ? 0.4 : 0.2])
  }
})

test('the last 150ms accepts one early key, re-aims and allows stop to discard it', () => {
  for (const cd of [0.07, 0.15, 0.16]) {
    const { me, send, step, of } = duel()
    me.cd[0] = cd
    send({ cast: { skill: 0, x: 1, y: 0 } })
    send({ cast: { skill: 0, x: 0, y: 1 } })
    step(10)
    const casts = of('cast')
    assert.equal(casts.length, cd <= 0.15 ? 1 : 0)
    if (casts.length) {
      assert.equal(casts[0].time, Math.ceil(cd * 20) / 20)
      assert.equal(casts[0].tx, me.x)
    }
  }
  const { me, send, step, of } = duel()
  me.cd[0] = 0.15
  send({ cast: { skill: 0, x: 1, y: 0 } })
  step()
  send({ stop: true })
  step(5)
  assert.deepEqual(of('cast'), [])
})

test('a touch attack tapped during spell recovery fires once without needing another press', () => {
  const { send, step, of } = duel()
  send({ cast: { skill: 0, x: 0, y: 1 } })
  step()
  send({ attack: true, target: null, priority: 'hero' })
  send({ attack: false, target: null })
  step(26)
  assert.deepEqual(of('attack').map((e) => e.target), [5])
})

test('queued skills keep their ground point through flash without blocking the next move', () => {
  const { me, send, step, of } = duel()
  send({ cast: { skill: 0, x: 1, y: 0 } })
  send({ cast: { skill: 4, x: 0, y: -2 } })
  send({ cast: { skill: 3, ground: { x: 64, y: 59 } } })
  step()
  send({ x: -1, attack: false })
  step(3)
  const casts = of('cast')
  assert.deepEqual(casts.map((e) => [e.skill, e.time]), [[0, 0.05], [4, 0.1], [3, 0.2]])
  assert.deepEqual([casts[2].tx, casts[2].ty], [64, 59])
  const x = me.x
  step()
  assert.ok(me.x < x)
})

test('at maximum range walking preserves a swing and blinking cancels it on either tick order', () => {
  for (const delay of [0, 1]) {
    for (const blink of [false, true]) {
      const { sim, me, foe, attack, step, of, view } = duel(2)
      step(delay)
      const edge = me.x + me.range + foe.r
      foe.x = edge
      attack()
      step()
      const { windup } = view()
      assert.ok(windup)
      sim.input(foe.id, blink ? { cast: { skill: 4, x: 4, y: 0 } } : { x: 1 })
      step(windup * 20)
      assert.ok(foe.x > edge && sim.visible(me.team, foe))
      assert.deepEqual(of('attack').map((e) => e.target), blink ? [] : [foe.id])
      assert.equal(me.attackCd > 0, !blink)
    }
  }
})

test('a short swing at displayed range tolerates walking on both the start and release ticks', () => {
  const { sim, me, foe, attack, step, of } = duel(0)
  step() // Blue acts first on the start tick and last on the release tick.
  foe.x = me.x + me.range + foe.r + 0.01
  attack()
  sim.input(foe.id, { x: 1 })
  step(1 + heroes[me.type].windup * 20)
  assert.deepEqual(of('attack').map((e) => e.target), [foe.id])
})
