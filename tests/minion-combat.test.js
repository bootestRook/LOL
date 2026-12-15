import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { cast } from '../server/abilities.js'
import { minionAttack, troops } from '../server/minions.js'
import { waveStats } from '../server/waves.js'
import { map } from '../shared/map.js'

const match = () => new Simulation(Array.from({ length: 10 }, (_, i) => ({ hero: i % 5, bot: false })))
const advance = (sim, frames) => {
  for (let i = 0; i < frames; i++) sim.tick()
}
const physical = (target, amount) => Math.round(amount * 100 / (100 + target.armor))

// Hold the units still so only changes to target priority affect each scan.
function lane() {
  const sim = match()
  const soldier = (team, x) => sim.add({
    team, kind: 'minion', type: 'melee', lane: 1, level: 1, ...waveStats(1).melee, r: 0.4,
    range: 1.28, speed: 0, attackCd: 60, x, y: 75, _path: [{ x, y: 75 }], _step: 0,
  })
  const guard = soldier(0, 75)
  const ally = Object.assign(sim.heroes[0], { x: 74, y: 75 })
  const enemy = Object.assign(sim.heroes[5], { x: 76, y: 75 })
  function scan(delay = 0.25) {
    sim.time += delay
    sim.updateMinion(guard, 0.05)
    return guard.target
  }
  return { sim, soldier, guard, ally, enemy, scan }
}

test('the opening melee and back lines split fire across all three melee opponents in every lane', () => {
  const sim = match()
  const first = new Map()
  while (sim.time < 59) {
    sim.tick()
    for (const e of sim.events) {
      if (e.kind !== 'attack' || first.has(e.src)) continue
      const u = sim.byId.get(e.src)
      if (u._wave !== 1) continue
      const target = sim.byId.get(e.target)
      assert.equal(target.type, 'melee')
      assert.equal(target.lane, u.lane)
      assert.notEqual(target.team, u.team)
      first.set(u.id, target.id)
    }
  }
  assert.equal(first.size, 36)
  const counts = new Map()
  for (const target of first.values()) counts.set(target, (counts.get(target) || 0) + 1)
  assert.deepEqual([...counts.values()], Array(18).fill(2))
})

test('the first wave ignores passers-by until close contact, later waves acquire normally', () => {
  const { guard, enemy, scan } = lane()
  guard._wave = 1
  enemy.x = 78
  assert.equal(scan(), null)
  enemy.x = 76.5
  assert.equal(scan(), enemy.id)
  const later = lane()
  later.enemy.x = 78
  assert.equal(later.scan(), later.enemy.id)
})

test('heroes can block later waves, but not the ghosted opening column or during Ghost', () => {
  for (const [road, seconds] of [[1, 18], [0, 28], [2, 28]]) {
    const { sim, guard, ally } = lane()
    const separate = () => {
      Object.assign(guard, { x: 75, y: 75 })
      Object.assign(ally, { x: 74.8, y: 75 })
      sim.separate(guard)
      sim.separate(ally)
      return Math.hypot(guard.x - ally.x, guard.y - ally.y)
    }
    Object.assign(guard, { _wave: 1, lane: road, _spawnedAt: 15 })
    sim.time = 15 + seconds - 0.05
    assert.ok(separate() < 0.21)
    sim.time = 15 + seconds
    assert.ok(separate() > 0.4)
    guard._wave = 2
    guard._spawnedAt = sim.time
    assert.ok(separate() > 0.4)
    ally.buffs.ghost = 1
    assert.ok(separate() < 0.21)
  }
})

test('retain equal-priority targets, defend heroes before minions, then resume a siege', () => {
  const { sim, guard, ally, enemy, soldier, scan } = lane()
  const near = soldier(1, 77)
  const far = soldier(1, 78)
  const tower = sim.structures.find(s => s.team === 1)
  assert.equal(scan(), near.id)
  far.x = 76.5
  assert.equal(scan(), near.id)
  Object.assign(tower, { x: 79.5, y: 75, locked: false, target: guard.id })
  assert.equal(scan(), tower.id)
  near.target = guard.id
  assert.equal(scan(), near.id)
  far.target = ally.id
  assert.equal(scan(), far.id)
  sim.callForHelp(ally, enemy)
  assert.equal(scan(0), enemy.id)
  assert.equal(scan(1.95), enemy.id)
  assert.equal(scan(0.05), far.id)
  far.hp = near.hp = 0
  assert.equal(scan(0), tower.id)
  tower.x = 77
  sim.callForHelp(ally, enemy)
  assert.equal(scan(), tower.id)
  tower.locked = true
  assert.equal(scan(0), enemy.id)
})

