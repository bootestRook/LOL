import test from 'node:test'
import assert from 'node:assert/strict'
import { createCamera, panInput, wheelZoom } from '../client/camera.js'

const me = { x: 60, y: 60 }
const speeds = { keySpeed: 50, mouseSpeed: 75 }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`)
const pan = (keys, cursor, settings = speeds) => panInput(new Set(keys), cursor, 1600, 900, settings)
const right = pan(['ArrowRight'])

function view(options = {}, team = 0) {
  const settings = { zoom: 1, ...options }
  const camera = createCamera(team, settings, false)
  camera.resize(1600, 900)
  camera.update(0, 0, me)
  return camera
}

test('ground projection round-trips after resizing, zooming and moving', () => {
  const c = view({ zoom: wheelZoom(1, -100, 0) })
  c.resize(840, 1080)
  c.jump({ x: 23, y: 75 })
  c.update(1, 1 / 60, me, null, right)
  for (const [x, y] of [[0, 0], [420, 540], [840, 1080], [120, 776]]) {
    const ground = c.world(x, y)
    const pixel = c.project(ground.x, ground.y)
    near(pixel.x, x)
    near(pixel.y, y)
  }
})

test('edge speed ramps up, ignores the minimap and yields to arrow keys', () => {
  const edge = { x: 1599, y: 450 }
  const full = pan([], edge)
  const partial = pan([], { x: 1589, y: 450 })
  assert.ok(full.x > partial.x && partial.x > 0)
  assert.equal(pan([], { x: 800, y: 450 }), null)
  assert.equal(pan([], { ...edge, map: true }), null)
  assert.deepEqual(pan(['ArrowUp'], edge), pan(['ArrowUp']))
  assert.equal(pan([], edge, { ...speeds, mouseSpeed: 0 }), null)
  assert.equal(pan(['ArrowUp'], edge, { ...speeds, keySpeed: 0 }), null)
})

test('pan covers the same screen distance at different zooms, frame rates and directions', () => {
  const down = pan(['ArrowDown'])
  const diagonal = pan(['ArrowDown', 'ArrowRight'])
  for (const smoothCamera of [false, true]) {
    let expected
    for (const fps of [30, 60, 144]) {
      for (const zoom of [0.58, 1, 1.24]) {
        for (const direction of [right, down, diagonal]) {
          const c = view({ zoom, smoothCamera })
          // Average reciprocal distances on either side to cancel perspective at the centre.
          const dx = c.world(801, 450).x - me.x
          const up = me.y - c.world(800, 449).y
          const dy = c.world(800, 451).y - me.y
          for (let i = 1; i <= fps; i++) c.update(i / fps, 1 / fps, me, null, direction)
          const px = (c.focus.x - me.x) / dx
          const py = ((c.focus.y - me.y) * (1 / up + 1 / dy)) / 2
          expected ??= px
          assert.ok(expected > 0)
          near(Math.hypot(px, py), expected)
        }
      }
    }
  }
})

test('smooth pan stops on release and reverses without coasting', () => {
  const c = view({ smoothCamera: true })
  c.update(1, 0.05, me, null, right)
  const x = c.focus.x
  c.update(2, 0.05, me)
  near(c.focus.x, x)
  c.update(3, 0.05, me, null, right)
  const peak = c.focus.x
  c.update(4, 0.01, me, null, pan(['ArrowLeft']))
  assert.ok(c.focus.x < peak)
})

test('minimap peek stays in free mode, while lock and Space return to the moving hero', () => {
  const peek = { x: 46, y: 80 }
  const moved = { x: 65, y: 68 }
  for (const locked of [false, true]) {
    const c = view({ locked, smoothCamera: true })
    c.update(1, 0.02, me, peek)
    near(c.focus.x, peek.x)
    c.update(2, 0.02, moved)
    near(c.focus.x, locked ? moved.x : peek.x)
    c.center(true, moved)
    c.update(3, 0.02, me, null, right)
    near(c.focus.x, me.x)
    near(c.focus.y, me.y)
    c.center(false)
    c.update(4, 0.02, moved, null, right)
    if (locked) near(c.focus.x, moved.x)
    else assert.ok(c.focus.x > me.x && c.focus.x < moved.x)
  }
})

test('team offset faces the opposing base and Space centres either side', () => {
  for (const team of [0, 1]) {
    const c = view({ locked: true, teamOffset: true }, team)
    const sign = team ? -1 : 1
    assert.ok((c.focus.x - me.x) * sign > 0 && (c.focus.y - me.y) * sign < 0)
    c.center(true, me)
    c.update(1, 0.02, me)
    near(c.focus.x, me.x)
    near(c.focus.y, me.y)
  }
})

test('wheel zoom respects delta units, fine input, direction and bounds', () => {
  near(wheelZoom(1, 3, 1), wheelZoom(1, 96, 0))
  near(wheelZoom(1, -1, 2), wheelZoom(1, -100, 0))
  assert.ok(wheelZoom(1, 1, 0) > 1 && wheelZoom(1, 1, 0) < wheelZoom(1, 100, 0))
  near(wheelZoom(wheelZoom(1, -100, 0), 100, 0), 1)
  assert.equal(wheelZoom(0.59, -800, 0), 0.58)
  assert.equal(wheelZoom(1.23, 800, 0), 1.24)
})
