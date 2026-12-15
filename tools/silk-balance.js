import './testing/guard.js'
// npm test -- tools/silk-balance.js — 20 Hz inputs, same levels and shop builds as role-check.
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { heroes, items, recommend, skillKeys } from '../shared/data.js'
import { heroLanes } from '../shared/selection.js'
import { contact } from '../shared/aim.js'
import { silkLines, silkRadius } from '../shared/silk.js'

function trial(type, target, level, slots, gap) {
  const seat = hero => ({ hero, lane: heroLanes[hero][0] })
  const sim = new Simulation([seat(type), null, null, null, null, seat(target)])
  const [h, foe] = sim.heroes
  for (const u of sim.heroes) {
    sim.input(u.id, { autoLearn: true })
    while (u.level < level) sim.gainXp(u, u.nextXp)
    const build = recommend(u.type).slice(0, slots)
    u.gold = build.reduce((sum, id) => sum + items[id].cost, 0)
    for (const id of build) sim.buy(u, id)
    assert.deepEqual(u.items, build)
  }
  // Only enable dummy damage reporting after levelling. It records overkill too.
  Object.assign(foe, { x: 75, y: 75, dummy: true })
  Object.assign(h, { x: 75 - gap, y: 75 })
  const hits = []
  function order(input, frames, actor) {
    sim.input(h.id, input)
    const kind = input.cast ? 'cast' : 'attack'
    let count = 0
    for (let i = 0; i < frames; i++) {
      sim.tick()
      for (const e of sim.events) {
        if (e.kind === 'damage' && e.target === foe.id) hits.push(e.value)
        if (e.kind !== kind || e.src !== actor.id || e.skill !== input.cast?.skill) continue
        count++
        // The server combines all connected rays into one damage event per spell.
        if (type === 9 && actor === h && (e.skill === 3 || e.skill === 1)) {
          const lines = silkLines(e, { x: e.tx, y: e.ty }, e.skill)
          assert.ok(lines.every(([a, b]) => contact(foe, a, b, silkRadius) < Infinity), '纸翎或金线未全中')
        }
      }
    }
    assert.equal(count, 1, `${heroes[type].name} ${level}级 #${actor.id} ${kind === 'attack' ? '普攻' : skillKeys[input.cast.skill]} 未按预期施放`)
  }
  function cast(key, frames, offset = 0, actor = h) {
    const ground = { x: foe.x + offset, y: foe.y }
    order({ cast: { skill: skillKeys.indexOf(key), ground } }, frames, actor)
  }
  function attack(actor = h) {
    order({ attack: true, target: foe.id }, 6, actor)
    sim.input(h.id, { stop: true })
  }
  return { sim, h, foe, cast, attack, hits }
}

function silk(target, level, slots, route) {
  const { sim, h, cast, attack, hits } = trial(9, target, level, slots, route === '拉入' ? 5 : 2.6)
  // Clip the target with the throw, then dash through it to set up the return.
  cast('Q', 5, -1.1)
  const doll = sim.byId.get(h.puppetId)
  assert.equal(doll.owner, h.id)
  cast('R', 5, 2.3, doll)
  attack(doll)
  if (route === '换位') cast('W', 5, 0, doll)
  cast('E', 4, 0, doll)
  if (route === '拉入') {
    cast('E', 9, 0, doll)
    cast('W', 5, 0, doll)
  } else {
    if (route === '换位') cast('E', 21, 0, doll) // Wait for the third pulse before recall.
    cast('Q', 5, 0, doll)
  }
  cast('W', 6)
  cast('E', 15)
  assert.equal(hits.length, { 拉入: 9, 收回: 7, 换位: 11 }[route])
  return hits.reduce((sum, value) => sum + value, 0)
}

function stars(target, level, slots) {
  const { cast, attack, hits, foe } = trial(7, target, level, slots, 5)
  cast('Q', 4)
  attack()
  cast('E', 1)
  attack()
  cast('Q', 5, -heroes[7].skills[3].radius)
  cast('W', 9)
  assert.ok(foe.buffs.fracture)
  cast('R', 32)
  assert.equal(hits.length, 11)
  return { hp: foe.maxHp, damage: hits.reduce((sum, value) => sum + value, 0) }
}

console.log('同级静止假人，伤害含溢出。6 级裸装，11 级推荐鞋和两件成装，18 级全套推荐装。')
console.log('绛离 Q 起手，本体 W E 收尾。5 米拉入用偶 R A E E W，2.6 米收回用偶 R A E Q，2.6 米换位用偶 R A W E E Q。')
console.log('绛离四纸双线全中，换位等第三跳后收回。夜衡相距 5 米，Q A E A Q W R 全中。')
const rows = []
for (const [level, slots] of [[6, 0], [11, 3], [18, 6]]) {
  for (const target of [1, 3]) {
    const { hp, damage } = stars(target, level, slots)
    const report = value => `${value} (${Math.round(value * 100 / hp)}%)`
    rows.push({
      等级: level, 目标: heroes[target].name, 生命: hp,
      绛离拉入: report(silk(target, level, slots, '拉入')),
      绛离收回: report(silk(target, level, slots, '收回')),
      绛离换位: report(silk(target, level, slots, '换位')),
      夜衡: report(damage),
    })
  }
}
console.table(rows)
