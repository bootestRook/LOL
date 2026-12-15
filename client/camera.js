import * as T from 'three'
import { map } from '../shared/map.js'

const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
const limit = (x) => clamp(x, 3, map.size - 3)

// The atlas and the match use the same perspective framing. Only the
// orthographic overview needs to fit the whole map on the shorter axis.
export const battleView = {
  fov: 31,
  pitch: 50,
  span: (touch) => (touch ? 18.5 : 18.4),
  height: (span, aspect) => span * clamp(0.92 / aspect, 1, 1.45),
}
const elevation = (battleView.pitch * Math.PI) / 180

// Express speed in screen heights per second. Give the keyboard priority so a
// parked mouse cannot turn a straight keyboard movement into a diagonal one.
export function panInput(keys, cursor, width, height, settings) {
  let x = +keys.has('ArrowRight') - +keys.has('ArrowLeft')
  let y = +keys.has('ArrowDown') - +keys.has('ArrowUp')
  let speed = settings.keySpeed
  if (!x && !y && cursor && !cursor.map) {
    const band = clamp(height * 0.016, 10, 24)
    const edge = (v) => clamp((band - v) / (band * 0.75), 0, 1)
    x = edge(width - 1 - cursor.x) - edge(cursor.x)
    y = edge(height - 1 - cursor.y) - edge(cursor.y)
    speed = settings.mouseSpeed
  }
  if ((!x && !y) || !speed) return null
  const scale = ((speed / 100) * (1.4 + speed / 100)) / Math.max(1, Math.hypot(x, y))
  return { x: x * scale, y: y * scale }
}

export function wheelZoom(zoom, delta, mode) {
  const pixels = delta * (mode === 1 ? 32 : mode === 2 ? 100 : 1)
  return clamp(zoom * Math.exp(clamp(pixels, -240, 240) * 0.0006), 0.58, 1.24)
}

export function createCamera(team, settings, touch) {
  const camera = new T.PerspectiveCamera(battleView.fov, 1, 0.5, 112)
  const baseSpan = battleView.span(touch)
  const focus = { ...map.spawns[team] }
  const ray = new T.Raycaster()
  const plane = new T.Plane(new T.Vector3(0, 1, 0), 0)
  const v = new T.Vector3()
  let width, height, centered = false, initial = true, zoom = settings.zoom
  let vx = 0, vy = 0, aimX = 0, aimY = 0

  function resize(w, h) {
    width = w
    height = h
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  function project(x, y, h = 0) {
    v.set(x, h, y).project(camera)
    return { x: (v.x + 1) * 0.5 * width, y: (1 - v.y) * 0.5 * height }
  }
  function world(x, y) {
    ray.setFromCamera({ x: (x / width) * 2 - 1, y: 1 - (y / height) * 2 }, camera)
    ray.ray.intersectPlane(plane, v)
    return { x: v.x, y: v.z }
  }
  function jump(p) {
    focus.x = limit(p.x)
    focus.y = limit(p.y)
    vx = vy = 0
  }
  function home(me) {
    const p = map.spawns[team]
    if (touch || settings.locked || centered || Math.hypot(me.x - p.x, me.y - p.y) > map.fountainRadius) return jump(me)
    // Keep the hero above the HUD while showing the way out of the fountain.
    const court = map.courts[team]
    const dx = focus.w * 0.2, dy = focus.h * 0.235
    jump({
      x: clamp(court.x, me.x - dx, me.x + dx),
      y: clamp(court.y, me.y - dy, me.y + dy),
    })
  }
  function center(held, me) {
    centered = held
    if (held) jump(me)
  }

  function update(t, dt, me, peek, pan, aim, shake = 0) {
    const ease = settings.smoothCamera ? 1 - Math.exp(-22 * dt) : 1
    zoom += (settings.zoom - zoom) * ease
    const span = battleView.height(baseSpan * zoom, camera.aspect)
    const dist = span / (2 * Math.tan((camera.fov * Math.PI) / 360))
    focus.h = span / Math.sin(elevation)
    focus.w = span * camera.aspect
    const follow = settings.locked || centered
    if (peek) jump(peek)
    else if (initial && !follow) home(me)
    else if (follow) {
      const bias = settings.locked && settings.teamOffset && !centered ? (team ? -0.07 : 0.07) : 0
      const aiming = touch && follow && aim && !aim.cancel
      const lead = (d, margin) => Math.sign(d) * Math.max(0, Math.abs(d) - margin) * 0.6
      aimX += ((aiming ? lead(aim.x, focus.w * 0.32) : 0) - aimX) * ease
      aimY += ((aiming ? lead(aim.y, focus.h * 0.28) : 0) - aimY) * ease
      // Anchor to the same interpolated point as the hero. Smoothing the hero
      // twice would let it move around the centre while walking or dashing.
      jump({ x: me.x + aimX + bias * span, y: me.y + aimY - bias * focus.h })
    } else if (pan) {
      // Integrate exponential acceleration over the frame. Stop immediately on
      // release and discard the old velocity on a reversal.
      const step = Math.min(dt, 0.06)
      const tau = settings.smoothCamera ? 0.016 : 0
      const k = tau ? 1 - Math.exp(-step / tau) : 1
      if (vx * pan.x <= 0) vx = 0
      if (vy * pan.y <= 0) vy = 0
      const dx = (pan.x - vx) * k, dy = (pan.y - vy) * k
      focus.x = limit(focus.x + (pan.x * step - dx * tau) * span)
      focus.y = limit(focus.y + (pan.y * step - dy * tau) * focus.h)
      vx += dx
      vy += dy
    } else vx = vy = 0
    initial = false
    camera.position.set(focus.x, Math.sin(elevation) * dist, focus.y + Math.cos(elevation) * dist)
    camera.lookAt(focus.x, 0, focus.y)
    if (settings.shake && shake > 0.004 && !peek) {
      camera.position.x += shake * Math.cos(t * 88)
      camera.position.z += shake * Math.sin(t * 112)
    }
    camera.updateMatrixWorld()
    focus.corners = [world(0, 0), world(width, 0), world(width, height), world(0, height)]
  }
  return { camera, focus, project, world, resize, jump, home, center, update }
}
