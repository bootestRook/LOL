import { Color } from 'three'
import { heroes, starLimit, starCutInterval } from '../../shared/data.js'

const { sin, cos, min, PI } = Math
const tau = 2 * PI
const dusk = new Color(0x321c71)
const iris = new Color(0x8246ee)
const lilac = new Color(0xf9aeff)
const frost = new Color(0x4aceff)
const [step, , flurry, ring] = heroes[7].skills
const ease = p => p * (2 - p)

// Forward distance and lateral offset in metres, shared by aim and VFX.
const halfAngle = Math.asin(flurry.radius / flurry.range)
export const cutOutline = [
  [0, -flurry.nearRadius],
  ...Array.from({ length: 25 }, (_, i) => {
    const a = (i / 12 - 1) * halfAngle
    return [flurry.range * cos(a), flurry.range * sin(a)]
  }),
  [0, flurry.nearRadius],
]

// A dark edge below the light keeps each cut legible over pale river stones.
function streak(b, x, y, h, tx, ty, th, width, color, alpha) {
  b.ink.line('spark', x, y, h, tx, ty, th, width * 1.4, dusk, .8 * alpha)
  b.ink.line('spark', x, y, h, tx, ty, th, width, color, alpha)
  b.light.line('spark', x, y, h, tx, ty, th, width * .35, b.white, alpha)
  b.light.line('plume', tx, ty, th, x, y, h, width * 3, color, .58 * alpha)
}

export function drawStarStrike(b, e, p) {
  const { x, y, tx, ty } = e
  const fade = 1 - p
  streak(b, x, y, 1.35, tx, ty, .95, .44 * fade, b.gold, fade)
  b.flash(tx, ty, .95, 1.86 * fade, b.magic[e.type], fade, p * PI)
  b.burst(tx, ty, .95, 1.2, b.gold, p, 7, e.id, 'star')
}

export function drawStarBolt(b, e, h, p, reduced) {
  const { x, y } = e
  const scale = e.targetKind === 'minion' ? .66 : 1
  const tip = h + .27 * scale
  const top = tip + 4.65 * scale
  const front = y + .48 * scale
  const fade = min(1, (1 - p) * 1.6)
  const width = scale * (e.id % 2 ? -1 : 1) * (reduced ? 2.4 : 3 - p * 1.2)
  b.ink.line('boltGlow', x, front, tip, x, front, top, width, iris, fade)
  b.light.line('boltGlow', x, front, tip, x, front, top, width, b.magic[7], fade)
  b.light.line('bolt', x, front, tip, x, front, top, width, b.white, fade)
  b.flash(x, front, tip, 1.72 * scale * (1 - p), lilac, fade, .32)
  if (!reduced) {
    b.wave(x, y, scale * (.34 + 1.23 * ease(p)), lilac, 1 - p)
    b.burst(x, y, h, 1.45 * scale, lilac, p, 8, e.id)
  }
}

export function starSlow(b, u, t) {
  const { x, y } = u
  const fade = min(1, u.ringSlow * 7)
  const r = u.r + .46
  const a = t * 4
  b.ink.ring('disc', x, y, .12, r, dusk, .72 * fade)
  b.light.ring('orbit', x, y, .16, r, frost, fade, a)
  for (let i = 0; i < 2; i++) {
    const dir = a + i * PI
    b.light.sweep(x, y, .38, r, .24, dir, 2.7, b.ice, fade, -.4)
    b.light.sprite('star', x + r * cos(dir), y + r * sin(dir), .2, .5, b.ice, fade)
  }
  const h = .25 + .13 * cos(t * 11)
  b.light.sprite('glow', x, y + r, h, 1.5 * r, frost, .7 * fade)
  b.tell.sprite('slow', x, y + r, h, .78 * r, dusk, fade)
  b.tell.sprite('slow', x, y + r, h, .64 * r, frost, fade)
  b.tell.sprite('slow', x, y + r, h + .05, .54 * r, b.ice, fade)
}

function dash(b, e, angle, p) {
  const { x, y, tx, ty, second } = e
  const color = b.magic[e.type], fade = 1 - p
  if (second) {
    // The return is a teleport. There is no hit along the route back.
    b.wave(x, y, 1.35 * fade, lilac, fade)
    b.light.ring('orbit', tx, ty, .15, 1.6 * ease(p), b.white, fade, p)
    b.pillar(tx, ty, 3.3, 1.45 * fade, color, fade)
    for (let i = 0; i < 3; i++) {
      b.ink.sweep(tx, ty, 1, 1.55 * fade, .32, i * tau / 3 + p * 5, 2.2, lilac, fade, -1.6)
    }
  } else {
    // Keep the brightest strand below the shoulders of the moving silhouettes.
    b.ink.line('wisp', x, y, .36, tx, ty, .8, 1.51 * fade, iris, fade)
    b.light.line('wisp', x, y, .44, tx, ty, .96, 1.17 * fade, lilac, fade)
    streak(b, x, y, .49, tx, ty, .9, .54 * fade, b.white, fade)
    for (let i = -1; i <= 1; i += 2) {
      const dx = -sin(angle) * .65 * i, dy = cos(angle) * .65 * i
      b.light.line('needle', x + dx, y + dy, .63, tx, ty, .96, .36 * fade, b.ice, fade)
    }
    b.ink.sweep(tx, ty, 1.08, 1.35, .44, angle - .8 + 2.5 * ease(p), 2.15, lilac, fade, .92)
  }
  b.flash(tx, ty, 1.15, 1.8 * fade, second ? color : lilac, fade)
  b.burst(tx, ty, .71, 1.68, color, p, 10, e.id, 'star')
}

