import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { map } from '../shared/map.js'
import { camps, monsterStats } from '../server/monsters.js'

test('each camp on the map has a complete combat profile and a spawn schedule', () => {
  const types = new Set(map.camps.map(camp => camp.kind))
  assert.deepEqual(new Set(Object.keys(camps)), types)
  for (const type of types) {
    const first = monsterStats(type, 1)
    assert.ok(camps[type].spawn >= 0 && camps[type].respawn > 0)
    assert.ok(first.range > first.r)
    for (const key of ['hp', 'atk', 'armor', 'mr', 'level', 'interval', 'r', 'speed', 'range', 'gold', 'xp']) {
      assert.ok(Number.isFinite(first[key]) && first[key] > 0, type + '.' + key)
    }
    let previous = first
    for (let level = first.level + 1; level <= 18; level++) {
      const next = monsterStats(type, level)
      for (const key of ['hp', 'atk', 'armor', 'mr', 'gold', 'xp']) {
        assert.ok(next[key] >= previous[key], type + '.' + key + ' at ' + level)
      }
      assert.ok(next.hp > previous.hp && next.atk > previous.atk)
      previous = next
    }
  }
})

test('buff camps have complementary defenses and the small camp has the lowest effective health', () => {
  for (const level of [1, 6, 11, 18]) {
    const small = monsterStats('small', level)
    const red = monsterStats('red', level)
    const blue = monsterStats('blue', level)
    assert.ok(red.armor > blue.armor && blue.mr > red.mr)
    assert.ok(red.atk / red.interval > blue.atk / blue.interval)
    assert.ok(small.speed > red.speed && red.speed > blue.speed)
    for (const key of ['armor', 'mr']) {
      const effective = u => u.hp * (1 + u[key] / 100)
      assert.ok(effective(small) < Math.min(effective(red), effective(blue)))
    }
  }
  const late = monsterStats('small', 18)
  assert.equal(late.hp, 2588)
  assert.equal(late.xp, monsterStats('small', 8).xp)
})

test('epics use a level floor, then scale on each respawn with the lobby', () => {
  for (const [type, level, hp, xp] of [['dragon', 4, 3300, 160], ['titan', 6, 5400, 140]]) {
    const initial = monsterStats(type, 1)
    assert.deepEqual([initial.level, initial.hp, initial.xp], [level, hp, xp])
    assert.deepEqual(monsterStats(type, level + 0.49), initial)
    const next = monsterStats(type, level + 0.5)
    assert.equal(next.level, level + 1)
    for (const key of ['hp', 'atk', 'armor', 'mr', 'gold', 'xp']) assert.ok(next[key] > initial[key])
    initial.hp = 0
    assert.equal(monsterStats(type, level).hp, hp)
  }
})
