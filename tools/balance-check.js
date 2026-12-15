import './testing/guard.js'
// Run with npm test -- tools/balance-check.js. Use actual 20 Hz orders, combat and regeneration.
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { waveStats } from '../server/waves.js'
import { heroes, manaCost, skillKeys } from '../shared/data.js'
import { map, pathfind } from '../shared/map.js'
import { inside } from '../shared/aim.js'

function match(seats) {
  const sim = new Simulation(seats)
  sim.nextWave = Infinity
  return sim
}

const attack = target => ({ attack: true, target: target.id })
const cast = (skill, target) => ({ skill, target: target.id, ground: { x: target.x, y: target.y } })
const seconds = (sim, start) => Number((sim.time - start).toFixed(2))
const health = h => Math.round(h.hp / h.maxHp * 100) + '%'

function duel(hero, trade) {
  const sim = match([{ hero }, null, null, null, null, { hero: 0 }])
  const [h, target] = sim.heroes
  const q = heroes[hero].skills[0]
  // A full-length dash should finish within striking distance too.
  const gap = trade && q.mode === 'dash' ? q.range - 2 : 2
  Object.assign(h, { x: 75 - gap, y: 75 })
  Object.assign(target, { x: 75, y: 75 })
  const puppetTrade = trade && hero === 9
  sim.input(h.id, { ...(puppetTrade ? {} : attack(target)), learn: 0, cast: trade ? cast(0, target) : undefined })
  let swings = 0, damage = 0, first = 0, casts = 0
  while (target.hp && sim.time < (trade ? 4 : 60)) {
    sim.tick()
    for (const e of sim.events) {
      if (e.src !== h.id && !(puppetTrade && e.src === h.puppetId)) continue
      if (e.kind === 'cast') {
        casts++
        // 绛离 transfers control on Q. An attack issued before the transfer belongs to the body.
        if (puppetTrade) sim.input(h.id, attack(target))
      }
      if (e.kind === 'attack') {
        if (puppetTrade) assert.equal(e.src, h.puppetId)
        swings++
        if (trade) sim.input(h.id, { stop: true })
      }
      if (e.kind === 'damage' && e.target === target.id) {
        first ||= e.value
        damage += e.value
      }
    }
  }
  if (trade) {
    assert.equal(casts, 1)
    assert.equal(swings, 1)
    return damage
  }
  assert.equal(target.hp, 0)
  return { 首击: first, 击杀普攻次数: swings, 击杀秒数: sim.time }
}

function lastHit(type, shots) {
  const sim = match([{ hero: 1 }])
  const [h] = sim.heroes
  const tower = sim.structures.find(s => s.team === h.team && s.lane === 1 && s.tier === 1)
  const m = sim.add({
    kind: 'minion', type, level: 1, team: 1, ...waveStats(3)[type],
    x: tower.x + 4, y: tower.y, r: 0.4, stun: 10,
  })
  Object.assign(h, { x: m.x, y: m.y + 3 })
  let hp
  while (sim.time < 10) {
    sim.tick()
    for (const e of sim.events) {
      if (e.kind !== 'damage' || e.target !== m.id) continue
      if (e.src === tower.id && --shots === 0) {
        hp = m.hp
        sim.input(h.id, attack(m))
      }
      if (e.src === h.id) {
        const kill = sim.events.find(event => event.kind === 'death' && event.target === m.id)
        return { 兵种: type, 塔后余血: hp, 普攻后余血: m.hp, 补刀数: h.cs, 补刀金币: kill?.gold ?? 0 }
      }
    }
  }
  throw new Error(type + ' 塔下补刀未完成')
}

function party(size, level, hero = 6) {
  const seats = [{ hero, lane: 1, spells: [0, 6] }, { hero: 1 }, { hero: 2 }, { hero: 3 }, { hero: 4 }]
  const sim = match(seats.slice(0, size))
  sim.input(0, { buy: 1101 })
  for (const h of sim.heroes) {
    sim.input(h.id, { autoLearn: true })
    while (h.level < level) sim.gainXp(h, h.nextXp)
  }
  sim.tick()
  assert.ok(sim.heroes[0].items.includes(1101))
  return sim
}