// Two pairs of crossing cuts and a longer central stroke. Each has a
// fast white edge, a split silk wake and a slower coloured echo.
const strokes = [
  [-.49,  .58, .51, 1.4],
  [ .49, -.58, 1.4, .51],
  [-.78,  .88, 1.28, .72],
  [ .78, -.88, .72, 1.28],
  [   0,    0, 1.47, .53],
]
function cuts(b, e, age, angle, r) {
  const { x, y } = e
  const dx = cos(angle), dy = sin(angle), reach = flurry.range
  const mx = x + dx * reach / 2, my = y + dy * reach / 2
  const color = b.magic[e.type], hostile = e.team !== b.team
  const active = min(1, (flurry.recovery - age) * 6)
  b.tell.stamp('cutFan', mx, my, .12, reach, r * 2, angle,
    hostile ? b.teamColors[1] : color, active * (hostile ? .92 : .7))
  if (active > 0) {
    b.light.ring('glow', x, y, .14, 1.76, iris, .66 * active)
    b.ink.sweep(x, y, .22, .96, .21, age * 6, PI, color, .82 * active, .24)
  }
  for (let i = 0; i < strokes.length; i++) {
    const last = i === 4, t = age - i * starCutInterval
    const p = t / (last ? .6 : .5)
    if (p < 0 || p >= 1) continue
    const [a, z, start, end] = strokes[i]
    const far = Math.sqrt(reach ** 2 - (z * r) ** 2)
    const near = i < 2 || last ? .05 : 2.28
    const sx = x + dx * near - dy * a * r, sy = y + dy * near + dx * a * r
    const tx = x + dx * far - dy * z * r, ty = y + dy * far + dx * z * r
    const f = ease(min(1, .22 + t * 5.8))
    const px = sx + (tx - sx) * f, py = sy + (ty - sy) * f, h = start + (end - start) * f
    const tint = last ? b.gold : i % 2 ? lilac : b.ice
    const fade = 1 - p * p, width = (last ? 2.46 : 1.94) * min(1, (1 - p) * 1.65)
    b.ink.line('wisp', sx, sy, start, px, py, h, width * 1.28, iris, .86 * fade)
    b.ink.line('wisp', sx, sy, start, px, py, h, width, tint, fade)
    b.light.line('wisp', sx, sy, start, px, py, h, width * .82, b.white, .85 * fade)
    b.light.line('glow', px, py, h, sx, sy, start, width * 1.26, color, .64 * fade)
    b.light.line('needle', sx, sy, start, px, py, h, width * .33, b.white, fade)
    b.light.ring('glow', px, py, h, 1.69 * fade, tint, .7 * fade)
    b.light.sprite('star', px, py, h, 1.28 * fade, b.white, fade, p * PI, .48)
    b.flash(mx, my, 1.13, (last ? 2.38 : 1.92) * (1 - p), tint, fade, angle + i * .63)
    b.burst(mx, my, .78, r * .87, tint, p, last ? 16 : 7, e.id + i)
    if (last) {
      for (let j = 0; j < 5; j++) {
        const dir = angle + j * tau / 5
        const len = (1.7 + 1.18 * f) * fade
        b.light.line('wisp', mx + cos(dir) * len, my + sin(dir) * len, 1.13,
          mx, my, .83, 1.62 * fade, j % 2 ? lilac : b.ice, .95 * fade)
      }
    }
  }
}

export function drawStars(b, e, age, p, angle, r) {
  if (e.skill === 0) return dash(b, e, angle, p)
  if (e.skill === 2) return cuts(b, e, age, angle, r)
  const { x, y } = e
  const color = b.magic[e.type], fade = 1 - p
  if (e.skill === 3) {
    // Draw on the actual hit radius. The leading edge finishes one turn as
    // the hero reappears, then just the afterglow fades into the field.
    const f = min(1, age / ring.recovery)
    const a = -PI / 2 + tau * f, span = .18 + tau * f
    const alpha = min(1, fade * 4)
    const px = x + cos(a) * r, py = y + sin(a) * r
    b.ink.sweep(x, y, .28, r + .06, .78, a, span, iris, alpha, .17)
    b.light.sweep(x, y, .31, r + .11, .68, a, span, lilac, alpha, .18)
    b.light.sweep(x, y, .35, r + .1, -.32, a, span * .66, b.ice, alpha)
    b.light.sweep(x, y, .32, r + .07, .19, a, span, b.white, alpha)
    b.light.sweep(x, y, .31, r - .24, .09, a - .22, span * .9, b.white, alpha)
    b.light.stamp('glow', px, py, .37, 1.72, 3.46, a, b.white, alpha)
    b.light.stamp('glow', px, py, .39, .92, 2.36, a, b.white, alpha)
    for (let j = 0; j < 12; j++) {
      const t = j / 12, dir = a - t * span
      const d = r + .37 * sin(j * 47) * t
      b.light.sprite('shard', x + cos(dir) * d, y + sin(dir) * d, .38 + .65 * t,
        .43 * (1 - t), b.white, alpha, dir, .46)
    }
    b.light.ring('glow', x, y, .16, r * .6, color, .56 * fade)
  } else {
    b.wave(x, y, 1.7 * fade, b.gold, fade, .17 + 1.3 * p)
    b.flash(x, y, 1.5, 2.2 * sin(PI * p), b.gold, fade)
  }
}

