import * as T from 'three'
import { createStage } from './stage.js'
import { inside, smartAim, spellTarget, destination, kickLanding, kiteOrigin, kiteEnd, structure } from '../shared/aim.js'
import { brushAt, map } from '../shared/map.js'
import { castTime, heroes, isDoll, skillFor } from '../shared/data.js'
import { dollEnd, dollPull, silkLines, silkRadius } from '../shared/silk.js'
import { createUnit } from './units.js'
import { createHero } from './heroes.js'
import { createStarEchoes } from './models/starEcho.js'
import { createKiteEchoes } from './models/kiteEcho.js'
import { actionProgress, contact } from './models/motion.js'
import { createEffects } from './fx.js'
import { cutOutline } from './effects/stars.js'
import { createFog } from './fog.js'
import { createLanterns } from './wards.js'
import { farLocation, sweepRadius, trinkets, wardLocation } from '../shared/vision.js'
import { createLabels } from './labels.js'
import { createCamera } from './camera.js'
import { controlledHero, playerMotion } from './player-motion.js'

const clamp = (v, l, h) => Math.max(l, Math.min(h, v))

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
  const attackLine = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    basic({ color: 0xb2f9ff, opacity: 0.85 }))
  draw.add(attackLine)
  const radius = disc(0.992, 1, 0x90edff, 0.96)
  const reach = disc(0.99, 1, 0x85ffce, 0.82)
  const farRange = disc(0.998, 1, 0x78dfff, 0.7)
  const landing = disc(0.86, 1, 0x85ffce, 0.98)
  // A distant reveal can be centred on a ridge or in dense foliage.
  for (const obj of [reach, farRange, landing]) obj.material.depthTest = false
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
  const silkArrows = [arrowMesh]
  while (silkArrows.length < 4) {
    const ray = new T.Mesh(arrowMesh.geometry.clone(), arrowMesh.material)
    ray.renderOrder = arrowMesh.renderOrder
    draw.add(ray)
    silkArrows.push(ray)
  }
  const kiteArrow = new T.Mesh(arrowMesh.geometry.clone(),
    basic({ color: 0xffdc89, opacity: 0.48, side: T.DoubleSide }))
  kiteArrow.renderOrder = 3
  draw.add(kiteArrow)
  const kiteTarget = disc(0.96, 1, 0xffdc89, 0.95)
  const kiteFill = disc(0, 0.965, 0xffdc89, 0.21)
  // The kick path may cross brush and other spells. Keep its edge readable
  // above those effects without painting over the heroes in its path.
  const kickEdge = new T.Line(
    new T.BufferGeometry().setFromPoints(arrow.getPoints().slice(1)).rotateX(-Math.PI / 2),
    new T.LineBasicMaterial({ color: 0xc5ffff, depthTest: false, depthWrite: false, transparent: true, opacity: 0.94 }),
  )
  kickEdge.renderOrder = 16
  arrowMesh.add(kickEdge)
  // Use the same curved outline for aiming and the ground effect.
  const fan = cutOutline.map(([along, side]) => new T.Vector2(side, along))
  const cutArea = new T.Mesh(new T.ShapeGeometry(new T.Shape(fan)).rotateX(-Math.PI / 2),
    basic({ color: 0x4ee9ff, opacity: 0.34, side: T.DoubleSide }))
  cutArea.renderOrder = 3
  draw.add(cutArea)
  const cutEdge = new T.LineLoop(
    new T.BufferGeometry().setFromPoints(fan).rotateX(-Math.PI / 2),
    kickEdge.material,
  )
  cutEdge.renderOrder = kickEdge.renderOrder
  cutArea.add(cutEdge)
  function show(obj, p, r) {
    obj.visible = true
    obj.position.set(p.x, 0.105, p.y)
    obj.scale.setScalar(r)
  }
  function arrowFrom(start, end, width, mesh = arrowMesh) {
    const dx = end.x - start.x, dy = end.y - start.y
    show(mesh, start, 1)
    mesh.scale.set(width, 1, Math.hypot(dx, dy))
    mesh.rotation.y = -Math.atan2(dy, dx) - Math.PI / 2
  }
  function update(me, units, aim, click, orderTarget, t, selection, hover, elapsed, body) {
    for (const obj of draw.children) obj.visible = false
    if (me.hp && !me.untargetable) {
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
          flashing = units.find((u) => u.id === flashTarget && !u.untargetable)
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
      if (u.untargetable) continue
      // Attack confirmation is a single pulse. Neither a prior inspection nor
      // a stationary cursor should leave another ring beneath the same target.
      const attacking = u.id === orderTarget || u.id === flashing?.id
      if (!attacking && u.id === selection) show(locked, u, u.r + 0.42 + Math.sin(t * 7) * 0.055)
      if (!attacking && u.id === hover) {
        hovered.material.color.set(u.team === me.team ? 0x7dffea : 0xff5343)
        show(hovered, u, u.r + 0.32)
      }
      if (!me.hp) continue
      if (u.kind !== 'tower' || u.team === me.team || n >= dangers.length) continue
      if (Math.hypot(u.x - me.x, u.y - me.y) > u.range + 6) continue
      const safe = u.target != null && u.target !== me.id
      const d = dangers[n++]
      d.material.color.set(safe ? 0x75ffce : 0xff6346)
      show(d, u, u.range + me.r)
      if (u.target === me.id) show(aura, u, u.range + me.r)
    }
    // The long-range healing field may also be placed while waiting to respawn.
    if (aim?.gear) {
      const { gear, ground } = aim
      const color = aim.cancel || aim.invalid ? 0xff6552 : 0x76ffe1
      for (const obj of [radius, farRange, reach, fill, target, arrowMesh]) obj.material.color.set(color)
      show(gear.global ? farRange : radius, me, gear.range)
      if (gear.mode === 'dash') {
        kickEdge.visible = false
        arrowFrom(me, destination(me, gear, ground.x - me.x, ground.y - me.y), 0.42)
      } else if (gear === trinkets.ward) {
        const p = wardLocation(me, ground)
        show(reach, p, gear.radius)
        show(fill, p, 0.45)
        show(target, p, 0.5)
      } else {
        show(fill, ground, gear.radius ?? 0.85)
        show(target, ground, gear.radius ?? 0.85)
      }
      return
    }
    if (!me.hp || !aim) return
    if (aim.skill === -1) {
      radius.material.color.set(0xa6f5ff)
      show(attackArea, me, me.range)
      show(radius, me, me.range)
      if (me.kite) {
        kiteTarget.material.color.set(0xffdc89)
        show(kiteTarget, me.kite, me.range)
      }
      if (aim.ground) {
        const dx = aim.ground.x - me.x, dy = aim.ground.y - me.y
        const d = Math.hypot(dx, dy), end = Math.min(d, me.range)
        if (end > 0.92) {
          const middle = (end + 0.92) / (2 * d)
          attackLine.visible = true
          attackLine.scale.set(end - 0.92, 1, 0.055)
          attackLine.rotation.y = -Math.atan2(dy, dx)
          attackLine.position.set(me.x + dx * middle, 0.12, me.y + dy * middle)
        }
      }
      return
    }
    if (aim.skill === -2) {
      const item = trinkets[me.trinket]
      const color = me.trinket === 'sweep' ? 0xffaf62 : me.trinket === 'far' ? 0x78dfff : 0x62ffbb
      for (const obj of [radius, farRange, reach, landing, fill]) obj.material.color.set(aim.cancel ? 0xff6552 : color)
      if (me.trinket === 'sweep') {
        show(reach, me, sweepRadius(me.level))
        return
      }
      const point = aim.ground ?? { x: me.x + aim.x, y: me.y + aim.y }
      const p = me.trinket === 'far' ? farLocation(me, point) : wardLocation(me, point)
      show(me.trinket === 'far' ? farRange : radius, me, item.range)
      show(reach, p, item.radius)
      show(landing, p, 0.5)
      show(fill, p, 0.45)
      return
    }
    const base = skillFor(me, aim.skill)
    const s = me.recastPending?.includes(aim.skill) ? base.recast : base
    kickEdge.visible = !!s.kickRadius
    let victim
    if (s.target) {
      const point = aim.ground ?? (aim.x || aim.y ? { x: me.x + aim.x, y: me.y + aim.y } : null)
      victim = spellTarget(units, me, s, (u) => !u.hidden, point, aim.wards)
    }
    const follow = me.type === 6 && aim.skill === 0 && s.second
    if (follow) victim = units.find(u => u.id === me.qTarget)
    const tooFar = follow && victim && Math.hypot(victim.x - me.x, victim.y - me.y) > s.range
    const color = aim.cancel || tooFar || (s.target && !victim) ? 0xff6552
      : victim && !inside(victim, me, s.range) ? 0xffbd55 : 0x4ee9ff
    for (const obj of [arrowMesh, fill, radius, target]) obj.material.color.set(color)
    const direction = aim.ground || aim.x || aim.y || s.mode === 'self'
      ? aim
      : smartAim(units, me, aim.skill, s, (u) => !u.hidden)
    const end = victim ?? destination(me, s, direction.x, direction.y)
    if (s.range && !s.global) show(radius, me, s.range)
    if (me.type === 9 && aim.skill < 4) {
      if (!isDoll(me) && (aim.skill === 1 || aim.skill === 3)) {
        // These aren't solid areas. Show the gaps between the four shots
        // and the precise overlap where both threads hit.
        silkLines(me, end, aim.skill).forEach(([a, b], i) => arrowFrom(a, b, silkRadius, silkArrows[i]))
        return
      }
      if (s.mode === 'circle') arrowFrom(me, end, s.dispel ? 0.3 : s.radius)
      if (isDoll(me) && aim.skill !== 1 && s.mode === 'self') {
        const pull = me.binding && aim.skill === 3
        const point = pull ? dollPull(body, me) : dollEnd(body, me, aim.skill)
        if (aim.skill !== 2) arrowFrom(pull ? body : me, point, s.radius)
        show(target, point, s.radius)
        return
      }
    }
    if (s.mode === 'fan') {
      show(cutArea, me, 1)
      cutArea.rotation.y = -Math.atan2(end.y - me.y, end.x - me.x) - Math.PI / 2
      cutArea.material.color.set(color)
      return
    }
    if (me.type === 7 && aim.skill === 0) {
      // The jump out can stop short of a wall. Only its return has a fixed destination.
      arrowFrom(me, end, s.second ? 0.32 : s.radius)
      show(target, end, s.second ? 1 : s.radius)
      return
    }
    if (me.type === 8 && aim.skill < 4) {
      for (const obj of [kiteArrow, kiteTarget, kiteFill]) obj.material.color.set(aim.cancel ? color : 0xffdc89)
      if (s.swap) {
        if (me.kite) {
          arrowFrom(me, me.kite, .27)
          show(kiteTarget, me.kite, .9)
        }
        return
      }
      if (aim.skill === 2) {
        const center = { x: (me.x + end.x) / 2, y: (me.y + end.y) / 2 }
        arrowFrom(me, end, s.width)
        show(target, center, s.radius)
        show(fill, center, s.radius)
        show(kiteTarget, center, .61)
        return
      }
      // Project both paths even on the opening cast, before the copy exists.
      const twin = me.kite ? me : { ...me, ...kiteOrigin(me, end) }
      if (aim.skill === 0) {
        const far = kiteEnd(twin, end)
        arrowFrom(me, end, s.radius)
        arrowFrom(twin.kite, far, s.radius, kiteArrow)
        show(target, end, s.radius)
        show(kiteTarget, far, s.radius)
        return
      }
      show(kiteFill, twin.kite, s.radius)
      show(kiteTarget, twin.kite, s.radius)
    }
    if (follow) {
      if (victim) arrowFrom(me, victim, 0.45)
      return
    }
    if (s.mode === 'circle' || s.mode === 'self' || (me.type === 1 && s.mode === 'dash')) {
      const p = s.mode === 'circle' ? end : me
      show(fill, p, s.radius)
      show(target, p, s.radius)
      if (victim && s.kickRadius) arrowFrom(victim, kickLanding(me, victim), s.kickRadius)
      if (victim && s.target === 'ally' && victim.id !== me.id) arrowFrom(me, victim, 0.32)
      if (me.type === 5 && aim.skill === 1 && !aim.cancel) return { ...p, owner: me.id }
    }
    if (s.mode === 'dash' || s.mode === 'line') {
      arrowFrom(me, end, me.type === 1 && s.mode === 'dash' ? 0.78 : s.radius)
    }
  }
  return {
    update,
    dispose() {
      highlight(null)
      cutEdge.geometry.dispose()
      kickEdge.geometry.dispose()
      kickEdge.material.dispose()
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
        if (u.untargetable || structure(u) || count >= 200) continue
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
  const softMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const { camera, focus, project } = view
  const { scene, terrain, disposeStage } = createStage(team)
  scene.fog = new T.Fog(0xb6e1e0, 55, 86)
  scene.userData.focus = focus
  const fog = createFog(scene, map.size, team)
  const lanterns = createLanterns(scene)
  const actors = new Map()
  const marks = indicators(scene, actors)
  const shadow = shadows(scene)
  const echoes = createStarEchoes(scene)
  const kites = createKiteEchoes(scene)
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
  let controlledId = id,
    lastEvent = -1,
    shake = 0,
    latest = new Map(),
    display = [],
    samples = [],
    lastUpdate = 0,
    elapsed = 0,
    lastPlayer
  const motions = new Map()
  const waveMarks = new Map()
  const markers = []
  function receive(s) {
    fog.update(s.units, s.wards, s.reveals)
    const current = controlledHero(s.units, id)
    if (controlledId !== current.id) lastPlayer = null
    controlledId = current.id
    // Interpolate consecutive server samples, even if several arrive between
    // renders. Starting from the last drawn frame can stall slow clients.
    const previous = latest
    latest = new Map()
    waveMarks.clear()
    samples = []
    markers.length = 0
    const now = s.sampleMs ?? performance.now()
    const gap = now - lastUpdate
    lastUpdate = now
    const blinks = new Set(s.events.filter((e) =>
      e.spell === 'flash' || (e.type === 7 && e.skill === 0 && e.second)).map((e) => e.src))
    for (const u of s.units) {
      if (u.hidden) {
        markers.push(u)
        continue
      }
      latest.set(u.id, u)
      // Q2 consumes the mark on arrival, after the recast key has switched back.
      if (u.qTarget != null) waveMarks.set(u.qTarget, u.recast[0])
      const prev = previous.get(u.id)
      if (prev && prev.type !== u.type) motions.delete(u.id)
      if ((u.windup && !prev?.windup) || (u.airborne && !prev?.airborne)) {
        const m = motions.get(u.id)
        if (m) delete m.start
      }
      // The puppet and its owner exchange places instantly. Never animate
      // them walking through each other or predict across a disguise change.
      const interpolate = prev?.hp && u.hp && prev.type === u.type && gap < 140 && !structure(u) && !blinks.has(u.id) &&
        Math.hypot(u.x - prev.x, u.y - prev.y) < (u.type === 9 ? 0.6 : 9)
      const unit = interpolate || u.airborne || u.kind === 'hero' ? { ...u } : u
      samples.push({ from: interpolate ? prev : u, to: u, unit })
      markers.push(u.type === 8 ? unit : u)
      if (u.id === controlledId && !interpolate) lastPlayer = null
    }
    for (const e of s.events) {
      if (e.id <= lastEvent) continue
      lastEvent = e.id
      fx.event(e, s.units, s.time)
      labels.event(e, latest.get(e.src) ?? previous.get(e.src), latest.get(e.target) ?? previous.get(e.target))
      if (e.src === controlledId && !softMotion.matches) {
        if (e.kind === 'shot') shake = Math.max(shake, .036)
        if (e.kind === 'burst' && (focus.x-e.x)**2 + (focus.y-e.y)**2 < 100)
          shake = Math.max(shake, e.hop ? .052 : .087)
      }
      const swap = e.kind === 'cast' && e.type === 8 && (e.skill === 1 || e.second)
      if (e.kind === 'kite' || swap) kites.cast(e, s.time)
      if (e.kind === 'tideHit' && e.skill === 0 && e.second) {
        if (e.src === controlledId) shake = Math.max(shake, 0.075)
        const a = motions.get(e.src)
        if (a?.start && a.skill === 0 && a.second) {
          a.start = s.time
          a.released = true
          a.duration = 0.17
        }
      }
      if (e.kind === 'cast' || e.kind === 'attack') {
        const caster = latest.get(e.src)
        if (e.kind === 'cast' && e.type === 7 && e.skill === 0) echoes.cast(e, s.time, caster?.returning)
        if (caster?.airborne) continue
        const a = motions.get(e.src) || {}
        // Instant spells may move the caster through the release frame, when
        // the snapshot's cast lock has already expired. Preserve that pose.
        if (e.spell && a.windup && s.time - a.start <= a.windup + 1e-7) continue
        if (e.spell && e.spell !== 'flash' && (caster?.windup || s.time - a.start < a.duration)) continue
        a.start = s.time
        a.skill = e.spell ? (e.spell === 'flash' ? 4 : 5) : e.skill ?? -1
        a.second = !!e.second
        a.swapAngle = swap ? Math.atan2(e.ty - e.y, e.tx - e.x) : undefined
        const base = e.kind === 'cast' && !e.spell
          ? (e.puppet && e.type === 9 ? heroes[9].puppetSkills : heroes[e.type].skills)[e.skill] : null
        const skill = a.second ? base.recast : base
        a.windup = skill?.windup
        a.released = e.flight != null
        a.duration = e.kind === 'cast' ? (castTime(e.type, e.skill, a.second, e.puppet) || 0.1) / contact : a.released ? 0.22 : 0.35
        if (swap) a.duration = e.duration
        if (skill?.dashSpeed && caster) {
          const travel = Math.hypot(e.tx - e.x, e.ty - e.y) / (skill.dashSpeed + caster.speed)
          a.duration = a.second ? Math.max(0.05, travel) : Math.max(0.4, travel + 0.1)
        }
        // The field spin and five cuts extend over the entire untargetable interval.
        if (e.type === 7 && (a.skill === 2 || a.skill === 3)) a.duration = castTime(e.type, e.skill)
        motions.set(e.src, a)
        if (e.kind === 'cast' && e.src === controlledId && e.skill === 2 && e.type !== 5 && !swap) shake = 0.18
      }
      if (e.kind === 'damage' || e.kind === 'lampHit' && e.hp) {
        const a = motions.get(e.target) || {}
        a.hit = s.time
        motions.set(e.target, a)
        if (e.target === controlledId) shake = Math.max(shake, Math.min(0.1, e.value * 0.00033))
      }
    }
  }
  function obscures(u, me) {
    if (!me.hp || me.y > u.y + 0.3 || Math.abs(u.x - me.x) > 4 || Math.abs(u.y - me.y) > 9) return false
    const core = u.kind === 'core'
    const top = project(u.x, u.y, core ? 7 : u.kind === 'inhibitor' ? 3.8 : 6.15)
    const foot = project(u.x, u.y, core ? -3.15 : -1.6)
    const edge = project(u.x + (core ? 3.5 : 1.87), u.y, 2.5)
    const player = project(me.x, me.y, 1.2)
    return (
      player.y >= top.y - 6 &&
      player.y <= foot.y &&
      Math.abs(player.x - (top.x + foot.x) * 0.5) < Math.abs(edge.x - (top.x + foot.x) * 0.5)
    )
  }
  function prepare(t, dt, peek, pan, touchAim, order) {
    const age = Math.max(0, t - lastUpdate / 1000)
    elapsed = Math.min(age, 0.05)
    const weight = clamp(age / 0.05, 0, 1)
    display = []
    let me
    for (const { from, to, unit } of samples) {
      const forced = from.dashing || to.dashing || from.airborne || to.airborne || to.untargetable ||
        (to.castLock && motions.get(unit.id)?.windup)
      if (unit.id === controlledId && !forced && Math.hypot(to.x - from.x, to.y - from.y) < 0.6) {
        const p = playerMotion(lastPlayer, to, order, dt, age, from)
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
      // During a swap both ends travel. Keep the silhouette, thread and
      // charge diamonds on the same interpolated sample as the moving hero.
      if (from !== to && from.kite && to.kite && !!from.kiteField === !!to.kiteField) {
        unit.kite = {
          x: from.kite.x + (to.kite.x - from.kite.x) * weight,
          y: from.kite.y + (to.kite.y - from.kite.y) * weight,
        }
      }
      if (unit.airborne) {
        const fall = clamp(unit.airborne - 0.05 * weight, 0, 1)
        unit.lift = 6.4 * fall * (1 - fall)
      }
      // Show cover based on our position only. An unseen enemy ward must not
      // change the appearance of our hero or report itself through the HUD.
      if (unit.kind === 'hero' && unit.team === team) unit.inBrush = brushAt(unit.x, unit.y) !== -1
      if (unit.id === controlledId) lastPlayer = me = unit
      if (unit.id === peek?.id) peek = unit
      display.push(unit)
    }
    shake *= Math.exp(-dt * 14)
    view.update(t, dt, me, peek, pan, touchAim, shake)
    return me
  }
  function draw(t, dt, state, me, aim, clickMark, orderTarget, selected, hover) {
    const combatTime = state.time + elapsed
    const live = new Set(),
      visible = []
    const [nw, ne, se] = focus.corners
    const onScreen = (x, y) => x >= nw.x - 5 && x <= ne.x + 5 && y >= nw.y - 5 && y <= se.y + 6
    for (const u of display) {
      if (!u.hp || !onScreen(u.x, u.y)) continue
      live.add(u.id)
      let a = actors.get(u.id)
      if (a && a.type !== u.type) {
        scene.remove(a.root)
        a.dispose()
        a = null
      }
      if (!a) {
        a =
          u.kind === 'hero'
            ? createHero(u.type, Number(u.team !== team), isDoll(u))
            : createUnit(u.kind, u.type, u.team === 2 ? 2 : Number(u.team !== team))
        a.hero = u.kind === 'hero'
        a.persistent = a.hero && u.owner == null
        a.type = u.type
        a.x = u.x
        a.y = u.y
        a.yaw = Math.PI / 2 - u.angle
        actors.set(u.id, a)
        scene.add(a.root)
      }
      a.root.visible = !u.untargetable
      if (a.hero) a.root.scale.setScalar(1 + (u.sizePct || 0))
      const px = u.x, py = u.y
      const moving = Math.hypot(px - a.x, py - a.y) > 0.003
      if (moving) a.lastMove = t
      a.x = px
      a.y = py
      const m = motions.get(u.id)
      const angle = u.dashing && m?.swapAngle != null ? m.swapAngle : u.angle
      const delta = Math.PI / 2 - angle - a.yaw
      const acting = u.windup || (m?.start && combatTime - m.start < 0.1)
      const turnSpeed = acting ? 60 : u.id === controlledId ? 44 : 25
      a.yaw += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * turnSpeed))
      a.root.position.set(px, u.lift || 0, py)
      if (!structure(u)) a.root.rotation.y = a.yaw
      const running = !u.windup && !u.airborne && !u.dashing && t - a.lastMove < 0.085
      let attack = 1
      if (u.windup) {
        attack = contact * clamp(1 - (u.windup - elapsed) / u.windupTotal, 0, 1)
      } else if (m?.start) {
        attack = actionProgress(m, combatTime, u, running)
      }
      const opponent = u.windup && u.type === 6 ? latest.get(u.target) : null
      a.update(t, dt, {
        moving: running,
        combatTime,
        attack,
        attackDistance: opponent ? Math.hypot(opponent.x - px, opponent.y - py) : undefined,
        skill: u.windup ? -1 : m?.skill ?? -1,
        second: !u.windup && m?.second,
        hit: m?.hit ? clamp(1 - (combatTime - m.hit) / 0.18, 0, 1) : 0,
        dead: false,
        unit: u,
        deployed: u.type === 9 && u.owner == null && display.some(other => other.owner === u.id && other.kind === 'hero' && other.hp),
        inBrush: u.inBrush,
        obscures: structure(u) && obscures(u, me),
      })
      visible.push(u)
    }
    for (const [key, a] of actors) {
      if (!live.has(key)) {
        // Only player seats persist through death. Summoned IDs are disposable.
        if (a.persistent || (a.hero && latest.has(key))) {
          a.root.visible = false
          continue
        }
        scene.remove(a.root)
        a.dispose()
        actors.delete(key)
      }
    }
    for (const [key, m] of motions) {
      if (combatTime - Math.max(m.start || 0, m.hit || 0) > Math.max(1, m.duration || 0)) motions.delete(key)
    }
    terrain.update(t, me.x, me.y, camera)
    const lampAim = marks.update(me, visible, aim, clickMark, orderTarget, t, selected, hover, elapsed, latest.get(id))
    shadow.update(visible)
    echoes.draw(state.units, combatTime, onScreen)
    kites.draw(markers, combatTime, dt, onScreen)
    lanterns.draw(state.wards, t)
    fx.update(t, dt, visible, combatTime, lampAim, markers)
    renderer.render(scene, camera)
    labels.draw(t, visible, project, waveMarks, controlledId)
  }
  function dispose() {
    for (const a of actors.values()) a.dispose()
    disposeStage()
    fog.dispose()
    lanterns.dispose()
    fx.dispose()
    shadow.dispose()
    echoes.dispose()
    kites.dispose()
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
    home: view.home,
    center: view.center,
  }
}
