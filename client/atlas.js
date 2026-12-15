import * as T from 'three'
import { map } from '../shared/map.js'
import { battleView } from './camera.js'
import { createUnit } from './units.js'
import { createStage } from './stage.js'
import { icon } from './ui.js'
import './atlas.css'

const middle = { x: map.size / 2, y: map.size / 2 }
const areas = [
  ['全景', middle],
  ['蓝方高地', map.courts[0]],
  ['上路', map.lanes[0].find((p) => p.x === p.y)],
  ['山岳巨灵', map.camps.find((c) => c.kind === 'titan')],
  ['中路', middle],
  ['苍龙', map.camps.find((c) => c.kind === 'dragon')],
  ['下路', map.lanes[2].find((p) => p.x === p.y)],
  ['红方高地', map.courts[1]],
]

function inhabitants(scene) {
  const actors = []
  function place(kind, type, team, p, angle = 0) {
    const a = createUnit(kind, type, team)
    a.root.position.set(p.x, 0, p.y)
    a.root.rotation.y = angle
    scene.add(a.root)
    const unit = { id: actors.length, kind, type, team }
    actors.push({ actor: a, state: { unit, attack: 1, moving: false, hit: 0, dead: false } })
  }
  for (const tower of map.towers) place('tower', tower.tier, tower.team, tower)
  for (const tower of map.baseTowers) place('tower', 4, tower.team, tower)
  for (const p of map.inhibitors) place('inhibitor', 0, p.team, p)
  map.cores.forEach((p, i) => place('core', 'core', i, p))
  for (const p of map.camps) {
    const yaw =
      p.kind === 'dragon' ? Math.PI * 0.75 : p.kind === 'titan' ? -Math.PI * 0.25 : p.y < middle.y ? -0.53 : 2.5
    place('monster', p.kind, 2, p, yaw)
  }
  return {
    update(t, dt) {
      for (const { actor, state } of actors) actor.update(t, dt, state)
    },
    dispose() {
      for (const { actor } of actors) actor.dispose()
    },
  }
}