test('help depends on both distances, closest attacker wins and has an independent expiry', () => {
  const { sim, guard, ally, enemy, soldier, scan } = lane()
  const minion = soldier(1, 77)
  const other = Object.assign(sim.heroes[6], { x: 72, y: 75 })
  ally.x = 66.99
  sim.callForHelp(ally, enemy)
  assert.equal(scan(), minion.id)
  ally.x = 67
  other.x = 70.39
  sim.callForHelp(ally, other)
  assert.equal(scan(), minion.id)
  other.x = 72
  sim.callForHelp(ally, enemy)
  assert.equal(scan(0), enemy.id)
  sim.time += 1
  sim.callForHelp(ally, other)
  assert.equal(scan(0), enemy.id)
  assert.equal(scan(1), other.id)
  assert.equal(sim.snapshot(1).units.find(u => u.id === guard.id).target, other.id)
  other.untargetable = true
  assert.equal(scan(0), minion.id)
})

test('farming does not pull a wave and Ignite calls for help once, without refreshing on each tick', () => {
  const { sim, guard, ally, enemy, soldier } = lane()
  const wave = soldier(1, 77)
  sim.input(enemy.id, { attack: true, target: guard.id })
  advance(sim, 10)
  assert.ok(guard.hp < guard.maxHp)
  assert.equal(guard.target, wave.id)
  sim.input(enemy.id, { stop: true })
  enemy.spells = [4, 5]
  assert.ok(cast(sim, enemy, 4, 0, 0, false, ally.id))
  sim.tick()
  assert.equal(guard.target, enemy.id)
  advance(sim, 40)
  assert.ok(ally.buffs.ignite)
  assert.equal(guard.target, wave.id)
})

test('a stalled chase times out and a target leaving the lane cannot drag the wave into jungle', () => {
  const { sim, guard, ally, enemy, scan } = lane()
  enemy.x = 78
  assert.equal(scan(), enemy.id)
  assert.equal(scan(3.95), enemy.id)
  assert.equal(scan(0.05), null)
  assert.equal(scan(), null)
  assert.equal(scan(2), enemy.id)
  Object.assign(enemy, { x: 80, y: 80 })
  ally.ward = { x: 80, y: 80, remaining: 10 }
  assert.ok(sim.visible(guard.team, enemy))
  assert.equal(scan(0), null)
})

test('ranged windup is interruptible but a released bolt survives the shooter and cannot hit a new life', () => {
  for (const newLife of [false, true]) {
    const { sim, guard, enemy } = lane()
    Object.assign(guard, { type: 'ranged', atk: 25, range: 4.8, interval: 1.5, attackCd: 0 })
    enemy.x = 79
    const hp = enemy.hp
    sim.tick()
    sim.stun(guard, 0.25)
    advance(sim, 4)
    assert.equal(guard.attackCd, 0)
    advance(sim, 7)
    const bolt = sim.events.find(e => e.kind === 'attack' && e.src === guard.id)
    assert.equal(bolt.flight, 0.8)
    guard.hp = 0
    if (newLife) enemy._life++
    advance(sim, 15)
    assert.equal(enemy.hp, hp)
    sim.tick()
    const hit = sim.events.find(e => e.kind === 'damage' && e.src === guard.id)
    if (newLife) assert.equal(hit, undefined)
    else assert.equal(hit.value, physical(enemy, 15))
  }
})

test('soldiers use current health on impact against other soldiers and siege multipliers against structures', () => {
  function hit(type, kind) {
    const source = { ...troops[type], type, x: 0, y: 0, attackCd: 0, atk: 100 }
    const target = { kind, x: 1, y: 0, hp: 1000 }
    let damage, impact
    const sim = {
      time: 0,
      emitAttack() {},
      after(delay, hit) { impact = hit },
      damage(u, v, amount) { damage = amount },
    }
    minionAttack(sim, source, target)
    sim.time = source._releaseAt
    if (!source.projectileSpeed) target.hp = 400
    minionAttack(sim, source, target)
    if (source.projectileSpeed) {
      target.hp = 400
      impact()
    }
    return damage
  }
  for (const [type, bonus] of [['melee', 8], ['ranged', 14], ['cannon', 20], ['super', 0]]) {
    assert.equal(hit(type, 'minion'), 100 + bonus)
    assert.equal(hit(type, 'hero'), 60)
    assert.equal(hit(type, 'tower'), type === 'cannon' ? 84 : 60)
    assert.equal(hit(type, 'inhibitor'), type === 'super' ? 25 : 60)
    assert.equal(hit(type, 'core'), type === 'super' ? 25 : 60)
  }
})

