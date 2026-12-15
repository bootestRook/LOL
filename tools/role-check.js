import './testing/guard.js'
// npm test -- tools/role-check.js — use actual purchases, orders and damage events at 20 Hz.
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { gainStar } from '../server/stars.js'
import { heroes, items, recommend, skillKeys, starLimit } from '../shared/data.js'
import { heroLanes } from '../shared/selection.js'

function trial({ level, slots }, type, enemies, allyType) {
  // Repeat the same critical rolls for each comparison, independent of trial order.
  let seed = 2624
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const seats = Array(5).fill(null)
  const seat = hero => ({ hero, lane: heroLanes[hero][0] })
  seats[0] = seat(type)
  if (allyType != null) seats[1] = seat(allyType)
  const sim = new Simulation([...seats, ...enemies.map(seat)])
  const h = sim.byId.get(0), ally = sim.byId.get(1), foe = sim.byId.get(5)
  for (const u of sim.heroes) {
    sim.input(u.id, { autoLearn: true })
    while (u.level < level) sim.gainXp(u, u.nextXp)
    const build = recommend(u.type).slice(0, slots)
    u.gold = build.reduce((sum, id) => sum + items[id].cost, 0)
    for (const id of build) sim.buy(u, id)
    assert.deepEqual(u.items, build)
    u.x = u.team ? 75 : u === h ? 70 : 72
    u.y = 75 + (u.id === 6 ? -1.8 : u.id === 7 ? 1.8 : 0)
  }

  const events = []
  function step(frames) {
    for (let i = 0; i < frames; i++) {
      sim.tick()
      events.push(...sim.events)
    }
  }
  function cast(key, frames, target = foe) {
    const skill = skillKeys.indexOf(key)
    const start = events.length
    sim.input(h.id, { cast: { skill, target: target.id, ground: { x: target.x, y: target.y } } })
    step(frames)
    assert.ok(events.slice(start).some(e => e.kind === 'cast' && e.src === h.id && e.skill === skill),
      heroes[type].name + ' ' + key + ' 施法失败')
  }
  const attack = (src = h, target = foe) => sim.input(src.id, { attack: true, target: target.id })
  const hits = (kind, target = foe) => events.filter(e => e.kind === kind && e.target === target.id)
  const sum = (kind, target, field = 'value') => hits(kind, target).reduce((n, e) => n + e[field], 0)
  const damage = () => sum('damage', foe)
  return { sim, h, ally, foe, step, cast, attack, events, hits, sum, damage }
}

function fighter(stage) {
  const { sim, h, foe, attack, cast, step, damage, hits, sum } = trial(stage, 0, [3])
  h.hp = Math.floor(h.maxHp / 2)
  h.x = foe.x - heroes[0].skills[0].range + 1.5
  for (const key of ['Q', 'E']) {
    cast(key, 4)
    attack()
    step(18)
    sim.input(h.id, { stop: true })
  }
  assert.equal(hits('attack').length, 2)
  assert.ok(damage() && sum('heal', h) && h.shield)
  return `半血 Q 普攻 E 普攻，对玄岳造成 ${damage()}，自身回复 ${sum('heal', h)}`
}

function marksman(stage, shield) {
  const { sim, foe, attack, step, hits, sum, damage } = trial(stage, 1, [3])
  if (shield) sim.input(foe.id, { cast: { skill: skillKeys.indexOf('E'), x: 0, y: 0 } })
  attack()
  step(120)
  const absorbed = sum('damage', foe, 'absorbed')
  assert.equal(absorbed > 0, shield)
  assert.ok(damage() && foe.hp)
  return { attacks: hits('attack').length, dealt: damage(), absorbed }
}

function mage(stage, type) {
  const { foe, cast, damage, hits } = trial(stage, 2, [type])
  cast('E', 5)
  assert.ok(foe.stun)
  cast('Q', 4)
  cast('R', 30)
  assert.ok((foe.stun || !foe.hp) && hits('damage').length >= 3)
  return `${heroes[type].name} ${damage()}（${Math.round(100 * damage() / foe.maxHp)}%）`
}

