import { heroes } from '../../shared/data.js'
import { drawSummoner } from './summons.js'
import { drawArtisan, lanternRing } from './lanterns.js'
import { drawTide } from './tides.js'
import { drawStars } from './stars.js'

const { sin, cos, PI, min, max, atan2 } = Math
const tau = 2 * PI
const clamp = t => min(1, max(0, t))
const ease = t => t * (2 - t)
const castLifetime = [
  [.46, .56, .84, 1.05],
  [.55, .62, 2.32, 1.34],
  [.96, .63, 1.79, .96],
  [.54, .85, 1.02, .88],
  [.77, .93, 3.73, 1.15],
  [.25, .46, .25, .83],
  [null, .25, .25, .58],
  [.42, .38, 1.16, .46],
]
const spellLifetime = { flash: .53, heal: 1.5, barrier: .58, ghost: .8, ignite: .55, exhaust: .72, smite: .48, cleanse: .7 }
const secondLifetime = [.92, .52, 0, .6]
export function castDuration(e) {
  if (e.spell) return spellLifetime[e.spell]
  if (e.type === 6 && e.skill === 0 && !e.second) {
    const q = heroes[e.type].skills[0]
    return q.windup + Math.hypot(e.tx - e.x, e.ty - e.y) / q.projectileSpeed
  }
  return e.type === 6 && e.second ? secondLifetime[e.skill] : castLifetime[e.type][e.skill]
}

// The rim follows the exact server radius. Red edges warn about hostile zones.
function field(b, e, glyph, x, y, radius, alpha, spin, harmful = true) {
  const color = b.magic[e.type]
  const danger = harmful && e.team !== b.team
  const border = danger ? b.teamColors[1] : color
  b.ink.ring('disc', x, y, .09, radius, b.shade, .37 * alpha)
  b.ink.ring('disc', x, y, .10, radius, border, (danger ? .24 : .11) * alpha)
  b.ink.ring('ripple', x, y, .12, radius, border, .78 * alpha)
  b.tell.ring('boundary', x, y, .13, radius, danger ? border : b.ice, (danger ? 1 : .71) * alpha)
  b.light.ring('boundary', x, y, .14, radius, danger ? b.gold : b.white, .47 * alpha)
  b.ink.ring(glyph, x, y, .14, radius*.88, color, .56 * alpha, spin)
  b.light.ring(glyph, x, y, .15, radius*.88, b.white, .28 * alpha, spin)
}

// These rails stay on the ground through both passes of a returning strike.
function corridor(b, e, r, angle, fade) {
  const { x, y, tx, ty, team, type } = e
  const color = team === b.team ? b.magic[type] : b.teamColors[1]
  const cx = (x + tx) / 2, cy = (y + ty) / 2
  const length = Math.hypot(tx-x, ty-y)
  b.ink.stamp('spark', cx, cy, .13, length, 2*r, angle, color, fade*.15)
  for (let i = -1; i <= 1; i += 2) {
    const dx = -sin(angle)*r*i, dy = cos(angle)*r*i
    b.tell.stamp('spark', cx+dx, cy+dy, .15, length, .11, angle, color, .85*fade)
    b.light.stamp('spark', cx+dx, cy+dy, .16, length, .055, angle, b.white, .42*fade)
  }
}

function dash(b, e, r, p, angle) {
  const { x, y, tx, ty, type, id } = e
  const color = b.magic[type], fade = 1 - p
  const width = type === 1 ? .93 : r
  if (type !== 1) corridor(b, e, width, angle, fade)
  for (let i = -1; i <= 1; i++) {
    const dx = -sin(angle)*width*i*.75, dy = cos(angle)*width*i*.75
    const h = 1.22 - i*i*.68
    b.ink.line('spark', x+dx, y+dy, h, tx+dx, ty+dy, h, width*.36, color, fade)
    b.light.line('spark', x+dx, y+dy, h, tx+dx, ty+dy, h, width*.11, b.white, fade)
  }
  b.light.line('plume', tx, ty, .63, x, y, .63, width*2, color, .59*fade, .2)
  if (type === 0) {
    const edge = angle - .95 + 2.8*ease(p)
    b.ink.sweep(tx, ty, 1.08, 1.68, .65, edge, 2.62, color, fade, 1.5)
    b.light.sweep(tx, ty, 1.08, 1.64, .25, edge, 2.5, b.white, fade, 1.5)
    b.burst(tx, ty, .64, 1.85, color, p, 9, id)
  } else if (type === 1) {
    b.wave(x, y, r * ease(clamp(p*2)), color, fade)
    b.flash(x, y, .73, 3*fade, b.gold, fade)
    b.burst(x, y, .44, r*1.25, color, p, 18, id, 'wing')
  } else {
    b.ink.sweep(tx, ty, .72, r+.24*p, .52, angle+1.6, 3.2, color, fade)
    b.ink.sweep(tx, ty, .72, r+.24*p, .52, angle-1.6, -3.2, color, fade)
    b.burst(tx, ty, .2, 2.2, b.gold, p, 18, id)
    b.wave(tx, ty, r, color, fade)
  }
}