test('tower shots leave a last-hit window after two melee or one caster hit, prioritizing fresh siege targets', () => {
  const sim = match()
  const tower = sim.structures.find(s => s.team === 0 && s.tier === 1)
  const spawn = (type, dx) => sim.add({
    kind: 'minion', team: 1, type, ...waveStats(3)[type], x: tower.x + dx, y: tower.y, r: 0.4, stun: 10,
  })
  const fire = (target) => {
    const hp = target.hp
    tower.attackCd = 0
    sim.tick()
    const shot = sim.snapshot(target.team).events.find(e => e.kind === 'attack' && e.src === tower.id)
    assert.equal(shot.target, target.id)
    assert.ok(shot.flight > 0)
    advance(sim, shot.flight * 20 - 1)
    assert.equal(target.hp, hp)
    sim.tick()
    const hit = sim.events.find(e => e.kind === 'damage' && e.src === tower.id)
    assert.equal(hit.target, target.id)
    assert.equal(hit.value, hp - target.hp)
  }
  const caster = spawn('ranged', 2)
  const melee = spawn('melee', 4)
  fire(melee)
  const cannon = spawn('cannon', 6)
  fire(melee)
  assert.equal(melee.hp, 47)
  fire(melee)
  assert.equal(melee.hp, 0)
  fire(cannon)
  assert.equal(cannon.hp, 722)
  cannon.hp = 0
  fire(caster)
  assert.equal(caster.hp, 85)
  fire(caster)
  assert.equal(caster.hp, 0)
})

test('trading places under a tower preserves the existing hero lock and ramp', () => {
  const sim = match()
  const tower = sim.structures.find(s => s.team === 0 && s.tier === 1)
  const first = Object.assign(sim.heroes[5], { x: tower.x + 3, y: tower.y })
  const other = Object.assign(sim.heroes[6], { x: tower.x + 5, y: tower.y })
  sim.tick()
  const shot = sim.events.find(e => e.kind === 'attack' && e.src === tower.id)
  assert.equal(shot.target, first.id)
  assert.equal(first.hp, first.maxHp)
  first.x = tower.x + 6
  other.x = tower.x + 3
  advance(sim, shot.flight * 20)
  const hit = sim.events.find(e => e.kind === 'damage' && e.src === tower.id)
  assert.equal(hit.x, first.x)
  assert.equal(hit.value, physical(first, tower.atk * (1 + 0.05 / 800)))
  advance(sim, tower.interval * 20)
  assert.equal(tower.target, first.id)
  const second = sim.events.find(e => e.kind === 'damage' && e.src === tower.id)
  assert.equal(second.target, first.id)
  assert.equal(second.value, physical(first, tower.atk * 1.25 * (1 + (0.05 + tower.interval) / 800)))
  assert.equal(other.hp, other.maxHp)
})

test('a launched tower shot stays with the original life even if the tower changes targets or falls', () => {
  for (const newLife of [false, true]) {
    const sim = match()
    const tower = sim.structures.find(s => s.team === 0 && s.lane === 1 && s.tier === 1)
    const first = Object.assign(sim.heroes[5], { x: tower.x + 6, y: tower.y })
    const other = Object.assign(sim.heroes[6], { x: tower.x + 8, y: tower.y })
    sim.tick()
    const shot = sim.events.find(e => e.kind === 'attack' && e.src === tower.id)
    first.x = tower.x + 10
    sim.tick()
    assert.equal(tower.target, other.id)
    tower.hp = 0
    if (newLife) first._life++
    advance(sim, shot.flight * 20 - 1)
    const hit = sim.events.find(e => e.kind === 'damage' && e.src === tower.id)
    if (newLife) assert.equal(hit, undefined)
    else {
      assert.equal(hit.target, first.id)
      assert.equal(hit.value, physical(first, tower.atk * (1 + 0.05 / 800)))
      assert.equal(hit.team, tower.team)
    }
    assert.equal(other.hp, other.maxHp)
  }
})