function jungleCast(h, target) {
  if (h._swing || h._windup || h._dash) return
  const ready = i => h.ranks[i] && !h.cd[i] && h.mana >= manaCost(h, i)
  // Keep the original two-part Q and first E baseline for camps and bosses.
  if (h.type === 6) {
    if (ready(0)) return cast(0, target)
    if (ready(1) && !h.recast[1]) return cast(1, target)
    return
  }
  if (h.type === 7) {
    // Cross the camp on each dash, landing within basic attack range.
    const through = { x: target.x + (h.x > target.x ? -1.2 : 1.2), y: target.y }
    if (ready(3)) return cast(3, target)
    if (ready(1) && h.attackCd) return cast(1, target)
    if (ready(0) && (h.returning || !target.stun)) return cast(0, through)
    return
  }
  // Q and W summon the copy themselves. Consume each empowered basic
  // before the next Q and weave W into the attack recovery.
  if (h._castLock) return
  if (ready(0) && !h.kiteEmpower) return cast(0, target)
  if (ready(3) && h.attackCd) return cast(3, target)
}

function fight(sim, target) {
  const start = sim.time
  const [jungler] = sim.heroes
  for (const h of sim.heroes) sim.input(h.id, attack(target))
  let smites = 0, skills = ''
  while (target.hp && !sim.heroes.some(h => h.d)) {
    if (sim.time - start >= 90) {
      console.error(heroes[jungler.type].name, target.type, '目标脱战或超时')
      process.exitCode = 1
      break
    }
    if (!jungler.cd[5] && target.type !== 'small') sim.input(0, { cast: cast(5, target) })
    const order = jungleCast(jungler, target)
    if (order) sim.input(0, { cast: order })
    sim.tick()
    for (const e of sim.events) {
      if (e.kind !== 'cast' || e.src !== jungler.id) continue
      if (e.spell === 'smite') smites++
      else skills += skillKeys[e.skill]
    }
  }
  return { 耗时秒: seconds(sim, start), 技能: skills, 惩戒次数: smites, 打野余血: health(jungler) }
}

function clearJungle(type) {
  const sim = party(1, 1, type)
  const [h] = sim.heroes
  const camps = sim.units.filter(u => u.kind === 'monster' && u.x < u.y).sort((a, b) => a.y - b.y)
  assert.equal(camps.length, 6)
  Object.assign(h, { x: camps[0].x + 2, y: camps[0].y })
  const start = sim.time
  const results = []
  for (const target of camps) {
    const from = sim.time
    for (const point of pathfind(h, target)) {
      sim.input(h.id, { attack: false, x: point.x - h.x, y: point.y - h.y, moveTo: point })
      while (!inside(target, h, h.range) && Math.hypot(point.x - h.x, point.y - h.y) > 0.05) {
        assert.ok(sim.time - from < 30, '转场寻路超时')
        sim.tick()
      }
    }
    sim.input(h.id, { stop: true })
    const travel = seconds(sim, from)
    const result = fight(sim, target)
    results.push({ 英雄: heroes[type].name, 营地: target.type, 转场秒: travel, ...result,
      等级: h.level, 总秒数: seconds(sim, start), 目标余血: health(target) })
    if (target.hp) {
      if (h.d) console.error(heroes[type].name, '清野阵亡')
      process.exitCode = 1
      break
    }
  }
  return results
}

function objective(kind, size, level) {
  const sim = party(size, level)
  sim.spawnMonster(map.camps.find(c => c.kind === kind))
  const target = sim.units.at(-1)
  for (const h of sim.heroes) {
    const angle = 2 * Math.PI * h.id / 5
    const dist = heroes[h.type].projectileSpeed ? 5.5 : 3
    Object.assign(h, { x: target.x + dist * Math.cos(angle), y: target.y + dist * Math.sin(angle) })
  }
  const result = fight(sim, target)
  return { 目标: kind, 等级: target.level, 人数: size, 生命: target.maxHp, ...result, 目标余血: health(target) }
}

console.log('一级裸装对静止的霁锋。换血为首段 Q 加一次普攻，绛离由木偶普攻，累计 4 秒伤害含被动。首击与击杀时间取本体连续普攻场景。')
console.table(heroes.map(({ name }, i) => ({ 英雄: name, 换血: duel(i, true), ...duel(i, false) })))
console.log('第三波单兵静止，近战、远程、炮车分别承受外塔 2、1、7 击后，一级裸装绯羽补一次普攻。')
console.table([lastHit('melee', 2), lastHit('ranged', 1), lastHit('cannon', 7)])
console.log('各自购买 1101，自动加点，普攻间穿插技能。沧律沿用两段 Q 和首段 E。惩戒留给增益和史诗目标。蓝方从北向南，首营开打计时。')
console.table([6, 7, 8].flatMap(clearJungle))
console.log('史诗目标单独刷新，双方同级。依次加入裸装绯羽、望舒、玄岳、青萝，队友仅普攻。击杀或首人阵亡时结束。')
console.table([objective('dragon', 1, 6), objective('dragon', 3, 6), objective('titan', 5, 9)])
