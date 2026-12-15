import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { actionProgress, animate, contact } from '../client/models/motion.js'
import { heroes } from '../shared/data.js'

// Use the shipped skeleton and its bind angles without decoding textures.
const glb = readFileSync(new URL('../public/heroes/6.glb', import.meta.url))
const { asset, scenes, nodes } = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
for (const node of nodes) {
  delete node.mesh
  delete node.skin
}
const { scene } = await new GLTFLoader().parseAsync({ asset, scenes, nodes })
const { speed, skills } = heroes[6]

function fighter() {
  const model = scene.clone()
  new Group().add(model)
  const move = animate(model, { update() {} }, 6, 0)
  const update = (time, dt, state) => move(time, dt, {
    moving: false, attack: 1, skill: -1, hit: 0, unit: { speed }, ...state,
  })
  update(0, 0)
  return { update, point: name => model.getObjectByName(name).getWorldPosition(new Vector3()) }
}

test('the first planted step stays over the same spot regardless of idle time', () => {
  for (const fps of [30, 60, 120, 240]) for (const idle of [0, .2, .5, .9]) {
    const { update, point } = fighter()
    for (let i = 1; i <= idle * fps; i++) update(i / fps, 1 / fps)
    const planted = point('LeftFoot')
    for (let i = 1; i <= .1 * fps; i++) {
      update(idle + i / fps, 1 / fps, { moving: true })
      const foot = point('LeftFoot')
      assert.ok(Math.abs(foot.z + speed * i / fps - planted.z) < .035)
    }
  }
})

test('switching targets before release winds up again without consuming the next kick', () => {
  const { update, point } = fighter()
  const windup = (time, attack, target) => update(time, .02, {
    attack, attackDistance: 2.4, unit: { speed, target, windup: .2 * (1 - attack / contact) },
  })
  windup(.18, .34, 1)
  assert.ok(point('RightGrip').z > 1.4)
  for (let i = 1; i <= 4; i++) windup(.18 + i * .02, contact * i / 10, 2)
  assert.ok(point('RightGrip').z < .3)
  update(.38, .02, { attack: contact })
  assert.ok(point('RightGrip').z > 1.4)
})

test('a cancelled kick brings the foot down at the same rate across refresh rates', () => {
  const heights = [30, 60, 120, 240].map(fps => {
    const { update, point } = fighter()
    update(.2, .02, { attack: contact })
    update(.41, .02, { attack: .97 })
    update(.45, .02)
    update(.6, .02, { attack: .34, attackDistance: 2.4, unit: { speed, windup: .01 } })
    assert.ok(point('LeftFoot').y > 1)
    for (let i = 1; i <= fps / 30; i++) update(.6 + i / fps, 1 / fps, { moving: true })
    return point('LeftFoot').y
  })
  assert.ok(Math.max(...heights) - Math.min(...heights) < .01)
  assert.ok(heights[0] > .5 && heights[0] < 1)
})

test('moving during recovery speeds up the remaining motion without a phase jump', () => {
  const motion = { released: true, start: 1, duration: .22 }
  const before = actionProgress(motion, 1.11, {}, false)
  assert.equal(actionProgress(motion, 1.11, {}, true), before)
  assert.equal(actionProgress(motion, 1.19, {}, true), 1)
})

test('the flying heel meets short and extended dashes on impact and recovers after it', () => {
  for (const [distance, impact] of [[2, .05], [4, .15], [10, .45], [10, .6]]) {
    const { update, point } = fighter()
    const unit = { type: 6, speed, dashing: true }
    const motion = { skill: 0, second: true, start: 1, duration: distance / (skills[0].recast.dashSpeed + speed) }
    const fps = 240
    // Recast while the palm is still extended from Q1.
    update(1 - 1 / fps, 1 / fps, { skill: 0, attack: .44 })
    for (let i = 0; i < impact * fps; i++) {
      const t = 1 + i / fps
      const attack = actionProgress(motion, t, unit, false)
      assert.ok(attack <= contact)
      update(t, 1 / fps, { skill: 0, second: true, attack, unit })
    }
    unit.dashing = false
    assert.equal(actionProgress(motion, 1 + impact, unit, false), 1, 'interrupted before a hit')
    Object.assign(motion, { start: 1 + impact, released: true, duration: .17 })
    const attack = actionProgress(motion, motion.start, unit, false)
    assert.equal(attack, contact)
    update(motion.start, 1 / fps, { skill: 0, second: true, attack, unit })
    assert.ok(point('RightFoot').z > 1)
    assert.equal(actionProgress(motion, motion.start + .18, unit, false), 1)
  }
})
