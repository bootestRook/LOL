import { Color } from 'three'
import { heroes } from '../../shared/data.js'
import { dollPull, silkLines } from '../../shared/silk.js'

const { cos, sin, min, max, PI } = Math
const { skills, puppetSkills } = heroes[9]
const red = new Color(0xf93340)
const lacquer = new Color(0x5c0c26)
const ease = t => t * (2 - t)

function thread(b, x, y, z, tx, ty, tz, w, fade) {
  b.ink.line('silk', x, y, z, tx, ty, tz, w * 1.35, lacquer, .84 * fade)
  b.ink.line('silk', x, y, z, tx, ty, tz, w, red, fade)
  b.light.line('silk', x, y, z, tx, ty, tz, w * .42, b.gold, fade)
}

function porcelain(b, x, y, z, size, fade) {
  b.light.sprite('glow', x, y, z, size * 1.8, red, .75 * fade)
  b.ink.sprite('porcelain', x, y, z, size * 1.14, lacquer, fade)
  b.ink.sprite('porcelain', x, y, z, size, b.white, fade)
}

export function drawMask(b, e, p) {
  const { x, y } = e
  const broken = e.kind === 'breakPuppet'
  const fade = 1 - p
  const h = broken ? 1.35 : 1.21 + ease(p)
  if (broken) {
    b.ink.sprite('smoke', x, y, h, 2.74 + p, b.shade, fade)
    b.burst(x, y, h, 1.79, red, p, 14, e.id)
    if (!b.reduced) b.burst(x, y, h, 2.17, b.shade, p, 9, e.id + 3, 'quill')
  } else {
    b.wave(x, y, 1.89 * fade, b.gold, fade, .16 + p)
    b.burst(x, y, h, 1.52, b.gold, fade, 10, e.id)
  }
  porcelain(b, x, y, h, broken ? fade * 1.55 : 1.51, broken ? max(0, 1 - 4 * p) : 1 - p * p)
}

function quills(b, e, age, p) {
  const f = min(1, age / skills[3].windup)
  const fade = 1 - p * p
  for (const [start, end] of silkLines(e, { x: e.tx, y: e.ty }, 3)) {
    const dx = end.x - start.x, dy = end.y - start.y
    const a = Math.atan2(dy, dx)
    const x = start.x + dx * f, y = start.y + dy * f
    const tail = max(0, f - .72 * fade)
    const tx = start.x + dx * tail, ty = start.y + dy * tail
    const h = .92 + .35 * sin(PI * f)
    b.ink.line('plume', x, y, h, tx, ty, 1.2, .51, red, fade, .08)
    b.light.line('spark', tx, ty, 1.2, x, y, h, .11, b.gold, fade)
    b.ink.stamp('shard', x, y, h, 1.65, .69, a, lacquer, fade)
    b.ink.stamp('quill', x, y, h + .02, 1.51, .61, a, b.white, fade)
    b.light.sprite('glow', x, y, h, 1.44, b.gold, .61 * fade)
  }
}

function scissors(b, e, p) {
  const fade = 1 - p
  const mx = (e.x + e.tx) / 2, my = (e.y + e.ty) / 2
  for (const [s, end] of silkLines(e, { x: e.tx, y: e.ty }, 1)) {
    thread(b, s.x, s.y, .87, end.x, end.y, .87, .17 * (1 - p * p), fade)
    b.ink.line('spark', s.x, s.y, .87, end.x, end.y, .87, .113 * fade, b.gold, fade)
    b.light.line('spark', s.x, s.y, .87, end.x, end.y, .87, .61 * fade, red, .72 * fade)
    const t = ease(p)
    b.flash(end.x + (s.x - end.x) * t, end.y + (s.y - end.y) * t, .87, .91, b.gold, fade)
  }
  b.flash(mx, my, .87, 2.1 * fade, b.gold, fade, .64)
  if (!b.reduced) b.burst(mx, my, .87, 1.62, red, p, 9, e.id)
}

function vanish(b, e, age) {
  // Fade at the old position first. No trail or arrival mark during concealment.
  const arrive = age >= skills[2].recovery
  const x = arrive ? e.tx : e.x, y = arrive ? e.ty : e.y
  const p = arrive ? (age - skills[2].recovery) / .44 : age / skills[2].recovery
  const fade = 1 - p
  b.ink.sprite('smoke', x, y, .91, 2.72 + p, b.shade, fade)
  b.burst(x, y, 1.01, 1.93, red, p, 12, e.id, 'quill')
  if (!b.reduced) b.burst(x, y, 1.15, 1.79, b.shade, p, 8, e.id + 1)
  if (arrive) b.flash(x, y, .72, 2.12 * fade, b.gold, fade)
  else porcelain(b, x, y, 1.38 + p * .68, 1.35, fade)
}

