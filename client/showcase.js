import * as T from 'three'
import { heroes, skillOrder, skillKeys } from '../shared/data.js'
import { createHero, loadHero } from './heroes.js'
import { portrait } from './assets.js'
import { addFaceDetail } from './models/face.js'
import { head, icon, skillArt, heroForms } from './ui.js'
import './showcase.css'

// A circular, etched inlay under the boots gives a scale reference as the player orbits.
function dais(scene) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const c = canvas.getContext('2d')
  c.translate(512, 512)
  const tau = Math.PI * 2
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, 510)
  for (const [r, col] of [
    [0, '#030817fa'],
    [0.22, '#031019f2'],
    [0.48, '#133443ce'],
    [0.73, '#21526961'],
    [1, '#0e526700'],
  ])
    glow.addColorStop(r, col)
  c.fillStyle = glow
  c.fillRect(-512, -512, 1024, 1024)
  function ring(r, line, col) {
    c.strokeStyle = col
    c.lineWidth = line
    c.beginPath()
    c.arc(0, 0, r, 0, tau)
    c.stroke()
  }
  ring(363, 3, '#94c7ca61')
  ring(357, 1.5, '#c59d54')
  ring(329, 1.5, '#f6d28688')
  ring(312, 3, '#f4cd8375')
  ring(245, 1.5, '#74dadb4f')
  for (let i = 0; i < 144; i++) {
    c.rotate(tau / 144)
    c.fillStyle = '#ecd29aab'
    c.fillRect(-1, 334, 2, i % 3 ? 6 : 14)
    if (i % 18 === 0) {
      c.beginPath()
      for (const [x, y] of [
        [0, 385],
        [-12, 342],
        [0, 302],
        [12, 342],
      ])
        c.lineTo(x, y)
      c.closePath()
      c.fillStyle = '#183047'
      c.fill()
      c.strokeStyle = '#efc986'
      c.lineWidth = 2
      c.stroke()
      c.beginPath()
      c.moveTo(-6, 343)
      c.lineTo(0, 357)
      c.lineTo(6, 343)
      c.lineTo(0, 326)
      c.fillStyle = '#64e0da'
      c.fill()
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const mesh = new T.Mesh(
    new T.PlaneGeometry(3.5, 3.5).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
  mesh.position.y = -0.013
  mesh.renderOrder = -1
  scene.add(mesh)
  return () => {
    mesh.material.dispose()
    mesh.geometry.dispose()
    map.dispose()
  }
}
const poses = ['待机', '奔跑', '普攻']
const actions = skillOrder.slice(0, 4)
const firstRecast = poses.length + actions.length

function spellButtons(type, k, i, puppet) {
  const skill = (puppet ? heroes[type].puppetSkills : heroes[type].skills)[k]
  const first = `<button class="pose-spell" data-pose="${poses.length + i}" aria-label="${skill.name}"><img src="${skillArt(type, puppet ? k + 'b' : k)}" alt=""><b>${skillKeys[k]}</b></button>`
  if (!skill.recast) return first
  return first + `<button class="pose-spell pose-recast" data-pose="${firstRecast + i}" aria-label="${skill.recast.name}"><img src="${skillArt(type, k + 'b')}" alt=""><b>${skillKeys[k]}${type === 7 ? 3 : 2}</b></button>`
}

// The mage hovers above the plinth, so her resting and portrait framing sit higher.
const restingFocus = (type) => (type === 2 ? 1.36 : 1.19)
const portraitFocus = (type) => (type === 2 ? 2.42 : 2.06)
const clamp = T.MathUtils.clamp

export function openShowcase(modal, initial, { select, sound }) {
  modal.innerHTML = `<section id="showcase" role="dialog" aria-label="英雄模型">
    <div class="show-art"></div><div class="show-glow"></div>
    <canvas aria-label="旋转查看模型"></canvas>
    <button class="show-back" data-action="close">${icon('back')}返回</button>
    <div class="show-title"><div></div><h2></h2>${heroForms}</div>
    <nav class="show-roster">${heroes.map((h, i) => `<button aria-label="查看${h.name}" data-view="${i}"><img src="${head(i)}" alt=""></button>`).join('')}</nav>
    <div class="show-options"><button data-viewmode="zoom">近看</button><button data-viewmode="rotate">自转</button><button data-viewmode="reset">复位</button></div>
    <div class="show-motion"></div>
    <div class="show-busy">加载英雄模型</div>
  </section>`
  modal.hidden = false
  const $ = (sel) => modal.querySelector(sel)
  const root = $('#showcase'),
    canvas = $('canvas'),
    busy = $('.show-busy')
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(31, 1, 0.03, 32)
  let renderer
  try {
    renderer = new T.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    })
  } catch {
    busy.textContent = '请开启浏览器硬件加速后重试'
    return { dispose() {} }
  }
  scene.add(new T.HemisphereLight(0xfff8ff, 0xcab7c6, 1.7))
  function lamp(color, power, x, y, z) {
    const light = new T.DirectionalLight(color, power)
    light.position.set(x, y, z)
    scene.add(light)
    return light
  }
  lamp(0xffeed6, 1.83, -3, 4, 4)
  lamp(0xdbeeff, 0.64, 3, 1, 4)
  const rim = lamp(0xb0f4ff, 3.6, 2, 3, -4)
  const retire = dais(scene)
  const events = new AbortController()
  const listen = (el, type, fn) => el.addEventListener(type, fn, { signal: events.signal })
  let type,
    puppet = false,
    active = true,
    actor,
    pose = 0,
    start = 0,
    raf,
    last = 0
  let drag,
    yaw = 0.05,
    pitch = 0.115,
    height = 1.19,
    scale = 1,
    zoom = 1,
    focus = 1.19,
    spin = false
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(3400000 / (w * h))))
    renderer.setSize(w, h, false)
  }
  function mode(name) {
    if (name === 'rotate') spin = !spin
    else if (name === 'reset') {
      yaw = 0.05
      pitch = 0.115
      zoom = 1
      focus = restingFocus(type)
      spin = false
    } else if (name === 'zoom') {
      zoom = zoom > 1.1 ? 1 : 3.12
      focus = zoom === 1 ? restingFocus(type) : portraitFocus(type)
    }
    canvas.classList.toggle('close-view', zoom > 1.1)
    $('[data-viewmode="rotate"]').classList.toggle('is-on', spin)
    $('[data-viewmode="zoom"]').textContent = zoom > 1.1 ? '全身' : '近看'
  }
  function perform(index) {
    if (!actor) return
    start = performance.now() / 1000
    pose = index
    for (const b of root.querySelectorAll('[data-pose]'))
      b.classList.toggle('is-on', +b.dataset.pose === pose)
  }
  function release() {
    if (!actor) return
    actor.root.removeFromParent()
    actor.dispose()
    actor = null
  }
  async function choose(index, asPuppet = false) {
    release()
    type = index
    puppet = asPuppet
    const current = () => active && index === type && puppet === asPuppet
    focus = zoom > 1.1 ? portraitFocus(type) : restingFocus(type)
    const def = heroes[type]
    root.style.setProperty('--accent', def.color)
    rim.color.set(def.color).lerp(new T.Color(0xffffff), 0.35)
    $('.show-art').style.backgroundImage = `url("${portrait(type)}")`
    $('.show-title div').textContent = '英雄图鉴　/　' + def.role
    $('.show-title h2').textContent = def.name
    $('.hero-forms').hidden = !def.puppetSkills
    for (const b of root.querySelectorAll('[data-hero-form]'))
      b.setAttribute('aria-pressed', (b.dataset.heroForm === 'puppet') === puppet)
    for (const b of root.querySelectorAll('[data-view]'))
      b.setAttribute('aria-pressed', +b.dataset.view === type)
    $('.show-motion').innerHTML =
      poses.map((label, i) => `<button data-pose="${i}">${label}</button>`).join('') +
      actions.map((k, i) => spellButtons(type, k, i, puppet)).join('')
    busy.hidden = false
    busy.textContent = '加载英雄模型'
    try {
      await loadHero(type)
      if (!current()) return
      const next = createHero(type, 0, puppet)
      try {
        if (!puppet) await addFaceDetail(next.root, type)
      } catch (error) {
        next.dispose()
        throw error
      }
      if (!current()) return next.dispose()
      release()
      actor = next
      scene.add(actor.root)
      perform(0)
      busy.hidden = true
    } catch (e) {
      if (!current()) return
      console.error(e)
      busy.textContent = '加载失败，请点击头像重试'
    }
  }
  listen(root, 'click', (e) => {
    const data = e.target.closest('button')?.dataset
    if (!data) return
    if (data.view != null) {
      select(+data.view)
      sound.play('select')
      choose(+data.view)
    }
    if (data.heroForm && (data.heroForm === 'puppet') !== puppet) choose(type, !puppet)
    if (data.pose != null) perform(+data.pose)
    if (data.viewmode) mode(data.viewmode)
  })
  listen(window, 'keydown', (e) => {
    if (e.repeat) return
    const i = actions.findIndex((k) => 'Key' + skillKeys[k] === e.code)
    if (i !== -1) {
      const skills = puppet ? heroes[type].puppetSkills : heroes[type].skills
      const repeat = pose === poses.length + i && skills[actions[i]].recast
      perform((repeat ? firstRecast : poses.length) + i)
    }
    if (e.code === 'Space') {
      e.preventDefault()
      perform(pose === 1 ? 0 : 1)
    }
  })
  listen(canvas, 'pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY }
    if (spin) mode('rotate')
  })
  listen(canvas, 'pointermove', (e) => {
    if (!drag || !canvas.hasPointerCapture(e.pointerId)) return
    yaw += (e.clientX - drag.x) * 0.012
    if (zoom > 1.08)
      focus = clamp(focus + ((e.clientY - drag.y) * 3.5) / (canvas.clientHeight * zoom), 0.14, 2.48)
    else pitch = clamp(pitch + (e.clientY - drag.y) * 0.005, -0.03, 0.94)
    drag = { x: e.clientX, y: e.clientY }
  })
  listen(canvas, 'lostpointercapture', () => (drag = null))
  listen(canvas, 'wheel', (e) => {
    e.preventDefault()
    const next = clamp(zoom * Math.exp(-e.deltaY * 0.00145), 1, 3.6)
    focus = clamp(focus + (1 / zoom - 1 / next) * (0.5 - e.offsetY / canvas.clientHeight) * 3.56, 0.14, 2.48)
    if (next <= 1.01) focus = restingFocus(type)
    zoom = next
    mode()
  })
  function draw(ms) {
    if (!active) return
    const t = ms / 1000,
      dt = Math.min(0.08, t - last)
    last = t
    const blend = 1 - Math.exp(-dt * 14)
    const second = pose >= firstRecast
    const skill = actions[pose - (second ? firstRecast : poses.length)] ?? -1
    const jump = skill === 2 || (type === 1 && skill === 1) || (second && skill === 0)
    const pullback = jump && zoom < 1.05
    scale += ((pullback ? 0.82 : zoom) - scale) * blend
    height += ((pullback ? 1.56 : focus) - height) * blend
    const distance = (6.32 / scale) * Math.max(1, 0.7 / camera.aspect)
    const elevation = pitch - 0.04 * (scale - 1)
    camera.position.set(0, height + Math.sin(elevation) * distance, Math.cos(elevation) * distance)
    camera.lookAt(0, height, 0)
    if (spin) yaw += dt * 0.7
    if (actor) {
      actor.root.rotation.y = yaw
      const combo = type === 6 && pose === 2
      const duration = combo ? 0.45 : skill === 2 ? 1.05 : 0.68
      const progress = pose < 2 ? 1 : Math.max(0, (t - start) / duration)
      const attack = Math.min(1, combo && progress >= 1 ? progress - 1 : progress)
      actor.update(t, dt, { moving: pose === 1, attack, skill, second, hit: 0, dead: false })
      if (pose >= 2 && attack >= 1) perform(0)
    }
    renderer.render(scene, camera)
    raf = requestAnimationFrame(draw)
  }
  listen(window, 'resize', resize)
  resize()
  choose(initial)
  raf = requestAnimationFrame(draw)
  return {
    dispose() {
      active = false
      cancelAnimationFrame(raf)
      events.abort()
      release()
      retire()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
