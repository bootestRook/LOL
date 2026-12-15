import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { playerMotion } from '../client/player-motion.js'
import { blocked } from '../shared/map.js'

const hero = { x: 60, y: 60, speed: 2.6, hp: 100, r: 0.6 }
const right = { x: 1, y: 0, attack: false }
const left = { x: -1, y: 0, attack: false }

test('a short move cannot visually overshoot its destination while waiting for the next tick', () => {
  for (const fps of [30, 60, 90, 144, 240]) {
    const end = { x: 60.06, y: 60.04 }
    const order = { ...right, moveTo: end }
    let shown = hero
    for (let frame = 1; frame <= Math.ceil(fps / 20); frame++) {
      const next = playerMotion(shown, hero, order, 1 / fps, frame / fps)
      assert.ok(next.x <= end.x && next.x >= shown.x)
      assert.ok(next.y <= end.y && next.y >= shown.y)
      shown = next
    }
    assert.deepEqual(shown, end)
  }
})

test('an automatic chase moves at a uniform screen speed between the host samples', () => {
  for (const extra of [{ cast: { chase: true } }, { priority: 'hero' }]) {
    const order = { x: 0, y: 0, ...extra }
    for (const fps of [30, 60, 90, 144, 240]) {
      let shown = hero
      for (let frame = 1; frame <= fps; frame++) {
        const time = frame / fps
        const tick = Math.floor(time * 20)
        const from = { ...hero, x: hero.x + tick * hero.speed / 20 }
        const to = { ...hero, x: from.x + hero.speed / 20 }
        const pos = playerMotion(shown, to, order, 1 / fps, time - tick / 20, from)
        assert.ok(Math.abs((pos.x - shown.x) * fps - hero.speed) < 1e-7)
        shown = pos
      }
    }
  }
})

test('continuous movement and reversals respond on every render between 20 Hz updates', () => {
  for (const fps of [30, 60, 90, 144, 240]) {
    const me = { ...hero }
    let shown = me, tick = 0
    const direction = (t) => Math.floor(t / 0.223) % 2 ? left : right
    for (let frame = 1; frame <= fps * 3; frame++) {
      const time = frame / fps
      if (time >= (tick + 1) / 20) {
        tick++
        me.x += direction(tick / 20).x * me.speed / 20
      }
      const order = direction(time)
      const pos = playerMotion(shown, me, order, 1 / fps, time - tick / 20)
      const stride = (pos.x - shown.x) * order.x * fps / me.speed
      assert.ok(stride > 0 && stride < 1.6, `${fps} Hz frame ${frame}: ${stride}`)
      assert.ok(Math.abs(pos.x - me.x) <= me.speed * 0.1 + 1e-6)
      shown = pos
    }
  }
})

test('prediction respects terrain, cast movement, control and fresh positions', () => {
  const me = { ...hero, x: 12, y: 89 }
  let pos = me
  for (let tick = 0; tick < 50; tick++) {
    pos = playerMotion(pos, me, right, 0.05, 0.05)
    assert.ok(!blocked(pos.x, pos.y, me.r))
    Object.assign(me, pos)
  }
  assert.ok(me.x < 18)
  assert.ok(playerMotion(hero, { ...hero, castLock: 0.1 }, right, 0.016, 0.014).x > hero.x)
  for (const state of [{ hp: 0 }, { stun: 1 }, { recall: 2 }, { windup: 0.1 }]) {
    const current = { ...hero, ...state }
    assert.equal(playerMotion(pos, current, { ...right, attack: true }, 0.016, 0.016), current)
  }
  assert.equal(playerMotion(null, hero, right, 0.016, 0.014), hero)
  assert.equal(playerMotion(pos, hero, right, 0.016, 0.2), hero)
})