function support(stage) {
  const { ally, foe, attack, cast, step, sum } = trial(stage, 4, [1], 1)
  ally.hp = Math.floor(ally.maxHp / 2)
  cast('W', 4, ally)
  attack(foe, ally)
  cast('E', 4, ally)
  cast('R', 65)
  const healing = sum('heal', ally), blocked = sum('damage', ally, 'absorbed')
  assert.ok(healing && blocked)
  return `半血绯羽受敌方绯羽普攻，W E R 有效治疗 ${healing}，护盾吸收 ${blocked}，队友剩余 ${ally.hp} 生命`
}

function artisan(stage) {
  const { sim, h, foe, events, cast, step, damage } = trial(stage, 5, [1])
  foe.x = h.x + 8
  cast('E', 12, { x: h.x + 2, y: h.y })
  const first = sim.units.at(-1)
  cast('E', 10, { x: h.x + 7, y: h.y })
  // Early lanterns take twice as long to mature as at level 11.
  step(Math.max(0, Math.ceil((first.born + 2 * first.decay - sim.time) * 20)))
  cast('Q', 24, first)
  assert.equal(events.filter(e => e.kind === 'burst').length, 2)
  assert.ok(damage())
  return `隔 8 米用 Q 引爆两盏灯，第二盏对绯羽造成 ${damage()}`
}

function jungler(stage) {
  const { cast, events, damage, foe } = trial(stage, 6, [1])
  cast('Q', 12)
  cast('Q', 8)
  const start = foe.x
  cast('R', 25)
  assert.equal(events.filter(e => e.kind === 'tideHit' && e.skill === 0).length, 2)
  assert.ok(foe.x > start)
  return `两段 Q 接 R，对绯羽造成 ${damage()}，击退 ${(foe.x - start).toFixed(1)} 米`
}

function assassin(stage, types) {
  const { cast, h, hits, damage, sim } = trial(stage, 7, types)
  for (let i = 0; i < starLimit; i++) gainStar(h)
  cast('R', 32)
  for (const target of sim.heroes.filter(u => u.team !== h.team)) assert.ok(hits('damage', target).length >= 5)
  return damage()
}

// Start from zero stacks and use the actual attack windups and recast gates.
// Mark the target as a dummy *after* levelling. This preserves the relevant
// defenses and max HP while allowing full overkill damage to be reported.
function rotation(stage, type, target, ultimate, holdAttack = false) {
  const { sim, h, foe, step, attack, cast, hits, damage, events } = trial(stage, type, [target])
  foe.dummy = true
  h.x = foe.x - 4.5
  const frames = 4 * 20
  function wait(ready, key) {
    while (!ready() && sim.frame < frames) step(1)
    assert.ok(ready(), heroes[type].name + ' 连招超时 ' + key)
  }
  function swing() {
    const count = hits('attack').length
    attack()
    wait(() => hits('attack').length > count, 'A')
    sim.input(h.id, { stop: true })
  }
  function use(key, offset = 0) {
    const i = skillKeys.indexOf(key)
    wait(() => !h._castLock && !h._dash && !h._windup && !h.cd[i], key)
    const aim = type === 6 && key === 'W' ? h : { id: foe.id, x: foe.x + offset, y: foe.y }
    cast(key, 1, aim)
  }
  if (type === 6) {
    use('Q')
    use('Q')
    use('W')
    use('W')
    swing()
    use('E')
    use('E')
    swing()
    if (ultimate) use('R')
  } else if (type === 7) {
    use('Q', 1.2)
    swing()
    use('Q', -heroes[type].skills[3].radius)
    use('W')
    use('E')
    swing()
    assert.equal(h.stars, starLimit)
    if (ultimate) use('R')
  } else {
    // Q creates a moving copy. Spend the first reset and the empowered
    // attack, then centre the field on the target between the two bodies.
    use('Q', 0.4)
    swing()
    use('Q', -1.9)
    if (ultimate) {
      // R unlocks the passive only. Save W for the first dual mark
      // inside the field, which is what actually refreshes Q and W.
      use('R', 1.9)
      use('W')
      use('E')
      wait(() => !h._kiteFlight, 'E')
      use('Q', 1.9)
    }
    use('W')
    if (ultimate) {
      use('E')
      wait(() => !h._kiteFlight, 'E')
      if (holdAttack) wait(() => !h.weaveCd, '交织')
    }
    swing()
    if (holdAttack) {
      use('Q', 1.9)
      use('W')
    }
    assert.equal(events.filter(e => e.kind === 'weave').length, holdAttack ? 3 : ultimate ? 2 : 1)
    assert.equal(events.filter(e => e.kind === 'kite' && e.skill === -1).length, 2)
    if (ultimate) assert.ok(h.kiteField && h.swaps > 0)
  }
  step(frames - sim.frame)
  assert.equal(hits('attack').length, 2)
  assert.ok(sim.frame === frames && damage() && foe.hp)
  return `${damage()} (${Math.round(100 * damage() / foe.maxHp)}%)`
}