function slow(b, e, p) {
  const { x, y } = e
  const { radius } = puppetSkills[1]
  const fade = 1 - p
  b.tell.ring('boundary', x, y, .14, radius, e.team === b.team ? b.gold : b.teamColors[1], fade)
  b.wave(x, y, radius * ease(min(1, p * 2)), red, fade)
  for (let i = 0; i < 3; i++) {
    const a = 2 * PI * i / 3 + ease(p) * PI
    b.ink.sweep(x, y, .52, radius, .42, a, 2.4, red, fade, .62)
    b.light.sweep(x, y, .54, radius, .13, a, 2.4, b.gold, fade, .62)
  }
}

// The warning winds up once. Only actual pulses contract the threads.
export function drawKnot(b, e, p) {
  const { x, y, beat = 0 } = e
  const warning = e.kind === 'cast'
  if (warning && !b.units.some(u => u.id === e.src && u.binding > 0)) return
  const fade = warning ? p : 1 - p
  const r = puppetSkills[1].recast.radius * (warning ? 1 : 1 - .65 * ease(p))
  for (let i = 0; i < 3; i++) {
    const a = (i + beat / 3) * PI / 3
    const dx = cos(a) * r, dy = sin(a) * r
    const h = .26 + .29 * beat
    thread(b, x - dx, y - dy, h, x + dx, y + dy, h + .38, .14, fade)
    b.light.sprite('star', x + dx, y + dy, h + .38, .64, b.gold, fade)
    if (!warning && !b.reduced) {
      b.ink.sweep(x, y, h + .37, r, .23, 2 * a + p * PI, 2.84, red, fade, .64)
      b.light.sweep(x, y, h + .37, r, .08, 2 * a + p * PI, 2.84, b.gold, fade, .64)
    }
  }
  if (!warning) b.wave(x, y, r, b.gold, fade, .21 + .3 * beat)
}

// Only a full W swap draws two crossing trails. Beyond swap range only
// the puppet moves, and while binding only the owner moves.
function transfer(b, e, p) {
  const { x, y, tx, ty } = e
  const swap = e.skill === 3 && !e.pull, dash = e.skill === 2
  const fade = 1 - p, f = ease(min(1, p * 2.66))
  if (dash && e.binding) {
    b.wave(x, y, 1.53 * fade, b.gold, fade)
    return
  }
  const near = swap && e.binding ? dollPull({ x: tx, y: ty }, e) : e
  const dx = tx - near.x, dy = ty - near.y
  const a = Math.atan2(dy, dx)
  const px = x + dx * f, py = y + dy * f
  if (dash) {
    b.ink.line('wisp', x, y, .56, tx, ty, 1, 1.8 * fade, lacquer, fade)
    b.ink.line('wisp', x, y, .56, tx, ty, 1, 1.4 * fade, red, fade)
    b.light.line('needle', x, y, .56, tx, ty, 1, .81 * fade, b.gold, fade)
    b.ink.sweep(tx, ty, .74, 1.26, .37, a - .4 + 2 * f, 2.61, red, fade, .58)
  } else {
    if (!swap || !e.binding) {
      thread(b, x, y, .67, tx, ty, 1.34, .15, fade)
      porcelain(b, px, py, 1.24 + .67 * f, 1.16, fade)
    }
    if (swap) {
      thread(b, tx, ty, .67, near.x, near.y, 1.34, .16, fade)
      b.flash(tx - dx * f, ty - dy * f, .67 + .67 * f, 1.64, b.gold, fade)
    }
  }
  const fx = swap && e.binding ? near.x : tx, fy = swap && e.binding ? near.y : ty
  b.flash(fx, fy, .74, 1.76 * fade, b.gold, fade, a)
  if (!b.reduced) b.burst(fx, fy, .83, 1.52, red, p, 8, e.id, 'quill')
}

export function drawSilk(b, e, age, p) {
  if (e.puppet && e.skill === 1) return e.second ? drawKnot(b, e, p) : slow(b, e, p)
  if (e.puppet || e.skill === 0) return transfer(b, e, p)
  if (e.skill === 1) return scissors(b, e, p)
  if (e.skill === 2) return vanish(b, e, age)
  return quills(b, e, age, p)
}
