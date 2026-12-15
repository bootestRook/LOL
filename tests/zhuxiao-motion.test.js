import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Group, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { animate, contact } from '../client/models/motion.js'
import { createRelic } from '../client/relics.js'
import { castTime, heroes } from '../shared/data.js'

// Measure the actual grips after IK without loading the texture atlas.
const glb = readFileSync(new URL('../public/heroes/5.glb', import.meta.url))
const { asset, scenes, nodes } = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)))
for (const node of nodes) {
  delete node.mesh
  delete node.skin
}
const { scene } = await new GLTFLoader().parseAsync({ asset, scenes, nodes })

function artisan(team = 0) {
  const model = scene.clone()
  const relic = createRelic(5)
  new Group().add(model, relic.root)
  const move = animate(model, relic, 5, team)
  const unit = { type: 5, speed: heroes[5].speed, burnCd: 0 }
  function frame(time, skill, attack, moving = false, dt = 1 / 60) {
    move(time, dt, { skill, attack, moving, unit, hit: 0 })
  }
  const point = name => model.getObjectByName(name).getWorldPosition(new Vector3())
  const grip = side => point(side + 'Grip')
  const tip = () => relic.root.localToWorld(new Vector3(-.28, .14, 1.47))
  frame(0, -1, 1)
  return { frame, point, grip, tip, unit, glow: relic.root.children.find(n => n.isSprite) }
}

test('Q steadies the casting palm on the shot line, recoils after release and returns to guard', () => {
  for (const team of [0, 1]) for (const fps of [60, 120]) {
    const { frame, grip } = artisan(team)
    const release = castTime(5, 0)
    const rest = grip('Left')
    for (let i = 0; i <= fps / 2; i++) {
      const t = i / fps
      frame(t, 0, t / release * contact, t < .08, 1 / fps)
      const palm = grip('Left')
      if (t >= .16 && t <= release) {
        assert.ok(Math.abs(palm.x) < .09 && palm.z > 1 && Math.abs(palm.y - 1.7) < .12)
      }
      if (t === release + .1) assert.ok(palm.z < .75 && palm.y > 1.9)
    }
    assert.ok(grip('Left').distanceTo(rest) < .1)
  }
})

test('moving E sets the lamp early while the blade stays in its running guard', () => {
  const { frame, grip, tip } = artisan()
  for (let i = 0; i < 30; i++) frame(i / 60, -1, 1, true)
  const guard = tip()
  for (let i = 0; i <= 15; i++) {
    const t = i / 60
    frame(.5 + t, 1, t / castTime(5, 1) * contact, true)
    assert.ok(tip().distanceTo(guard) < .65)
    if (i === 6) assert.ok(grip('Left').y < 1.4 && grip('Left').z > .8)
  }
})

test('W draws the free hand to the chest while R lifts the wheel overhead', () => {
  const { frame, grip, tip } = artisan()
  frame(castTime(5, 3), 3, contact)
  const palm = grip('Left')
  assert.ok(Math.abs(palm.x) < .12 && palm.z < .56 && palm.y > 1.65)
  frame(.7, -1, 1, false, .06)
  frame(1, 2, contact)
  assert.ok(grip('Right').y > 2.3 && tip().y > 3.6)
})

test('burn contact keeps the committed step while the last glint dies away', () => {
  const { frame, unit, glow, tip } = artisan()
  frame(.18, -1, contact * .9)
  unit.burnCd = 15
  frame(.2, -1, contact)
  assert.ok(glow.visible && tip().z > 2.4 && Math.abs(tip().x) < .22)
  for (let i = 1; i <= 6; i++) frame(.2 + i / 60, -1, contact + i * .04)
  assert.equal(glow.visible, false)
  unit.burnCd = 0
  frame(.32, -1, .65)
  assert.equal(glow.visible, true)
})

test('moving out of a charged attack blends the planted foot back into a stride', () => {
  const { frame, point } = artisan()
  frame(.15, -1, contact * .75)
  const planted = point('LeftFoot')
  frame(.15 + 1 / 60, -1, 1, true)
  assert.ok(planted.distanceTo(point('LeftFoot')) < .14)
  for (let i = 2; i <= 4; i++) frame(.15 + i / 60, -1, 1, true)
  assert.ok(planted.distanceTo(point('LeftFoot')) > .4)
})