export function starGround(b, u, t) {
  const color = b.magic[u.type], ally = u.team === b.team
  const edge = ally ? lilac : b.teamColors[1]
  if (u.anchor) {
    const { x, y } = u.anchor
    const alpha = min(1, u.recast[0] * 4)
    const arc = tau * u.recast[0] / step.window
    b.ink.ring('disc', x, y, .12, .97, dusk, .49 * alpha)
    b.ink.sweep(x, y, .14, 1.05, .17, arc - PI / 2, arc, u.returning && ally ? b.gold : edge, alpha)
    b.tell.ring('orbit', x, y, .15, 1, edge, .7 * alpha)
    b.light.ring('glow', x, y, .17, 1.46, lilac, .44 * alpha)
    for (let i = 0; i < 5; i++) {
      const a = i * tau / 5 + t * .9, f = (t * .73 + i * .4) % 1
      b.light.sprite('star', x + cos(a) * .88, y + sin(a) * .88, .22 + f * 1.65,
        .42, b.white, sin(PI * f) * alpha, a)
    }
  }
  if (!u.field) return
  const { x, y, time } = u.field
  const r = ring.radius
  const fade = min(1, time * 6)
  const age = 3 - time
  const drawn = min(1, age / ring.recovery)
  const settled = min(1, Math.max(0, (age - ring.recovery) * 4))
  b.ink.ring('disc', x, y, .1, r, dusk, .32 * fade)
  b.ink.ring('ripple', x, y, .12, r, ally ? iris : edge, .76 * fade * drawn)
  b.ink.ring('sundial', x, y, .13, r * .96, dusk, fade * settled, -time * .15)
  b.tell.ring('orbit', x, y, .15, r * 1.035, ally ? b.white : edge, fade * (.58 + .42 * drawn), time * .42)
  b.light.ring('ripple', x, y, .14, r * 1.02, edge, .42 * fade * drawn)
  const a = -PI / 2 - time * tau / 3
  const px = x + cos(a) * r, py = y + sin(a) * r
  b.light.sweep(x, y, .16, r, .39, a, 1.95, edge, fade * settled)
  b.light.ring('glow', px, py, .18, 1.08, edge, fade * settled)
  b.light.ring('star', px, py, .19, .46, b.white, fade * settled, a)
}

export function starStatus(b, u, t) {
  const { x, y, stars, field } = u
  const color = b.magic[u.type], ready = stars === starLimit
  const fade = min(1, u.starTime * 4)
  if (ready) {
    const pulse = Math.max(0, (u.starTime - 4.44) / .56)
    b.light.ring('ripple', x, y, .19, 1.27 + .94 * (1 - pulse), lilac, pulse)
    b.light.ring('glow', x, y, .15, 2.32, iris, .74 * fade)
    b.ink.ring('sundial', x, y, .17, 1.37, color, .87 * fade, -t * .8)
    b.light.sweep(x, y, .46, 1.28, .31, t * 4, 3.8, lilac, fade, .58)
  }
  for (let i = 0; i < stars; i++) {
    const a = t * .8 + i * tau / starLimit
    const px = x + cos(a) * 1.32, py = y + sin(a) * 1.32
    const h = .26 + .1 * sin(a * 3)
    const size = ready ? .92 : .78
    b.ink.stamp('sword', px, py, h, size, .54, a, dusk, fade)
    b.ink.stamp('sword', px, py, h + .02, size * .88, .45, a, ready ? b.gold : lilac, fade)
    b.light.ring('glow', px, py, h, .68, ready ? lilac : color, .8 * fade)
    b.light.sprite('star', px, py, h, .48, b.white, fade, a)
  }
  if (u.empower) {
    b.light.sweep(x, y, 1.43, 1.17, .14, t * 4, 3.6, b.gold, 1, .62)
    b.flash(x + cos(t * 4) * 1.17, y + sin(t * 4) * 1.17, 1.74, .85, b.gold, 1)
  }
  if (field?.guard && Math.hypot(x - field.x, y - field.y) <= ring.radius) {
    b.ink.sprite('shield', x, y, 1.21, 3.07, color, .41)
  }
}
