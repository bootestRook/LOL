import * as T from 'three'
import { createStage } from './stage.js'
import { inside, smartAim, spellTarget, destination } from '../shared/aim.js'
import { brushAt, map } from '../shared/map.js'
import { castTime, skillFor } from '../shared/data.js'
import { createUnit } from './units.js'
import { createHero } from './heroes.js'
import { createEffects } from './fx.js'
import { createFog } from './fog.js'
import { createLanterns } from './wards.js'
import { ward, wardLocation } from '../shared/vision.js'
import { createLabels } from './labels.js'
import { createCamera } from './camera.js'
import { playerMotion } from './player-motion.js'

const clamp = (v, l, h) => Math.max(l, Math.min(h, v))
const fixed = (u) => u.kind === 'tower' || u.kind === 'core'
// Contact keyframe in models/motion.js, shared by the swing and its recovery.
const contact = 0.372

function indicators(scene, actors) {
  const draw = new T.Group()
  scene.add(draw)
  const materials = []
  function basic(options = {}) {
    const m = new T.MeshBasicMaterial({ depthWrite: false, transparent: true, ...options })
    materials.push(m)
    return m
  }
  function disc(inner, outer, color, opacity, z = 0.095) {
    const geo = new T.RingGeometry(inner, outer, 96)
    geo.rotateX(-Math.PI / 2)
    const mesh = new T.Mesh(geo, basic({ color, opacity }))
    mesh.position.y = z
    mesh.renderOrder = 2
    draw.add(mesh)
    return mesh
  }
  const self = disc(0.935, 1, 0x78ffe5, 0.93)
  const selfBorder = disc(0.82, 0.89, 0xfff7b8, 0.94)
  selfBorder.rotation.y = Math.PI / 2
  const locked = disc(0.95, 1, 0xffd96a, 0.98)
  const hovered = disc(0.96, 1, 0xffffcf, 1)
  const moveFlash = disc(0.9, 1, 0x7dff95, 1)
  const attackFlash = disc(0.915, 1, 0xff3d27, 1)
  const origin = new T.Vector2()
  const tips = Array.from({ length: 4 }, (_, i) => new T.Shape(
    [[0, 0.4], [-0.21, 1], [0, 0.87], [0.21, 1]].map(([x, y]) =>
      new T.Vector2(x, y).rotateAround(origin, i * Math.PI / 2)),
  ))
  const moveTips = new T.Mesh(new T.ShapeGeometry(tips).rotateX(-Math.PI / 2), basic())
  draw.add(moveTips)
  for (const obj of [moveFlash, moveTips]) {
    obj.material.depthTest = false
    obj.renderOrder = 4
  }
  // Only the clicked actor gets an extra pass. Its parts share the live
  // geometry and skeleton, so the highlight follows even a mid-swing pose.
  const rim = basic({ color: 0xff243d, side: T.BackSide })
  rim.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      #ifdef USE_SKINNING
        vec3 n = objectNormal;
      #else
        vec3 n = normal;
      #endif
      mvPosition.xyz += normalize(normalMatrix * n) * 0.064;
      // Keep internal edges behind the surfaces of overlapping parts.
      mvPosition.z -= 0.14;
      gl_Position = projectionMatrix * mvPosition;
    `)
  }
  const shells = []
  let highlighted
  function highlight(actor) {
    if (highlighted === actor) return
    for (const mesh of shells) mesh.removeFromParent()
    shells.length = 0
    highlighted = actor
    if (!actor) return
    const parts = []
    actor.root.traverseVisible((mesh) => {
      if (mesh.isMesh && !mesh.material.transparent) parts.push(mesh)
    })
    for (const part of parts) {
      const { geometry } = part
      if (!geometry.attributes.normal) geometry.computeVertexNormals()
      const mesh = part.isSkinnedMesh ? new T.SkinnedMesh(geometry, rim) : new T.Mesh(geometry, rim)
      if (part.isSkinnedMesh) mesh.bind(part.skeleton, part.bindMatrix)
      mesh.frustumCulled = false
      part.add(mesh)
      shells.push(mesh)
    }
  }
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let lastClick, clickAt, flashTarget
  const attackArea = disc(0, 0.99, 0x50e8ff, 0.12)
  const radius = disc(0.992, 1, 0x90edff, 0.96)
  const reach = disc(0.995, 1, 0x85ffce, 0.63)
  const target = disc(0.96, 1, 0xffffff, 0.96)
  const fill = disc(0, 0.965, 0x00dfff, 0.29)
  const dangers = Array.from({ length: 4 }, () => disc(0.991, 1, 0xfa5539, 0.83))
  const aura = disc(0, 0.99, 0xfa5539, 0.09)
  const arrow = new T.Shape()
  arrow.moveTo(-0.78, 0)
  for (const [x, z] of [
    [0.78, 0],
    [0.78, 0.74],
    [1, 0.74],
    [0, 1],
    [-1, 0.74],
    [-0.78, 0.74],
  ])
    arrow.lineTo(x, z)
  const arrowMesh = new T.Mesh(
    new T.ShapeGeometry(arrow).rotateX(-Math.PI / 2),
    basic({ color: 0x4cfbff, opacity: 0.55, side: T.DoubleSide }),
  )
  arrowMesh.renderOrder = 3
  draw.add(arrowMesh)
  function show(obj, p, r) {
    obj.visible = true
    obj.position.set(p.x, 0.105, p.y)
    obj.scale.setScalar(r)
  }
  function update(me, units, aim, click, orderTarget, t, selection, hover, elapsed) {
    for (const obj of draw.children) obj.visible = false
    if (me.hp) {
      show(self, me, 0.91)
      show(selfBorder, me, 0.91)
      // The inner ring fills during recovery. The outer ring marks the part
      // of a swing that movement can still cancel.
      const ready = clamp(1 - (me.attackCd - elapsed) / me.interval, 0, 1)
      selfBorder.geometry.setDrawRange(0, Math.round(96 * ready) * 6)
      self.material.color.set(me.windup ? 0xffb748 : 0x78ffe5)
    }
    let flashing
    if (click && me.hp) {
      if (click !== lastClick) {
        lastClick = click
        clickAt = t
        flashTarget = click.target ?? click.acquired
        moveFlash.material.color.set(click.sweep ? 0xffed99 : 0x72ff94)
        moveTips.material.color.set(click.sweep ? 0xff4625 : 0x72ff94)
        moveTips.rotation.y = click.sweep ? Math.PI / 4 : 0
      }
      const phase = (t - clickAt) / (click.sweep || click.target != null ? 0.38 : 0.32)
      if (phase < 1) {
        const progress = reducedMotion.matches ? 0.45 : phase
        if (click.target == null) {
          const scale = click.sweep ? 1.14 : 1
          show(moveFlash, click, scale * (0.94 - 0.75 * progress))
          moveFlash.material.opacity = Math.max(0, 1 - phase * (click.sweep ? 1.5 : 2.6))
          show(moveTips, click, scale * (0.85 - 0.68 * progress * progress))
          moveTips.material.opacity = Math.min(1, (1 - phase) * 3)
        }
        if (flashTarget != null) {
          flashing = units.find((u) => u.id === flashTarget)
          if (flashing) {
            show(attackFlash, flashing, flashing.r + 0.28 + 0.43 * (1 - progress) ** 3)
            attackFlash.material.opacity = 1 - phase
            rim.opacity = Math.min(1, (1 - phase) * 1.3)
          }
        }
      }
    }
    highlight(flashing && actors.get(flashing.id))
    let n = 0
    for (const u of units) {
      // Attack confirmation is a single pulse. Neither a prior inspection nor
      // a stationary cursor should leave another ring beneath the same target.
      const attacking = u.id === orderTarget || u.id === flashing?.id
      if (!attacking && u.id === selection) show(locked, u, u.r + 0.42 + Math.sin(t * 7) * 0.055)
      if (!attacking && u.id === hover) {
        hovered.material.color.set(u.team === me.team ? 0x7dffea : 0xff5343)
        show(hovered, u, u.r + 0.32)
      }
      if (!me.hp) continue
      if (!fixed(u) || u.team === me.team || n >= dangers.length) continue
      if (Math.hypot(u.x - me.x, u.y - me.y) > u.range + 6) continue
      const safe = u.target != null && u.target !== me.id
      const d = dangers[n++]
      d.material.color.set(safe ? 0x75ffce : 0xff6346)
      show(d, u, u.range + me.r)
      if (u.target === me.id) show(aura, u, u.range + me.r)
    }
    if (!me.hp || !aim) return
    if (aim.skill === -1) {
      radius.material.color.set(0xa6f5ff)
      show(attackArea, me, me.range)
      show(radius, me, me.range)
      return
    }
    if (aim.skill === -2) {
      const p = wardLocation(me, { x: me.x + aim.x, y: me.y + aim.y })
      if (!p) return
      for (const obj of [radius, target, fill]) obj.material.color.set(aim.cancel ? 0xff816f : 0x62ffbb)
      show(radius, me, ward.range)
      show(reach, p, ward.radius)
      show(target, p, 0.58)
      show(fill, p, 0.56)
      return
    }
    const s = skillFor(me, aim.skill)
    let victim
    if (s.target) {
      const point = aim.ground ?? (aim.x || aim.y ? { x: me.x + aim.x, y: me.y + aim.y } : null)
      victim = spellTarget(units, me, s, (u) => !u.hidden, point)
    }
    const color = aim.cancel || (s.target && !victim) ? 0xff6552
      : victim && !inside(victim, me, s.range) ? 0xffbd55 : 0x4ee9ff
    for (const obj of [arrowMesh, fill, radius, target]) obj.material.color.set(color)
    const direction = aim.ground || aim.x || aim.y || s.mode === 'self'
      ? aim
      : smartAim(units, me, aim.skill, s, (u) => !u.hidden)
    const end = victim ?? destination(me, s, direction.x, direction.y)
    const angle = Math.atan2(end.y - me.y, end.x - me.x)
    if (s.range && !s.global) show(radius, me, s.range)
    if (s.mode === 'circle' || s.mode === 'self' || (me.type === 1 && s.mode === 'dash')) {
      const p = s.mode === 'circle' ? end : me
      show(fill, p, s.radius)
      show(target, p, s.radius)
      if (me.type === 5 && aim.skill === 1 && !aim.cancel) return { ...p, owner: me.id }
    }
    if (s.mode === 'dash' || s.mode === 'line') {
      show(arrowMesh, me, 1)
      arrowMesh.scale.set(
        me.type === 1 && s.mode === 'dash' ? 0.78 : s.radius,
        1,
        Math.hypot(end.x - me.x, end.y - me.y),
      )
      arrowMesh.rotation.y = -angle - Math.PI / 2
    }
  }
  return {
    update,
    dispose() {
      highlight(null)
      for (const obj of draw.children) obj.geometry.dispose()
      for (const m of materials) m.dispose()
    },
  }
}

function shadows(scene) {
  const stamp = document.createElement('canvas')
  stamp.width = stamp.height = 64
  const ctx = stamp.getContext('2d'),
    g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, '#091828aa')
  g.addColorStop(0.4, '#0e192479')
  g.addColorStop(0.78, '#0c172131')
  g.addColorStop(1, '#00000000')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const tex = new T.CanvasTexture(stamp)
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
    200,
  )
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const m = new T.Matrix4()
  scene.add(mesh)
  return {
    update(units) {
      let count = 0
      for (const u of units) {
        if (fixed(u) || count >= 200) continue
        const size = u.kind === 'hero' ? 2.65 : u.r * 3.6
        m.makeScale(size, 1, size * 0.85).setPosition(u.x + 0.13, 0.073, u.y + 0.1)
        mesh.setMatrixAt(count++, m)
      }
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
    },
    dispose() {
      tex.dispose()
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose()
    },
  }
}

export function createWorld(field, canvas, id, settings) {
  const team = Math.floor(id / 5)
  const renderer = new T.WebGLRenderer({
    canvas: field,
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  const view = createCamera(team, settings, matchMedia('(pointer: coarse)').matches)
  const { camera, focus, project } = view
  const { scene, terrain, disposeStage } = createStage(team)
  scene.fog = new T.Fog(0xb6e1e0, 55, 86)
  scene.userData.focus = focus
  const fog = createFog(scene, map.size, team)
  const lanterns = createLanterns(scene)
  const actors = new Map()
  const marks = indicators(scene, actors)
  const shadow = shadows(scene)
  const fx = createEffects(scene)
  const labels = createLabels(canvas, id)
  function resize() {
    const w = innerWidth,
      h = innerHeight,
      d = Math.min(devicePixelRatio, 2)
    renderer.setPixelRatio(Math.min(2, Math.sqrt(2400000 / (w * h)), d * settings.quality))
    renderer.setSize(w, h, false)
    canvas.width = w * d
    canvas.height = h * d
    canvas.getContext('2d').setTransform(d, 0, 0, d, 0, 0)
    view.resize(w, h)
  }
  let lastEvent = -1,
    shake = 0,
    latest = new Map(),
    display = [],
    samples = [],
    lastUpdate = 0,
    lastPlayer
  const motions = new Map()
  function receive(s) {
    fog.update(s.units, s.wards, s.reveals)
    // Interpolate consecutive server samples, even if several arrive between
    // renders. Starting from the last drawn frame can stall slow clients.
    const previous = latest
    latest = new Map()
    samples = []
    const now = performance.now()
    const gap = now - lastUpdate
    lastUpdate = now
    const blinks = new Set(s.events.filter((e) => e.spell === 'flash').map((e) => e.src))
    for (const u of s.units) {
      if (u.hidden) continue
      latest.set(u.id, u)
      const prev = previous.get(u.id)
      if (u.windup && !prev?.windup) {
        const m = motions.get(u.id)
        if (m) delete m.start
      }
      const interpolate = prev?.hp && u.hp && gap < 140 && !fixed(u) && !blinks.has(u.id) &&
        Math.hypot(u.x - prev.x, u.y - prev.y) < 9
      samples.push({ from: interpolate ? prev : u, to: u, unit: interpolate || u.kind === 'hero' ? { ...u } : u })
      if (u.id === id && !interpolate) lastPlayer = null
    }
    for (const e of s.events) {
      if (e.id <= lastEvent) continue
      lastEvent = e.id
      fx.event(e, s.units, s.time)
      labels.event(e)
      if (e.kind === 'cast' || e.kind === 'attack') {
        const a = motions.get(e.src) || {}
        // Utility spells keep the current swing. Poses 4/5 represent blink
        // and utility animations, independent of which key was used.
        if (e.spell && e.spell !== 'flash' && (latest.get(e.src)?.windup || s.time - a.start < a.duration)) continue
        a.start = s.time
        a.skill = e.spell ? (e.spell === 'flash' ? 4 : 5) : e.skill ?? -1
        a.released = e.flight != null
        a.duration = e.kind === 'cast' ? (castTime(e.type, e.skill) || 0.1) / contact : a.released ? 0.22 : 0.35
        motions.set(e.src, a)
        if (e.kind === 'cast' && e.src === id && e.skill === 2) shake = 0.18
      }
      if (e.kind === 'damage') {
        const a = motions.get(e.target) || {}
        a.hit = s.time
        motions.set(e.target, a)
        if (e.target === id) shake = Math.max(shake, Math.min(0.1, e.value * 0.00033))
      }
    }
  }
  function obscures(u, me) {
    if (!me.hp || me.y > u.y + 0.3 || Math.abs(u.x - me.x) > 4 || Math.abs(u.y - me.y) > 9) return false
    const core = u.kind === 'core'
    const top = project(u.x, u.y, core ? 5.8 : 5.55)
    const foot = project(u.x, u.y, core ? -2.6 : -1.6)
    const edge = project(u.x + (core ? 2.86 : 1.87), u.y, 2.5)
    const player = project(me.x, me.y, 1.2)
    return (
      player.y >= top.y - 6 &&
      player.y <= foot.y &&
      Math.abs(player.x - (top.x + foot.x) * 0.5) < Math.abs(edge.x - (top.x + foot.x) * 0.5)
    )
  }
  function prepare(t, dt, peek, pan, touchAim, order) {
    const age = (performance.now() - lastUpdate) / 1000
    const weight = clamp(age / 0.05, 0, 1)
    display = []
    let me
    for (const { from, to, unit } of samples) {
      if (unit.id === id && Math.hypot(to.x - from.x, to.y - from.y) < 0.6) {
        const p = playerMotion(lastPlayer, to, order, dt, age)
        unit.x = p.x
        unit.y = p.y
        unit.angle = to.angle
        if (p !== to && !unit.castLock) {
          const target = latest.get(order.target)
          if (order.x || order.y) unit.angle = Math.atan2(order.y, order.x)
          else if (target?.hp && !unit.attackCd) unit.angle = Math.atan2(target.y - p.y, target.x - p.x)
        }
      } else if (from !== to) {
        unit.x = from.x + (to.x - from.x) * weight
        unit.y = from.y + (to.y - from.y) * weight
      }
      // Show cover based on our position only. An unseen enemy ward must not
      // change the appearance of our hero or report itself through the HUD.
      if (unit.kind === 'hero' && unit.team === team) unit.inBrush = brushAt(unit.x, unit.y) !== -1
      if (unit.id === id) lastPlayer = me = unit
      if (unit.id === peek?.id) peek = unit
      display.push(unit)
    }
    shake *= Math.exp(-dt * 14)
    view.update(t, dt, me, peek, pan, touchAim, shake)
    return me
  }
  function draw(t, dt, state, me, aim, clickMark, orderTarget, selected, hover) {
    const elapsed = clamp((performance.now() - lastUpdate) / 1000, 0, 0.05)
    const combatTime = state.time + elapsed
    const live = new Set(),
      visible = []
    const [nw, ne, se] = focus.corners
    for (const u of display) {
      if (!u.hp) continue
      if (u.x < nw.x - 5 || u.x > ne.x + 5 || u.y < nw.y - 5 || u.y > se.y + 6) continue
      live.add(u.id)
      let a = actors.get(u.id)
      if (!a) {
        a =
          u.kind === 'hero'
            ? createHero(u.type, Number(u.team !== team))
            : createUnit(u.kind, u.type, u.team === 2 ? 2 : Number(u.team !== team))
        a.hero = u.kind === 'hero'
        a.x = u.x
        a.y = u.y
        a.yaw = Math.PI / 2 - u.angle
        actors.set(u.id, a)
        scene.add(a.root)
      }
      a.root.visible = true
      const px = u.x, py = u.y
      const moving = Math.hypot(px - a.x, py - a.y) > 0.003
      if (moving) a.lastMove = t
      a.x = px
      a.y = py
      const delta = Math.PI / 2 - u.angle - a.yaw
      const m = motions.get(u.id)
      const acting = u.windup || (m?.start && combatTime - m.start < 0.1)
      a.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * (acting ? 60 : 25)))
      a.root.position.set(px, 0, py)
      if (!fixed(u)) a.root.rotation.y = a.yaw
      const running = !u.windup && t - a.lastMove < 0.085
      let attack = 1
      if (u.windup) {
        attack = contact * clamp(1 - (u.windup - elapsed) / u.windupTotal, 0, 1)
      } else if (m?.start) {
        const age = combatTime - m.start
        if (m.released && running) m.duration = 0.14
        attack = m.released
          ? contact + (1 - contact) * clamp(age / m.duration, 0, 1)
          : clamp(age / m.duration, 0, 1)
      }
      a.update(t, dt, {
        moving: running,
        attack,
        skill: u.windup ? -1 : m?.skill ?? -1,
        hit: m?.hit ? clamp(1 - (combatTime - m.hit) / 0.18, 0, 1) : 0,
        dead: false,
        unit: u,
        inBrush: u.inBrush,
        obscures: fixed(u) && obscures(u, me),
      })
      visible.push(u)
    }
    for (const [key, a] of actors) {
      if (!live.has(key)) {
        if (a.hero) {
          a.root.visible = false
          continue
        }
        scene.remove(a.root)
        a.dispose()
        actors.delete(key)
      }
    }
    for (const [key, m] of motions) if (combatTime - Math.max(m.start || 0, m.hit || 0) > 1) motions.delete(key)
    terrain.update(t, me.x, me.y, camera)
    const lampAim = marks.update(me, visible, aim, clickMark, orderTarget, t, selected, hover, elapsed)
    shadow.update(visible)
    lanterns.draw(state.wards, t)
    fx.update(t, dt, visible, combatTime, lampAim)
    renderer.render(scene, camera)
    labels.draw(t, visible, project)
  }
  function dispose() {
    for (const a of actors.values()) a.dispose()
    disposeStage()
    fog.dispose()
    lanterns.dispose()
    fx.dispose()
    shadow.dispose()
    marks.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  resize()
  return {
    receive,
    prepare,
    draw,
    displayed: () => display,
    world: view.world,
    focus,
    resize,
    dispose,
    project,
    jump: view.jump,
    center: view.center,
  }
}