function spin(b, e, r, p) {
  const { x, y, type, id } = e
  const color = b.magic[type]
  b.wave(x, y, r * (.51 + .49*ease(p)), color, 1-p)
  for (let i = 0; i < 2; i++) {
    const a = p * tau + PI * i
    const radius = r * (.67 + .33*ease(p))
    const h = i ? .4 : 1.07
    b.ink.sweep(x, y, h, radius, .85, a, 3.7, color, 1-p*p, .51)
    b.light.sweep(x, y, h, radius, .32, a, 3.5, b.ice, 1-p*p, .51)
    b.flash(x+cos(a)*radius, y+sin(a)*radius, h+.25, 1.26, b.ice, 1-p)
  }
  b.burst(x, y, .49, r*1.15, color, p, 17, id)
}

function projectile(b, e, r, age, p, angle) {
  const { x, y, tx, ty, type, id } = e
  const color = b.magic[type], fade = 1-p*p
  const delay = type === 0 ? .3 : type === 1 ? .15 : type === 2 ? .18 : .2
  const f = clamp(age/delay), q = (age-delay)/(castLifetime[type][e.skill]-delay)
  const px = x + (tx-x)*f, py = y + (ty-y)*f
  const hot = type === 0 || type === 1 ? b.gold : type === 2 ? b.ice : b.pink
  const w = type === 0 ? 1.7 : 1
  const tail = clamp(q)
  const bx = x+(tx-x)*tail, by = y+(ty-y)*tail
  corridor(b, e, r, angle, clamp(1 - q*2.4))
  b.ink.line('plume', px, py, 1.1, bx, by, 1.3, w*.82, color, fade, w*.24)
  b.light.line('plume', px, py, 1.1, bx, by, 1.3, w*.37, hot, fade, .05)
  b.flash(px, py, 1.1, w*1.43, color, fade, angle)
  if (type === 0) {
    b.ink.stamp('sword', px-1.2*cos(angle), py-1.2*sin(angle), 1.12, 4.75, 1.22, angle, b.ice, fade)
    for (let sign = -1; sign <= 1; sign += 2) {
      const cx = px-r*cos(angle), cy = py-r*sin(angle)
      b.ink.sweep(cx, cy, .78, r*1.24, .52, angle, sign*2.13, color, fade, -.9)
      b.light.sweep(cx, cy, .78, r*1.23, .19, angle, sign*1.94, b.white, fade, -.9)
      const dx = sin(angle)*r*.57*sign, dy = -cos(angle)*r*.57*sign
      b.light.line('spark', bx+dx, by+dy, .37, px+dx, py+dy, .8, .13, b.ice, fade)
    }
  } else if (type === 1) {
    b.ink.stamp('wing', px, py, .97, 2.65, 1.55, angle, b.gold, fade)
    b.light.stamp('wing', px, py, .98, 2.06, .96, angle, b.white, fade)
    b.burst(px, py, .84, 1.5, color, p, 10, id, 'wing')
  } else if (type === 2) {
    b.ink.sprite('frost', px, py, 1.1, 1.85, b.ice, fade, p*3)
    b.light.sprite('glow', px, py, 1, 3.2, color, fade)
    b.ink.line('spark', x, y, 1, px, py, 1, .21, b.ice, fade)
  } else {
    // Interleaved thorn branches unfurl toward the end of the line.
    for (let i = 0; i <= 18*f; i++) {
      const k = i/18
      const offset = sin(k*PI*4) * r*.75
      const cx = x+(tx-x)*k - sin(angle)*offset
      const cy = y+(ty-y)*k + cos(angle)*offset
      b.ink.stamp('petal', cx, cy, .48+sin(k*tau)*.29, 1.12, .63,
        angle+cos(k*4*PI), i%4 ? color : b.pink, fade)
      b.light.sprite('glow', cx, cy, .7, 1, b.green, .36*fade)
    }
  }
  b.burst(tx, ty, .88, r*1.84, hot, q, 14, id, type === 4 ? 'petal' : 'shard')
}

