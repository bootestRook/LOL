import { Color } from 'three'
import { heroes, starLimit } from '../../shared/data.js'

const { sin, cos, min, PI } = Math
const tau = 2 * PI
const dusk = new Color(0x321c71)
const ease = p => p * (2 - p)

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

function dash(b, e, angle, p) {
  const { x, y, tx, ty, second } = e
  const color = b.magic[e.type], fade = 1 - p
  if (second) {
    // The return is a teleport. There is no hit along the route back.
    b.wave(x, y, 1.35 * fade, color, fade)
    b.light.ring('gate', tx, ty, .15, 1.6 * ease(p), b.gold, fade, p)
    b.pillar(tx, ty, 3.3, .87 * fade, color, fade)
  } else {
    streak(b, x, y, .56, tx, ty, 1.15, .66 * fade, color, fade)
    for (let i = -1; i <= 1; i += 2) {
      const dx = -sin(angle) * .56 * i, dy = cos(angle) * .56 * i
      b.light.line('spark', x + dx, y + dy, .7, tx, ty, 1.15, .13, b.gold, fade)
    }
    b.ink.sweep(tx, ty, 1.08, 1.35, .44, angle - .8 + 2.5 * ease(p), 2.15, color, fade, .92)
  }
  b.flash(tx, ty, 1.15, 1.8 * fade, second ? color : b.gold, fade)
  b.burst(tx, ty, .71, 1.68, color, p, 10, e.id, 'star')
}

// Two crossing pairs then an overhead cut. Anchor all five to the recorded aim
// and simulation clock, even if a slow frame receives several hits at once.
function cuts(b, e, age, angle, r) {
  const { x, y, tx, ty } = e
  const color = b.magic[e.type]
  for (let i = 0; i < 5; i++) {
    const last = i === 4
    const p = (age - i * .2) / (last ? .36 : .29)
    if (p < 0 || p >= 1) continue
    const across = (i % 2 ? -1 : 1) * (last ? 0 : i < 2 ? .85 : .46) * r
    const dx = -sin(angle) * across, dy = cos(angle) * across
    const start = last ? 2.18 : i % 2 ? 1.65 : .52
    const end = last ? .53 : 2.17 - start
    const sx = x + dx, sy = y + dy, travel = ease(min(1, .28 + 3 * p))
    const px = sx + (tx - dx - sx) * travel
    const py = sy + (ty - dy - sy) * travel, h = start + (end - start) * travel
    const tint = last || i % 2 ? b.gold : color
    const fade = 1 - p * p
    streak(b, sx, sy, start, px, py, h, (last ? 1.2 : .67) * (1 - p), tint, fade)
    b.flash(px, py, h, (last ? 2.5 : 1.68) * fade, tint, fade, p * PI)
    b.burst((x + tx) / 2, (y + ty) / 2, .85, r, tint, p, last ? 15 : 5, e.id + i)
  }
}

export function drawStars(b, e, age, p, angle, r) {
  if (e.skill === 0) return dash(b, e, angle, p)
  if (e.skill === 2) return cuts(b, e, age, angle, r)
  const { x, y } = e
  const color = b.magic[e.type], fade = 1 - p
  if (e.skill === 3) {
    const size = r * (.33 + .67 * ease(p))
    const a = p * tau
    b.ink.sweep(x, y, .88, size, .86, a, 4.3, color, 1 - p * p, .91)
    b.light.sweep(x, y, .88, size, .22, a, 4.2, b.gold, 1 - p * p, .91)
    b.flash(x + cos(a) * size, y + sin(a) * size, 1.33, 1.9 * fade, color, fade)
    b.wave(x, y, size, color, fade)
  } else {
    b.wave(x, y, 1.7 * fade, b.gold, fade, .17 + 1.3 * p)
    b.flash(x, y, 1.5, 2.2 * sin(PI * p), b.gold, fade)
  }
}

export function starGround(b, u, t) {
  const color = b.magic[u.type], ally = u.team === b.team
  const edge = ally ? b.gold : b.teamColors[1]
  if (u.anchor) {
    const { x, y } = u.anchor
    const pulse = .91 + .09 * cos(t * 5)
    b.ink.ring('disc', x, y, .12, 1.06, dusk, .84)
    const arc = tau * u.recast[0] / heroes[u.type].skills[0].window
    b.ink.sweep(x, y, .14, 1.1, .19, arc - PI / 2, arc, u.returning ? edge : color, 1)
    b.tell.ring('boundary', x, y, .15, 1.05, edge, .92)
    b.tell.ring('star', x, y, .17, .84 * pulse, edge, .98)
    b.pillar(x, y, 1.9 * pulse, .5, color, .68)
  }
  if (!u.field) return
  const { x, y, time } = u.field
  const r = heroes[u.type].skills[3].radius
  const fade = min(1, time * 6)
  b.ink.ring('disc', x, y, .1, r, dusk, .54 * fade)
  b.ink.ring('gate', x, y, .13, r * .9, color, .74 * fade, -time * .52)
  b.ink.ring('ripple', x, y, .14, r, ally ? color : edge, fade)
  b.tell.ring('boundary', x, y, .15, r, edge, fade)
  // One revolution of the hand over the lifetime of the field.
  const a = -PI / 2 - time * tau / 3
  const px = x + cos(a) * r, py = y + sin(a) * r
  b.ink.line('spark', x, y, .16, px, py, .16, .13, edge, .85 * fade)
  b.flash(px, py, .19, .97, edge, fade)
}

export function starStatus(b, u, t) {
  const { x, y, stars, field } = u
  const color = b.magic[u.type], ready = stars === starLimit
  for (let i = 0; i < stars; i++) {
    const a = t * 1.7 + i * tau / starLimit
    const px = x + cos(a) * 1.17, py = y + sin(a) * 1.17
    const h = .82 + .27 * sin(a)
    b.ink.sprite('shard', px, py, h, .41, ready ? b.gold : color, 1, 0, .58)
    b.light.sprite('glow', px, py, h, .85, ready ? b.gold : color, .86)
  }
  if (u.empower) {
    b.light.sweep(x, y, 1.43, 1.17, .14, t * 4, 3.6, b.gold, 1, .62)
    b.flash(x + cos(t * 4) * 1.17, y + sin(t * 4) * 1.17, 1.74, .85, b.gold, 1)
  }
  if (field?.guard && Math.hypot(x - field.x, y - field.y) <= heroes[u.type].skills[3].radius) {
    b.ink.sprite('shield', x, y, 1.21, 3.07, color, .62)
  }
}