export function openAtlas(modal) {
  modal.innerHTML = `<section id="atlas" role="dialog" aria-label="天镜峡谷全景">
   <canvas aria-label="左键平移，右键旋转，滚轮或双指缩放"></canvas>
   <button class="atlas-back" data-action="close">${icon('back')}返回</button>
   <aside><h2>天镜峡谷</h2><nav>${areas.map(([name], i) => `<button data-region="${i}"><i></i>${name}</button>`).join('')}</nav></aside>
   <div class="atlas-tools">
    <button data-camera="orbit" aria-pressed="false" aria-label="切换旋转和拖动"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 5.5C5 6 1.5 8.5 1.5 12S6 18.5 12 18.5 22.5 15.5 22.5 12C22.5 9.1 20 7 16 6M6.5 2 10 5.5 6.5 9"/><path d="m12 9-2 3 2 3 2-3z" fill="currentColor"/></svg></button>
    <button data-camera="in" aria-label="放大">＋</button><button data-camera="out" aria-label="缩小">−</button>
    <button data-camera="tilt">实战视角</button>
   </div>
   <div class="atlas-busy">展开峡谷</div>
   </section>`
  modal.hidden = false
  const root = modal.querySelector('#atlas')
  const canvas = root.querySelector('canvas')
  const busy = root.querySelector('.atlas-busy')
  const events = new AbortController()
  const on = (el, type, fn) => el.addEventListener(type, fn, { signal: events.signal })
  const edge = map.size + 16
  const battleSpan = battleView.span(matchMedia('(pointer: coarse)').matches)
  const plan = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 400)
  const play = new T.PerspectiveCamera(battleView.fov, 1, 0.5, 1600)
  const ray = new T.Raycaster(),
    floor = new T.Plane(new T.Vector3(0, 1, 0), 0)
  const orbitTool = root.querySelector('[data-camera=orbit]')
  let yaw = 0,
    pitch = battleView.pitch,
    orbit = false,
    camera = plan
  const center = { ...middle }
  const target = { ...center }
  let span = edge,
    goal = edge,
    raf,
    stage,
    units,
    renderer,
    last = 0
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(4500000 / (w * h))))
    renderer.setSize(w, h, false)
    play.aspect = w / h
    play.updateProjectionMatrix()
  }
  function pick(x, y) {
    ray.setFromCamera({ x: (2 * x) / canvas.clientWidth - 1, y: 1 - (2 * y) / canvas.clientHeight }, camera)
    return ray.ray.intersectPlane(floor, new T.Vector3())
  }
  function bound() {
    target.x = T.MathUtils.clamp(target.x, 4, map.size - 4)
    target.y = T.MathUtils.clamp(target.y, 4, map.size - 4)
  }
  function adjust(mult, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
    const p = pick(x, y)
    const next = T.MathUtils.clamp(goal * mult, 10, edge)
    if (next === edge) return region(0)
    const delta = (goal - next) / span
    target.x += (p.x - center.x) * delta
    target.y += (p.z - center.y) * delta
    goal = next
    bound()
  }
  function angle(tilted) {
    camera = tilted ? play : plan
    root.querySelector('[data-camera=tilt]').textContent = tilted ? '俯视全景' : '实战视角'
  }
  function setOrbit(on) {
    orbit = on
    orbitTool.setAttribute('aria-pressed', on)
    if (on) angle(true)
  }
  function resetView(tilted) {
    setOrbit(false)
    yaw = 0
    pitch = battleView.pitch
    angle(tilted)
    goal = tilted ? battleSpan : edge
  }
  function region(i) {
    Object.assign(target, areas[i][1])
    resetView(!!i)
    const team = map.courts.indexOf(areas[i][1])
    if (team >= 0) {
      // The near edge of the perspective view covers less ground. Keep
      // all three gates in frame, including the red team's lower stairs.
      target.x += team ? -5 : 1
      target.y += team ? 7.5 : -1
      goal *= Math.max(2.38, 3.75 / Math.max(1, play.aspect))
    }
    for (const b of root.querySelectorAll('[data-region]'))
      b.setAttribute('aria-pressed', +b.dataset.region === i)
  }
  function draw(ms) {
    const t = ms / 1000,
      dt = Math.min(t - last, 0.08)
    last = t
    const alpha = 1 - Math.exp(-dt * 13)
    span += (goal - span) * alpha
    center.x += (target.x - center.x) * alpha
    center.y += (target.y - center.y) * alpha
    if (camera === plan) {
      const height = span / Math.min(1, play.aspect)
      const w = height * play.aspect
      plan.left = -w / 2
      plan.right = w / 2
      plan.bottom = -height / 2
      plan.top = height / 2
      plan.position.set(center.x, 145, center.y + 0.01)
      plan.updateProjectionMatrix()
    } else {
      const height = battleView.height(span, play.aspect)
      const d = height / (2 * Math.tan((Math.PI * play.fov) / 360)),
        a = (Math.PI * pitch) / 180,
        radius = d * Math.cos(a)
      play.position.set(center.x + radius * Math.sin(yaw), d * Math.sin(a), center.y + radius * Math.cos(yaw))
    }
    camera.lookAt(center.x, 0, center.y)
    camera.updateMatrixWorld()
    stage.terrain.update(t, -100, -100, camera)
    units.update(t, dt)
    renderer.render(stage.scene, camera)
    if (!busy.hidden) busy.hidden = true
    raf = requestAnimationFrame(draw)
  }
  function init() {
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
      stage = createStage(0)
      stage.scene.background = new T.Color(0x081723)
      units = inhabitants(stage.scene)
      resize()
      region(0)
      draw(performance.now())
    } catch (e) {
      console.error(e)
      busy.textContent = '请开启浏览器硬件加速后重试'
      return
    }
    const points = new Map()
    const distance = () => {
      const [a, b] = points.values()
      return Math.hypot(a.x - b.x, a.y - b.y)
    }
    on(window, 'resize', resize)
    on(root, 'click', (e) => {
      const data = e.target.closest('button')?.dataset
      if (!data) return
      if (data.region != null) region(+data.region)
      if (data.camera === 'orbit') setOrbit(!orbit)
      if (data.camera === 'in') adjust(0.67)
      if (data.camera === 'out') adjust(1.5)
      if (data.camera === 'tilt') {
        if (camera === play) region(0)
        else resetView(true)
      }
    })
    on(canvas, 'wheel', (e) => {
      e.preventDefault()
      adjust(Math.exp(Math.sign(e.deltaY) * 0.225), e.clientX, e.clientY)
    })
    on(canvas, 'dblclick', (e) => {
      const p = pick(e.clientX, e.clientY)
      target.x = p.x
      target.y = p.z
      bound()
      resetView(true)
    })
    on(canvas, 'pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId)
      points.set(e.pointerId, { x: e.clientX, y: e.clientY, rotate: e.button === 2 || orbit })
    })
    on(canvas, 'lostpointercapture', (e) => points.delete(e.pointerId))
    on(canvas, 'contextmenu', (e) => e.preventDefault())
    on(canvas, 'pointermove', (e) => {
      const old = points.get(e.pointerId)
      if (!old) return
      const before = points.size === 2 ? distance() : 0
      if (old.rotate && points.size === 1) {
        angle(true)
        yaw -= (e.clientX - old.x) * 0.008
        pitch = T.MathUtils.clamp(pitch + (e.clientY - old.y) * 0.28, 32, 84)
        old.x = e.clientX
        old.y = e.clientY
        return
      }
      const a = pick(old.x, old.y),
        b = pick(e.clientX, e.clientY)
      old.x = e.clientX
      old.y = e.clientY
      if (before > 1) adjust(before / Math.max(1, distance()))
      else {
        target.x += a.x - b.x
        target.y += a.z - b.z
        bound()
        Object.assign(center, target)
      }
    })
  }
  raf = requestAnimationFrame(() => (raf = requestAnimationFrame(init)))
  return {
    dispose() {
      events.abort()
      cancelAnimationFrame(raf)
      units?.dispose()
      stage?.disposeStage()
      renderer?.dispose()
      renderer?.forceContextLoss()
    },
  }
}