function rain(b, e, r, age) {
  const { tx, ty, type, id } = e
  const color = b.magic[type]
  field(b, e, 'gate', tx, ty, r, clamp((2.25-age)*3.5), .46*age)
  // Four distinct volleys match the server's four damage ticks.
  for (let n = 0; n < 4; n++) {
    const q = age - .35 - n*.5
    if (q < -.35 || q > .47) continue
    if (q > 0) {
      b.wave(tx, ty, r*ease(clamp(q*3.1)), b.gold, 1-q/.47)
      b.burst(tx, ty, .17, r*.9, color, q/.47, 11, id+n, 'wing')
    }
    for (let i = 0; i < 9; i++) {
      const a = i*2.4+n+.6
      const dx = cos(a)*r*Math.sqrt(i/10), dy = sin(a)*r*Math.sqrt(i/10)
      const x = tx+dx, y = ty+dy
      const t = q - (i%3)*.043
      const height = max(0, -t*24)
      const alpha = clamp(1-t*4.2)
      if (!alpha) continue
      b.ink.line('shard', x+height*.27, y, height, x+(height+2.75)*.27, y, height+2.75, .33, color, alpha, .12)
      b.light.line('plume', x+height*.27, y, height, x+(height+4)*.27, y, height+4, .18, b.gold, alpha, .06)
      if (t > 0) b.flash(x, y, .23, 1.13, b.gold, alpha)
    }
  }
}

function frost(b, e, r, age) {
  const { tx, ty, skill, type, id } = e
  const ult = skill === 2
  const nova = skill === 3
  const delay = nova ? .2 : ult ? 1.05 : .35
  const fade = clamp(1-(age-delay)/.55)
  const f = min(1, age/delay), q = (age-delay)/(castLifetime[type][skill]-delay)
  const color = b.magic[type]
  field(b, e, 'frost', tx, ty, r, fade, nova ? age*2.1 : -age*.64)
  if (nova) {
    const edge = r*(.27 + .73*ease(f))
    for (let i = 0; i < 3; i++) {
      const a = age*6 + tau*i/3
      b.ink.sweep(tx, ty, .49, edge, .36, a, 2.1, b.ice, fade, -.46)
      b.light.sweep(tx, ty, .49, edge, .16, a, 2.1, b.white, fade, -.46)
      b.ink.sprite('frost', tx+cos(a)*edge, ty+sin(a)*edge, .44, .75, b.ice, fade, a)
    }
  }
  if (age < delay) {
    b.wave(tx, ty, (.13+.87*f)*r, b.ice, 1)
    if (ult) {
      const h = 1 + 5*(1-f*f), size = 1.52 + f
      b.light.sprite('glow', tx, ty, h, size*2.1, b.violet, .8)
      b.ink.sprite('disc', tx, ty, h, size, b.ice, 1)
      b.ink.sprite('disc', tx+.22, ty, h+.14, size*.88, b.violet, .88)
      b.light.sprite('frost', tx, ty, h, size*.93, b.ice, .86, age*2)
      b.pillar(tx, ty, h, 1.84, color, .73)
    }
  } else {
    b.flash(tx, ty, .51, r*.86, b.ice, fade)
    b.wave(tx, ty, r*ease(clamp(q*2.3)), b.ice, fade)
    b.burst(tx, ty, .16, r*1.22, b.ice, q, ult ? 28 : 17, id)
    const count = ult ? 12 : 8
    for (let i = 0; i < count; i++) {
      const a = tau*i/count
      const x = tx + cos(a)*r*.63, y = ty + sin(a)*r*.63
      const height = (i%2 ? .53 : .91)*r*sin(PI*Math.sqrt(q))*(nova ? .37 : 1)
      const dx = cos(a)*height*.36, dy = sin(a)*height*.36
      b.ink.line('shard', x, y, .09, x+dx, y+dy, height, .72, color, fade)
      b.light.line('shard', x, y, .09, x+dx, y+dy, height, .45, b.ice, fade)
    }
  }
}