console.log('按主分路自动加点，装备不预叠层。暴击固定种子 2624。')
console.log('统计实际伤害和治疗事件，含装备特效，排除自然回复。除指定动作外双方站定。')
for (const stage of [
  { level: 6, slots: 0, label: '无装备' },
  { level: 11, slots: 3, label: '推荐鞋和前两件成装' },
  { level: 18, slots: 6, label: '完整推荐装' },
]) {
  const bare = marksman(stage, false), guarded = marksman(stage, true)
  assert.equal(bare.dealt, guarded.dealt + guarded.absorbed)
  const solo = assassin(stage, [1]), group = assassin(stage, [1, 2, 3]), front = assassin(stage, [3])
  assert.ok(solo > group && group > 0)
  assert.ok(solo > front && front > 0)
  console.log(`\n${stage.level} 级，${stage.label}`)
  console.log('霁锋', fighter(stage))
  console.log('绯羽', `持续普攻玄岳 6 秒，出手 ${bare.attacks} 次，伤害 ${bare.dealt}，秒伤 ${(bare.dealt / 6).toFixed(1)}`)
  console.log('望舒', 'E Q R 全中，伤害及占最大生命比例', mage(stage, 1), mage(stage, 3))
  console.log('玄岳', `开 E 承受同样 6 秒普攻，吸收 ${guarded.absorbed}，实际承伤 ${guarded.dealt}`)
  console.log('青萝', support(stage))
  console.log('烛霄', artisan(stage))
  console.log('沧律', jungler(stage))
  console.log('夜衡', `满印 R 五斩，单独命中绯羽 ${solo}，单独命中玄岳 ${front}，同时命中三人时绯羽承伤 ${group}`)
}

console.log('\n打野对照，起距 4.5 米，双方同级同件数，按各自推荐顺序购买。目标站定，保留护甲、魔抗和装备效果。')
console.log('4 秒内各打一轮技能和两次普攻，从零起手。统计伤害及占目标最大生命比例，包含溢出伤害。')
console.log('无大招和含大招两组，沧律 QQWWAEEA / QQWWAEEAR，夜衡 QAQWEA / QAQWEAR，绫鸢 QAQWA / QAQRWEQWEA。')
const rows = []
const delayed = []
for (const [level, slots] of [[6, 0], [6, 1], [11, 0], [11, 3], [18, 0], [18, 6]]) {
  for (const type of [6, 7, 8]) {
    const run = (target, ult) => rotation({ level, slots }, type, target, ult)
    rows.push({
      等级: level, 件数: slots, 英雄: heroes[type].name,
      无大打绯羽: run(1, false), 含大打绯羽: run(1, true), 无大打玄岳: run(3, false), 含大打玄岳: run(3, true),
    })
  }
  const timed = target => rotation({ level, slots }, 8, target, true, true)
  delayed.push({ 等级: level, 件数: slots, 对绯羽: timed(1), 对玄岳: timed(3) })
}
console.table(rows)
console.log('绫鸢另测 4 秒三次交织。第二次普攻等到阵内被动转好再出手，刷新后接 Q W，仍只普攻两次。')
console.table(delayed)
