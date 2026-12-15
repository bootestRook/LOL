import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/simulation.js'
import { brushAt } from '../shared/map.js'
import { brushReveal } from '../shared/vision.js'

function match() {
  const sim = new Simulation(Array.from({ length: 10 }, (_, id) => ({ hero: id % 5, bot: false })))
  const archer = Object.assign(sim.heroes[1], { x: 59, y: 55 })
  const enemy = Object.assign(sim.heroes[6], { x: 55, y: 54 })
  return { sim, archer, enemy }
}

function launch(sim, source, target) {
  sim.input(source.id, { attack: true, target: target.id })
  for (let i = 0; i < 8; i++) {
    sim.tick()
    const shot = sim.events.find((e) => e.kind === 'attack' && e.src === source.id)
    if (shot) {
      sim.input(source.id, { stop: true })
      return shot
    }
  }
  assert.fail('Expected a basic attack to leave the bow')
}

test('the brush edge blocks adjacent observers and wards, but not same-brush allies or towers', () => {
  const { sim, archer, enemy } = match()
  Object.assign(archer, { x: 56.8, y: 55.2 })
  Object.assign(enemy, { x: 56, y: 55.2 })
  assert.equal(brushAt(archer.x, archer.y), -1)
  assert.notEqual(brushAt(enemy.x, enemy.y), -1)
  archer.ward = { id: archer.id, x: archer.x, y: archer.y, remaining: 30 }
  assert.equal(sim.visible(0, enemy), false)
  assert.equal(sim.visible(1, archer), true)
  const ally = Object.assign(sim.heroes[0], { x: 53, y: 56 })
  assert.equal(sim.visible(0, enemy), true)
  ally.hp = 0
  assert.equal(sim.visible(0, enemy), false)
  const tower = Object.assign(sim.structures[0], { x: 63, y: 55 })
  assert.equal(sim.visible(0, enemy), true)
  tower.hp = 0
  assert.equal(sim.visible(0, enemy), false)
})

test('a shot from brush opens only the release area to the victim team for two seconds', () => {
  const { sim, archer, enemy } = match()
  const nearby = Object.assign(sim.heroes[7], { x: 54, y: 55 })
  const shot = launch(sim, enemy, archer)
  const area = { x: shot.x, y: shot.y, brush: brushAt(shot.x, shot.y) }
  assert.deepEqual(sim.snapshot(0).reveals, [area])
  assert.deepEqual(sim.snapshot(1).reveals, [])
  assert.equal(sim.visible(0, nearby), true)
  Object.assign(enemy, { x: 52.5, y: 56.5 })
  assert.equal(brushAt(enemy.x, enemy.y), area.brush)
  assert.equal(sim.visible(0, enemy), false)
  for (let i = 1; i < brushReveal.duration * 20; i++) sim.tick()
  assert.equal(sim.visible(0, nearby), true)
  sim.tick()
  assert.equal(sim.visible(0, nearby), false)
  assert.deepEqual(sim.snapshot(0).reveals, [])
})

test('a shot released in the open still lands in brush without disclosing its new impact point', () => {
  for (const lethal of [false, true]) {
    const { sim, archer, enemy } = match()
    Object.assign(enemy, { x: 56.7, y: 55.2 })
    if (lethal) enemy.hp = 1
    const hp = enemy.hp
    const shot = launch(sim, archer, enemy)
    Object.assign(enemy, { x: 56, y: 55.2 })
    for (let i = 0; i < shot.flight * 20; i++) sim.tick()
    assert.equal(enemy.hp, Math.max(0, hp - archer.atk))
    const snap = sim.snapshot(0)
    assert.equal(snap.units[enemy.id].hidden, true)
    assert.ok(!snap.events.some((e) => e.kind === 'damage' || e.kind === 'death'))
    assert.ok(sim.snapshot(1).events.some((e) => e.kind === 'damage' && e.target === enemy.id))
    if (lethal) {
      const kill = snap.events.find((e) => e.kind === 'kill')
      assert.deepEqual([kill.src, kill.target, kill.x, kill.y], [archer.id, enemy.id, -1, -1])
    }
  }
})

test('firing outdoors before retreating into brush does not expose the new position', () => {
  const { sim, archer, enemy } = match()
  Object.assign(enemy, { x: 56.7, y: 55.2 })
  launch(sim, enemy, archer)
  Object.assign(enemy, { x: 56, y: 55.2 })
  sim.tick()
  assert.equal(sim.visible(0, enemy), false)
  assert.deepEqual(sim.snapshot(0).reveals, [])
})

test('untargeted casts and healing in brush do not expose the caster or the recipient', () => {
  const { sim, archer, enemy } = match()
  enemy.hp -= 100
  sim.input(enemy.id, { learn: 0, cast: { skill: 0, ground: { x: archer.x, y: archer.y } } })
  sim.tick()
  sim.heal(enemy, enemy, 20)
  const victimView = sim.snapshot(0)
  assert.ok(victimView.units[enemy.id].hidden)
  assert.ok(!victimView.events.some((e) => e.src === enemy.id))
  assert.deepEqual(victimView.reveals, [])
  for (let i = 0; i < 3; i++) sim.tick()
  assert.ok(archer.hp < archer.maxHp)
  assert.ok(sim.snapshot(0).events.some((e) => e.kind === 'damage' && e.target === archer.id))
  assert.ok(!sim.visible(0, enemy))
})

test('an explicit chase stops on loss of sight without persisting a movement vector', () => {
  const { sim, enemy } = match()
  const fighter = Object.assign(sim.heroes[0], { x: 62, y: 55 })
  Object.assign(enemy, { x: 56.7, y: 55.2 })
  sim.input(fighter.id, { x: -1, y: 0, attack: true, target: enemy.id })
  sim.tick()
  assert.ok(fighter.x < 62)
  const position = fighter.x
  Object.assign(enemy, { x: 56, y: 55.2 })
  sim.tick()
  sim.tick()
  assert.equal(fighter.x, position)
  assert.equal(fighter.target, null)
})

test('blind line hits apply their effect without replacing the public endpoint with a hidden unit', () => {
  const { sim, enemy } = match()
  const mage = Object.assign(sim.heroes[2], { x: 60, y: 54 })
  sim.input(mage.id, { learn: 1, cast: { skill: 1, x: -1, y: 0 } })
  sim.tick()
  const cast = sim.snapshot(0).events.find((e) => e.kind === 'cast')
  assert.equal(cast.tx, 50)
  for (let i = 0; i < 4; i++) sim.tick()
  assert.ok(enemy.stun > 0)
  assert.equal(sim.visible(0, enemy), false)
  assert.ok(!sim.snapshot(0).events.some((e) => e.kind === 'damage'))
})

test('an observed monster cannot expose a hidden hero with its attack endpoint', () => {
  const { sim, enemy } = match()
  const monster = sim.units.find((u) => u.kind === 'monster')
  Object.assign(monster, { x: 56.8, y: 55.2 })
  Object.assign(enemy, { x: 56, y: 55.2 })
  assert.ok(sim.visible(0, monster) && !sim.visible(0, enemy))
  sim.attack(monster, enemy)
  assert.ok(sim.snapshot(1).events.some((e) => e.kind === 'attack' && e.target === enemy.id))
  assert.ok(!sim.snapshot(0).events.some((e) => e.target === enemy.id))
})
