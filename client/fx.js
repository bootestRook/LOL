import { Color } from 'three'
import { structure } from '../shared/aim.js'
import { createInk } from './effects/ink.js'
import { castDuration, drawCast } from './effects/casts.js'
import { spellStatus } from './effects/summons.js'
import { drawLamps, drawBlast, drawLampHit } from './effects/lanterns.js'
import { drawBurn, drawShot, drawShotHit, drawStorm } from './effects/artisan.js'
import { drawTideHit, tideStatus } from './effects/tides.js'
import { drawStarBolt, drawStarStrike, starGround, starSlow, starStatus } from './effects/stars.js'
import { drawWeave, drawKiteShard, kiteGround, kiteThread } from './effects/kites.js'
import { drawKnot, drawMask } from './effects/silk.js'
import { drawPuppetLink } from './effects/puppet-link.js'
import { drawFar, drawSweep, drawSweepHit } from './wards.js'

const { sin, cos, PI, min, max } = Math
const tau = 2 * PI
const teamColors = [0x49c4f1, 0xff5446, 0xb48ceb].map((c) => new Color(c))
const magic = [0x26d6bb, 0xff733f, 0x628ff4, 0xe7a253, 0x59d78c, 0xff821e, 0x33cef5, 0xc099ff, 0x66f2cc, 0xff4944].map((c) => new Color(c))
const white = new Color(0xfffaed),
  gold = new Color(0xffdc89),
  ember = new Color(0xf56b21),
  green = new Color(0x9bffbd)
const pink = new Color(0xffabc5),
  ice = new Color(0xb3eaff),
  violet = new Color(0x6955bd),
  shade = new Color(0x141d2c)
const lifetime = {
  mask: 0.52, breakPuppet: 0.63, knot: 0.3,
  attack: 0.3, damage: 0.26, heal: 0.65, death: 1.12, recall: 0.72, spawn: 0.9,
  burn: 2.5, burst: 0.92, sun: 0.92, lampHit: 0.3, sweep: 0.72, weave: 0.44, kiteShard: 0.31,
}
const trailFade = 0.08
const isStarBolt = e => e.kind === 'damage' && e.type === 7 && e.skill === 3
const isTideStrike = e => e.kind === 'attack' && e.type === 6 && e.flight === 0
const isTideLanding = e => e.kind === 'tideHit' && e.skill === 0 && e.second
const tideDash = e => e.type === 6 && e.kind === 'cast' &&
  (e.skill === 0 && e.second || e.skill === 3 && !e.second)
const height = {
  tower: 3.4,
  inhibitor: 2,
  core: 3.5,
  hero: 1.44,
  keg: 0.81,
  melee: 0.72,
  super: 1.08,
  ranged: 0.9,
  cannon: 0.8,
  small: 0.8,
  red: 1.15,
  blue: 1.15,
  dragon: 2.1,
  titan: 2.1,
}
const anchor = (u) => (u ? (height[u.kind] ?? height[u.type]) : 1)
const ease = (t) => t * (2 - t)