function mountain(b, e, r, age, p) {
  const { x, y, tx, ty, skill, type, id } = e
  const color = b.magic[type]
  if (skill === 1) {
    field(b, e, 'aegis', x, y, r*ease(clamp(p*2.4)), 1-p, .2*p, false)
    b.wave(x, y, r*ease(p), b.gold, 1-p)
    b.pillar(x, y, 5, 2.44, b.gold, 1-p)
    return
  }
  field(b, e, 'aegis', tx, ty, r, 1-p, PI/4)
  if (age < .2) {
    const f = age/.2, h = 3.3*sin(PI*f)
    b.light.line('spark', x, y, 1, tx, ty, 1, 1.66, b.gold, .81)
    b.flash(x+(tx-x)*f, y+(ty-y)*f, h+1, 3.33, b.gold, .97)
    return
  }
  const q = (age-.2)/(castLifetime[type][skill]-.2)
  b.ink.ring('rift', tx, ty, .18, r, b.shade, 1-q)
  b.light.ring('rift', tx, ty, .19, r*.96, b.gold, 1-q)
  b.pillar(tx, ty, 6.5, r*(1-q), b.gold, 1-q)
  b.wave(tx, ty, r*ease(clamp(q*2.2)), color, 1-q)
  b.burst(tx, ty, .13, r*1.13, color, q, 26, id)
  for (let i = 0; i < 10; i++) {
    const a = tau*i/10
    const px = tx+cos(a)*r*.53, py = ty+sin(a)*r*.53
    b.ink.line('spark', tx, ty, .16, px, py, .16, .27, color, 1-q)
    b.light.line('spark', px, py, .16, px+cos(a+.4)*r*.44, py+sin(a+.4)*r*.44, .18, .21, b.gold, 1-q)
  }
}

function flower(b, e, r, age, p) {
  const { tx, ty, type, skill, id } = e
  const color = b.magic[type], ult = skill === 2
  const pulse = ult ? age % 1 : p
  const fade = ult ? clamp((1-p)*5) : 1-p
  field(b, e, 'lotus', tx, ty, r, fade, age*.51)
  b.wave(tx, ty, r*(.24+.76*ease(pulse)), b.green, (1-pulse)*fade)
  b.burst(tx, ty, .58, r*.88, b.pink, pulse, ult ? 21 : 12, id, 'petal')
  b.pillar(tx, ty, 3.3, 2.23, b.green, (1-pulse)*fade)
  for (let i = 0; i < 8; i++) {
    const a = i*tau/8 + age*.51
    const radius = r*(.19 + .61*ease(pulse))
    const x = tx + cos(a)*radius, y = ty + sin(a)*radius
    b.ink.stamp('petal', x, y, .39+.21*sin(a*2), r*.33, r*.21, a, b.pink, .85*fade)
    b.light.sprite('glow', x, y, .43, r*.48, b.pink, .52*fade)
    if (ult) b.pillar(x, y, 3.1, .86, color, .8*fade)
  }
}

function twinWind(b, e, r, age, angle) {
  const { x, y, tx, ty, type, id } = e
  const color = b.magic[type]
  corridor(b, e, r, angle, clamp((.75-age)*7))
  // The second pass follows the original line even when the hero has moved.
  for (let pass = 0; pass < 2; pass++) {
    const t = age - pass*.5
    if (t < 0 || t > .55) continue
    const u = clamp(t/.15)
    const f = pass ? 1-u : u
    const px = x + (tx-x)*f, py = y + (ty-y)*f
    const a = angle + pass*PI
    const h = pass ? 1.55 : .62, alpha = clamp(1-(t-.15)/.32)
    const cx = px-cos(a)*r*.78, cy = py-sin(a)*r*.78
    b.ink.sweep(cx, cy, h, r, .56, a+1.58, 3.16, color, alpha, .68)
    b.ink.sweep(cx, cy, h, r, .56, a-1.58, -3.16, color, alpha, -.68)
    b.light.sweep(cx, cy, h, r, .2, a+1.58, 3.16, b.white, alpha, .68)
    b.light.sweep(cx, cy, h, r, .2, a-1.58, -3.16, b.white, alpha, -.68)
    b.light.line('plume', px, py, h, pass ? tx : x, pass ? ty : y, h, 1.13, color, alpha*.66, .04)
    b.burst(pass ? x : tx, pass ? y : ty, h, r*1.48, color, (t-.15)/.4, 8, id+pass)
  }
}

function firefly(b, e, r, age) {
  const { tx, ty, type, id } = e
  const color = b.magic[type], f = clamp(age/.7)
  const p = clamp((age-.7)/.64)
  field(b, e, 'gate', tx, ty, r, 1-p, -.75*age)
  if (age < .7) {
    const h = 1.94 + 1.21*(1-f)**2
    b.ink.sprite('feather', tx, ty, h, 1.34, color, 1, .72, 1.43)
    b.light.sprite('feather', tx, ty, h, .99, b.gold, 1, .72, 1.51)
    b.wave(tx, ty, r*(1-.92*f), b.gold, .98)
    for (let i = 0; i < 6; i++) {
      const a = i*tau/6 + 2.45*f
      const px = tx + cos(a)*r*(1-f), py = ty + sin(a)*r*(1-f)
      b.flash(px, py, .34+sin(i*7+f*4)*.17, .57, b.gold, .83, a)
    }
  } else {
    b.wave(tx, ty, r*ease(clamp(p*2.8)), b.gold, 1-p)
    b.pillar(tx, ty, 5.2, 3.1*(1-p), color, 1-p)
    b.flash(tx, ty, .96, 2.9*(1-p), b.gold, 1-p)
    b.burst(tx, ty, .29, r*1.31, color, p, 16, id, 'feather')
  }
}