test('both base guards attack siege minions and the core itself never fires', () => {
  for (const team of [0, 1]) {
    const sim = match()
    const guards = sim.structures.filter(s => s.team === team && s.tier === 4)
    assert.equal(guards.length, 2)
    const unit = sim.add({
      kind: 'minion', type: 'cannon', team: 1 - team, hp: 1000, r: 0.5, stun: 1,
      x: (guards[0].x + guards[1].x) / 2, y: (guards[0].y + guards[1].y) / 2,
    })
    sim.tick()
    const shots = sim.events.filter(e => e.kind === 'attack' && e.target === unit.id)
    assert.deepEqual(shots.map(e => e.src), guards.map(t => t.id))
    assert.equal(sim.cores[team].target, null)
    advance(sim, shots[0].flight * 20)
    assert.equal(unit.hp, 840)
  }
})

test('a normal wave can finish the exposed inhibitor on each road', () => {
  for (const team of [0, 1]) for (const lane of [0, 1, 2]) {
    const sim = new Simulation([])
    const towers = sim.structures.filter(t => t.kind === 'tower' && t.team !== team && t.lane === lane)
    const inhibitor = sim.inhibitors.find(t => t.team !== team && t.lane === lane)
    for (const t of towers) t.hp = 0
    inhibitor.hp = 1
    sim.spawnWave()
    const lead = sim.units.find(m => m.team === team && m.kind === 'minion' && m.lane === lane)
    assert.equal(lead.type, 'melee')
    const tower = towers.find(t => t.tier === 3)
    const start = lead._path.findIndex(p => Math.hypot(p.x - tower.x, p.y - tower.y) < 3)
    Object.assign(lead, lead._path[start], { _step: start + 1 })
    for (let i = 0; i < 80 && inhibitor.hp; i++) sim.tick()
    assert.ok(sim.events.some(e => e.kind === 'tower' && e.src === lead.id && e.target === inhibitor.id))
  }
})

test('a super minion from any breached lane can finish either or both guards and then the core', () => {
  for (const team of [0, 1]) for (const [lane, road] of map.wavePaths.entries()) {
    const path = team ? road.slice().reverse() : road
    for (const destroyed of [null, 0, 1]) {
      const sim = new Simulation([])
      const defenders = sim.structures.filter(t => t.team !== team)
      const inhibitor = defenders.find(t => t.lane === lane && t.kind === 'inhibitor')
      const core = sim.cores[1 - team]
      const toCore = p => Math.hypot(p.x - core.x, p.y - core.y)
      const next = path.findIndex(p => toCore(p) < toCore(inhibitor))
      const guards = defenders.filter(t => t.tier === 4)
      for (const t of defenders) {
        if (t.lane === lane) t.hp = 0
        if (t.tier === 4 || t.kind === 'core') t.hp = 1
      }
      if (destroyed !== null) guards[destroyed].hp = 0
      sim.add({
        x: inhibitor.x, y: inhibitor.y, ...troops.super, team, lane, type: 'super', kind: 'minion',
        hp: 1600, atk: 100, speed: 2.8, _path: path, _step: next,
      })
      const order = []
      for (let i = 0; i < 280 && sim.winner === null; i++) {
        sim.tick()
        for (const e of sim.events) if (e.kind === 'tower') order.push(e.targetKind)
      }
      const expected = destroyed === null ? ['tower', 'tower', 'core'] : ['tower', 'core']
      assert.deepEqual(order, expected, `team ${team}, lane ${lane}, fallen guard ${destroyed}`)
      assert.equal(sim.winner, team)
    }
  }
})

test('isolated units see incoming lane and base tower shots even at the edge of vision', () => {
  for (const tier of [1, 4]) {
    const sim = match()
    const source = sim.structures.find(s => s.team === 0 && s.tier === tier)
    const angle = tier === 4 ? Math.PI * 0.75 : 0
    const unit = sim.add({
      kind: 'minion', type: 'super', team: 1, ...waveStats(1).super, r: 0.64, stun: 1,
      x: source.x + Math.cos(angle) * (source.range + 0.6),
      y: source.y + Math.sin(angle) * (source.range + 0.6),
    })
    sim.tick()
    assert.ok(!sim.inSight(unit.team, source))
    const shot = sim.snapshot(unit.team).events.find(e => e.kind === 'attack' && e.src === source.id)
    assert.equal(shot.target, unit.id)
    assert.equal(unit.hp, unit.maxHp)
    advance(sim, shot.flight * 20)
    assert.equal(unit.maxHp - unit.hp, 112)
  }
})