export function createEffects(scene) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const faction = scene.userData.team ? [teamColors[1], teamColors[0], teamColors[2]] : teamColors
  const { ink, light, tell, flush, dispose } = createInk(scene)
  const active = [],
    pool = []

  function flash(x, y, h, r, color, alpha, tilt = 0.3) {
    light.sprite('glow', x, y, h, r * 2.2, color, alpha * 0.69)
    ink.sprite('star', x, y, h, r, white, alpha, tilt, 0.76)
    light.sprite('star', x, y, h, r * 0.7, color, alpha * 0.71, tilt + PI / 4)
  }

  // A deterministic spiral distributes the fragments. No per-particle objects.
  function burst(x, y, h, radius, color, p, count, seed, key = 'shard') {
    if (p < 0 || p >= 1) return
    for (let i = 0; i < count; i++) {
      const v = ((i * 73) % 17) / 17
      const f = min(1, p * (1.24 - 0.23 * v))
      const a = i * 2.4 + seed
      const r = (0.44 + v * 0.56) * radius * ease(f)
      const px = x + cos(a) * r,
        py = y + sin(a) * r
      const z = h + radius * f * (1.5 + v * 1.8 - f * 2.8)
      if (z < 0) continue
      const scale = min(0.48, 0.08 + radius * 0.082) * (1 - 0.58 * f)
      const c = i % 3 === 1 ? white : color
      const alpha = 1 - f * f
      ink.sprite(key, px, py, z, scale, c, alpha, a + f * 4, 0.54)
      light.sprite('glow', px, py, z, scale * 3, color, 0.54 * alpha)
    }
  }

  function wave(x, y, r, color, alpha, h = 0.14) {
    ink.ring('ripple', x, y, h, r, color, alpha)
    light.ring('ripple', x, y, h + 0.02, r * 0.97, color, alpha * 0.7)
  }

  function pillar(x, y, h, width, c, alpha) {
    light.line('plume', x, y, 0.12, x, y, h, width, c, alpha, width * 0.77)
    light.line('plume', x, y, 0.12, x, y, h * 1.24, width * 0.19, white, alpha * 0.88)
  }

  const brush = {
    ink,
    light,
    tell,
    anchor,
    flash,
    burst,
    wave,
    pillar,
    magic,
    teamColors,
    white,
    gold,
    green,
    pink,
    ice,
    violet,
    shade,
    team: scene.userData.team,
  }

  // The melee release is already the contact frame. Compress the impact
  // across the blow, then carry sparks through the target as the hand recoils.
  function tideStrike(f, angle, p) {
    const r = min(1.76, f.dist * 0.75)
    const x = f.e.x + cos(angle) * r, y = f.e.y + sin(angle) * r
    const h = min(1.28, max(0.85, f.to * 0.9))
    const core = min(1, max(0, (0.12 - f.age) * 10))
    const travel = ease(p), fade = 1 - p
    const axis = Math.atan2(-sin(angle) * 0.77, cos(angle))
    light.sprite('glow', x, y, h, 2.05 * fade, ember, core)
    ink.sprite('star', x, y, h, 1.66 * fade, gold, core, axis, 0.69)
    light.sprite('star', x, y, h, 1.07 * core, white, core, axis + 0.65)
    ink.sprite('ripple', x, y, h, 0.6 + 1.15 * travel, gold, core * 0.7, axis, 0.42 + 0.2 * p)
    for (let i = -2; i <= 2; i++) {
      const a = angle + i * 0.52, dx = cos(a), dy = sin(a)
      const d = (i % 2 ? 1.46 : 1.07) * travel
      const tip = d + 0.54 * fade
      const lift = sin(i * 4 + f.e.id) * 0.48
      ink.line('spark', x + dx * tip, y + dy * tip, h + lift * tip,
        x + dx * d, y + dy * d, h + lift * d, 0.17 * fade, i % 2 && core > 0.5 ? gold : ember, fade)
    }
  }

  function attack(f, p) {
    const { e, kind, from, to, dist, age } = f
    const { x, y, type, team, flight } = e
    // Keep the last visible position if the target enters fog during flight.
    if (flight && age < flight - 1e-6) {
      const target = brush.units.find((u) => u.id === e.target && u.hp && !u.hidden)
      if (target) {
        f.tx = target.x
        f.ty = target.y
      }
    }
    const { tx, ty } = f
    const angle = Math.atan2(ty - y, tx - x)
    const hero = kind === 'hero',
      tower = kind === 'tower'
    const color = hero ? magic[type] : faction[team]
    if (isTideStrike(e)) return tideStrike(f, angle, p)
    if (hero && type === 7 && e.empowered) return drawStarStrike(brush, e, p)
    const size = tower ? 1.4 : hero || type === 'super' ? 1 : type === 'cannon' ? 0.8 : 0.58
    if (flight === 0 || (dist < 4 && (type === 'melee' || type === 'super' || kind === 'monster'))) {
      const edge = angle + (hero ? ease(p) * 1.87 : (ease(p) - 0.32) * 2.75)
      const r = max(0.7, dist * (hero ? 0.94 : 0.83)) + 0.23 * p
      const slope = (e.id % 2 ? 0.87 : -0.87) * size
      ink.sweep(x, y, from * 0.85, r, size * 0.52, edge, 2.05, color, 1 - p * p, slope)
      light.sweep(x, y, from * 0.85, r, size * 0.14, edge, 1.93, white, 1 - p, slope)
      if (hero) {
        ink.sweep(x, y, from * 0.85, r + 0.12, 0.075, edge - 0.08, 1.46, gold, 1 - p, slope)
        light.sprite('glow', x + cos(edge) * r, y + sin(edge) * r, from * 0.85 + slope * 0.5, size, color, 1 - p)
      }
      return
    }
    const fade = flight ? max(0, (age - flight) / trailFade) : 0
    if (e.kind === 'shot') return drawShot(brush, f, fade)
    const a = flight ? min(1, age / flight) : min(1, p * 1.86)
    const b = max(0, a - 0.63) + (flight ? fade * 0.63 : max(0, p - 0.54) * 1.35)
    const arc = hero ? 0.29 : 0.14
    const px = x + (tx - x) * a,
      py = y + (ty - y) * a,
      ph = from + (to - from) * a + sin(PI * a) * arc
    const bx = x + (tx - x) * b,
      by = y + (ty - y) * b,
      bh = from + (to - from) * b + sin(PI * b) * arc
    const alpha = flight ? 1 - fade : min(1, (1 - p) * 2)
    ink.line('plume', px, py, ph, bx, by, bh, 0.32 * size, color, alpha, 0.04)
    light.line('plume', px, py, ph, bx, by, bh, 0.11 * size, white, alpha, 0.01)
    light.sprite('glow', px, py, ph, size * 1.5, color, alpha)
    ink.sprite('glow', px, py, ph, size * 0.58, white, alpha)
    if (hero && type === 9) {
      ink.stamp('quill', px, py, ph, .88, .46, angle, white, alpha)
      light.line('silk', px, py, ph, bx, by, bh, .052, gold, alpha)
    } else if (hero) {
      const stamp = type === 1 ? 'wing' : type === 2 ? 'shard' : 'petal'
      const tint = type === 1 ? gold : type === 2 ? ice : pink
      ink.stamp(stamp, px, py, ph, type === 1 ? 1.18 : 0.61, 0.44, angle, tint, alpha)
      light.line('spark', px, py, ph, bx, by, bh, 0.13, tint, alpha * 0.66)
    }
    if (tower) {
      light.line('spark', x, y, from, px, py, ph, 0.16, color, 1 - p)
      flash(px, py, ph, 0.95, color, alpha)
    }
  }

  function death(f, p) {
    const { x, y, id, targetKind, targetTeam, targetType } = f.e
    const building = structure({ kind: targetKind })
    const hero = targetKind === 'hero'
    const epic = targetType === 'dragon' || targetType === 'titan'
    const c = faction[targetTeam]
    const size = building ? 4.3 : epic ? 3 : hero ? 2.5 : 1.1
    if (hero || building || epic) {
      wave(x, y, size * ease(p), c, 1 - p)
      pillar(x, y, 8 + p * 4, (1 - p) * size, c, 1 - p)
      flash(x, y, 1 + p * 3, (1 - p) * size, c, 1 - p, p * 2)
      light.ring('gate', x, y, 0.15, size * 0.62, white, 0.63 * (1 - p), p)
    }
    burst(x, y, size * 0.44, size, c, p, building ? 32 : hero || epic ? 19 : 6, id)
  }

  function status(u, t) {
    const { x, y, team, recall, shield, stun, buffs } = u
    const c = faction[team]
    if (recall > 0) {
      const progress = 1 - recall / 4,
        pulse = (t * 1.44) % 1
      ink.ring('disc', x, y, 0.11, 1.9, c, 0.29)
      ink.ring('gate', x, y, 0.14, 1.92, c, 1, t)
      light.ring('gate', x, y, 0.15, 1.75, ice, 0.78, -t * 0.47)
      wave(x, y, 1.82, ice, 0.8 * (1 - pulse), 0.14 + pulse * 2.5)
      pillar(x, y, 3.4 + progress * 4, 2.4, c, 0.56)
      for (let i = 0; i < 7; i++) {
        const a = t * 2 + (i * tau) / 7,
          h = ((t * 0.72 + i / 7) % 1) * 3.9
        light.sprite('star', x + cos(a) * 1.3, y + sin(a) * 1.3, h, 0.48, white, 0.9, 0, 0.62)
      }
    }
    if (shield > 0) {
      ink.sprite('shield', x, y, 1.26, 2.92, c, 0.75)
      light.sprite('shield', x, y, 1.26, 2.93, ice, 0.5)
      for (let i = 0; i < 3; i++) {
        const a = t * 1.8 + (tau * i) / 3
        ink.sweep(x, y, 0.88, 1.31, 0.095, a, 1.33, ice, 0.96, 0.35)
        light.sprite('shard', x + cos(a) * 1.31, y + sin(a) * 1.31, 1.06, 0.37, white, 0.92, 0, 0.6)
      }
    }
    if (stun > 0) {
      const h = anchor(u) + 1.24
      ink.ring('ripple', x, y, h, 0.8, gold, 0.81)
      for (let i = 0; i < 3; i++) {
        const a = t * 5 + (tau * i) / 3
        const px = x + cos(a) * 0.76,
          py = y + sin(a) * 0.76
        ink.sprite('star', px, py, h, 0.55, gold, 1, t)
        light.sprite('glow', px, py, h, 0.85, gold, 0.74)
      }
    }
    if (buffs) {
      spellStatus(brush, u, t)
      for (const key of ['red', 'blue', 'dragon', 'titan']) {
        if (!(buffs[key] > 0)) continue
        const color =
          key === 'red' ? teamColors[1] : key === 'blue' ? teamColors[0] : key === 'dragon' ? gold : violet
        const a = t * 2.5 + (key === 'red' ? 0 : key === 'blue' ? PI : key === 'dragon' ? PI / 2 : -PI / 2)
        ink.sweep(x, y, 0.37, 1, 0.18, a, 1.55, color, 0.9)
        light.sprite('glow', x + cos(a), y + sin(a), 0.37, 0.76, color, 0.92)
      }
    }
  }

  function event(e, units, time) {
    // The blast, fire and rain already show each hit at its correct time.
    if (e.kind === 'damage' && e.type === 5 && e.skill != null && e.skill !== 0 && !e.absorbed) return
    let life = e.kind === 'cast' ? castDuration(e) : e.flight ? e.flight + trailFade : lifetime[e.kind]
    if (e.kind === 'kite') life = e.skill === -1 ? lifetime.attack : castDuration(e)
    if (isTideStrike(e)) life = 0.18
    if (isStarBolt(e)) {
      // Starting on the rim can produce two hits in one tick. Share one bolt.
      const bolt = active.find(f => f.start === time && isStarBolt(f.e) && f.e.src === e.src && f.e.target === e.target)
      if (bolt) {
        if (e.absorbed) bolt.e = e
        return
      }
      life = .38
    }
    // A strike or landing and its damage are emitted back to back. Keep
    // shield feedback without drawing a second generic impact.
    if (e.kind === 'damage' && e.type === 6 && !e.absorbed) {
      const hit = active.at(-1)?.e
      if (hit && hit.id + 1 === e.id && hit.src === e.src && hit.target === e.target &&
        (isTideStrike(hit) || isTideLanding(hit))) return
    }
    if (tideDash(e)) {
      // Switching from pursuit to a ward hop starts a new wake.
      const previous = active.find(f => f.life && f.e.src === e.src && tideDash(f.e))
      if (previous) previous.life = 0
    }
    if (e.kind === 'tideHit') {
      life = e.skill === 2 ? 1.12 : e.skill === 1 ? .61 : .36
      if (e.skill === 0) {
        // End the matching projectile or dash trail at actual contact.
        const cast = active.find(({ e: a }) => a.kind === 'cast' && a.src === e.src &&
          a.skill === 0 && !!a.second === !!e.second)
        if (cast) cast.life = 0
      }
    }
    if (e.kind === 'rain') {
      // Only an actual impact can extend the warning beyond the wind-up.
      const previous = active.find(f => f.e.kind === 'rain' && f.e.src === e.src)
      if (previous) previous.life = 0
      life = e.until - time
    }
    if (!life || (e.kind === 'heal' && e.value < 6)) return
    const f = pool.pop() || {}
    f.e = e
    f.start = e.flight || e.kind === 'lampHit' || e.type >= 5 ? time : undefined
    if (e.kind === 'attack' || e.kind === 'shot' || e.kind === 'damage' || e.kind === 'heal') {
      const target = units.find((u) => u.id === e.target)
      f.to = anchor(target)
      f.critical = target && e.value > target.maxHp * 0.16
      f.major = target && (target.kind === 'hero' || structure(target))
      if (e.kind === 'attack' || e.kind === 'shot') {
        const source = units.find((u) => u.id === e.src)
        f.kind = source?.kind
        f.from = anchor(source)
        f.tx = e.tx
        f.ty = e.ty
        f.dist = Math.hypot(e.tx - e.x, e.ty - e.y)
      } else if (e.kind === 'damage') {
        // Lethal hits remove the unit before the frame is drawn. Use the
        // authoritative impact point and ignore intervening skill damage.
        const shot = active.find(({ e: a, start }) =>
          a.flight && a.kind !== 'tideHit' && a.src === e.src && a.target === e.target && Math.abs(start + a.flight - time) < 1e-6)
        if (shot) {
          shot.tx = e.x
          shot.ty = e.y
          f.to = shot.to
        }
      }
    }
    if (e.kind === 'death' && e.targetKind === 'minion') life = 0.48
    f.life = life
    f.age = 0
    active.push(f)
  }

  function draw(f) {
    const { e, age, life } = f
    const { x, y, team, id } = e
    const p = age / life,
      a = 1 - p
    switch (e.kind) {
      case 'cast':
      case 'kite':
        drawCast(brush, e, age, p)
        break
      case 'weave':
        drawWeave(brush, e, p)
        break
      case 'kiteShard':
        drawKiteShard(brush, e, p)
        break
      case 'mask':
      case 'breakPuppet':
        drawMask(brush, e, p)
        break
      case 'knot':
        drawKnot(brush, e, p)
        break
      case 'tideHit':
        drawTideHit(brush, e, age, p)
        break
      case 'sweep':
        drawSweepHit(brush, e, p)
        break
      case 'attack':
      case 'shot':
        attack(f, p)
        break
      case 'burn':
        drawBurn(brush, e, age, p)
        break
      case 'lampHit':
        drawLampHit(brush, e, p)
        break
      case 'burst':
      case 'sun':
        drawBlast(brush, e, age)
        break
      case 'rain':
        drawStorm(brush, e, age, life - age)
        break
      case 'damage': {
        if (e.type === 5 && e.skill === 0 && !e.absorbed) return drawShotHit(brush, e, f.to, p)
        if (isStarBolt(e)) {
          drawStarBolt(brush, e, f.to, p, reducedMotion.matches)
          if (!e.absorbed) break
        }
        const c = e.absorbed ? ice : f.critical ? gold : faction[team]
        const scale = f.major ? (f.critical ? 1.52 : 0.99) : 0.63
        const lift = f.major ? 0.48 : 0.21
        flash(x, y + lift, f.to + lift, scale * a, c, a, id)
        if (f.major && (e.absorbed || f.critical)) {
          ink.sprite('ripple', x, y + lift, f.to + lift, scale * (0.5 + 1.21 * ease(p)), c, a * 0.85)
          light.sprite('star', x, y + lift, f.to + lift, scale * 1.8 * a, c, a, id * 0.6, 0.22)
        }
        burst(x, y, f.to, scale, c, p, f.major ? 6 : 3, id)
        break
      }
      case 'heal':
        light.sprite('glow', x, y, f.to, 2.5, green, a * 0.63)
        for (let i = -1; i <= 1; i++) {
          ink.sprite('cross', x + i * 0.66, y, f.to + 1.2 * p - i * 0.32, 0.4, green, a)
        }
        break
      case 'death':
        death(f, p)
        break
      case 'recall':
      case 'spawn':
        pillar(x, y, 8, 3 * a, faction[team], a)
        wave(x, y, 2.4 * ease(p), ice, a)
        burst(x, y, 1, 1.8, ice, p, 16, id)
        break
    }
  }

  function update(t, dt, units, time, lampAim, snapshotUnits) {
    brush.units = units
    brush.reduced = reducedMotion.matches
    const focus = scene.userData.focus
    const nearby = (x, y) => !focus || (x - focus.x) ** 2 + (y - focus.y) ** 2 < 42 ** 2
    let write = 0
    for (const f of active) {
      // Several simulation steps may arrive before the next rendered frame.
      if (f.start !== undefined) f.age = max(0, time - f.start)
      if (f.age < f.life) {
        // The storm may land across the map, far outside the caster's camera.
        const e = f.e
        const remote = e.kind === 'cast' && e.type === 5 && e.skill === 2
        if (remote ? nearby(e.tx, e.ty) : nearby(e.x, e.y)) draw(f)
        if (f.start === undefined) f.age += dt
        active[write++] = f
      } else {
        f.e = null
        pool.push(f)
      }
    }
    active.length = write
    // A visible field can outlast sight of the caster. The server checks
    // vision at each marker before sending its coordinates.
    for (const u of snapshotUnits) {
      if (u.type === 7 && (u.anchor || u.field)) starGround(brush, u, t)
      if (u.type === 8) kiteGround(brush, u, reducedMotion.matches ? 0 : t)
      if (u.far && nearby(u.far.x, u.far.y)) drawFar(brush, u.far)
    }
    drawLamps(brush, time, lampAim)
    for (const u of units) {
      if (!u.hp || u.hidden || u.untargetable || !nearby(u.x, u.y)) continue
      if (u.kind === 'hero' || u.stun > 0) status(u, t)
      if (u.sweep) drawSweep(brush, u, reducedMotion.matches ? 0 : t)
      if (u.type === 7) starStatus(brush, u, t)
      if (u.type === 8 && u.kite) kiteThread(brush, u, reducedMotion.matches ? 0 : t)
      if (u.kind === 'hero' && u.owner != null) drawPuppetLink(brush, u, reducedMotion.matches ? 0 : t, snapshotUnits)
      if (u.ringSlow) starSlow(brush, u, reducedMotion.matches ? 0 : t)
      if (u.tideMark != null || u.tideSlow || u.buffs?.omnivamp) tideStatus(brush, u, t)
    }
    flush()
  }

  return { event, update, dispose }
}