function roar(b, e, r, p) {
  const { x, y, type, id } = e
  const color = b.magic[type], f = ease(clamp(p*2.33)), alpha = 1-p
  field(b, e, 'rift', x, y, r, alpha, id)
  b.wave(x, y, r*f, b.gold, alpha)
  b.wave(x, y, r*ease(p), color, alpha)
  b.burst(x, y, .23, r*1.1, b.gold, p, 17, id)
  const h = 2.81 + 1.47*ease(p)
  const size = 1.51 + 1.09*f
  const back = y - .86
  b.light.sprite('glow', x, back, h, size*1.46, color, alpha*.77)
  b.ink.sprite('lion', x, back, h, size, b.shade, alpha)
  b.ink.sprite('lion', x, back, h, size*.96, b.gold, alpha)
  b.light.sprite('lion', x, back, h, size*.96, b.gold, alpha*.54)
}

function breeze(b, e, r, p) {
  const { tx, ty, type } = e
  const color = b.magic[type], alpha = 1 - p*p
  field(b, e, 'lotus', tx, ty, r, (1-p)*.74, p, false)
  b.wave(tx, ty, r*ease(clamp(p*3.2)), b.green, 1-p)
  for (let i = 0; i < 4; i++) {
    const a = i*PI/2 + p*4.8
    const edge = (.91-.2*p)*r
    const h = .6 + 1.65*p
    b.ink.sweep(tx, ty, h, edge, .35, a, 1.91, color, alpha, .93)
    b.light.sweep(tx, ty, h, edge, .12, a, 1.91, b.green, alpha, .93)
  }
  for (let i = 0; i < 17; i++) {
    const a = i*2.4 + p*4.8, edge = r*(.39+(i%6)*.091)
    const px = tx + cos(a)*edge, py = ty + sin(a)*edge
    const h = .39 + p*(1.76 + i%3)
    b.ink.sprite('petal', px, py, h, .47, i%3 ? b.pink : b.green, alpha, a, .5)
    b.light.sprite('glow', px, py, h, .84, b.green, alpha*.43)
  }
}

export function drawCast(b, e, age, p) {
  if (e.spell) return drawSummoner(b, e, p)
  const { type, skill } = e
  const { mode, radius } = heroes[type].skills[skill]
  const angle = atan2(e.ty-e.y, e.tx-e.x)
  if (type === 7) {
    if (skill === 2) corridor(b, e, radius, angle, clamp((.9-age)*9))
    return drawStars(b, e, age, p, angle, radius)
  }
  if (type === 6) return drawTide(b, e, age, p, angle)
  if (type === 5 && skill === 2) field(b, e, 'gate', e.tx, e.ty, radius, 1, .19*(age-.25))
  else if (type === 5) drawArtisan(b, e, age, p, radius)
  else if (skill === 3 && type === 0) twinWind(b, e, radius, age, angle)
  else if (skill === 3 && type === 1) firefly(b, e, radius, age)
  else if (skill === 3 && type === 3) roar(b, e, radius, p)
  else if (skill === 3 && type === 4) breeze(b, e, radius, p)
  else if (mode === 'dash') dash(b, e, radius, p, angle)
  else if (mode === 'line') projectile(b, e, radius, age, p, angle)
  else if (type === 0) spin(b, e, radius, p)
  else if (type === 1) rain(b, e, radius, age)
  else if (type === 2) frost(b, e, radius, age)
  else if (type === 3) mountain(b, e, radius, age, p)
  else flower(b, e, radius, age, p)
}

// A fresh volley carries the end of the whole storm. Rotate continuously
// across group boundaries, including when rejoining an active battle.
export function drawStorm(b, e, remaining) {
  const radius = heroes[e.type].skills[2].radius
  const age = 8-remaining
  const alpha = clamp(remaining*2)
  field(b, e, 'gate', e.x, e.y, radius, alpha, .19*age)
  lanternRing(b, e, radius, age, alpha)
}
