import { Color } from 'three'
import { heroes } from '../../shared/data.js'

const { sin, cos, PI, min, max, atan2, hypot } = Math
const tau = 2 * PI
const clamp = v => min(1, max(0, v))
const ease = p => p * (2 - p)
const deep = new Color(0x173394)
const jade = new Color(0x37edce)
const eddy = new Color(0xae84ff)
const amber = new Color(0xff9838)

function wake(b, x, y, tx, ty, h, w, color, alpha) {
  const a = atan2(ty-y, tx-x), dx = sin(a)*w, dy = -cos(a)*w
  b.ink.line('plume', tx, ty, h, x, y, h*.62, w*1.33, deep, alpha*.77, w*.52)
  b.light.line('plume', tx, ty, h, x, y, h*.62, w, color, alpha*.72, w*.27)
  for (let side = -1; side <= 1; side += 2) {
    const px = tx+dx*side*.28, py = ty+dy*side*.28
    const ex = x+dx*side*.62, ey = y+dy*side*.62
    b.ink.line('spark', ex, ey, .27, px, py, h, w*.27, color, alpha*.76)
    b.light.line('spark', ex, ey, .3, px, py, h, w*.08, b.white, alpha*.82)
    b.ink.stamp('crest', px, py, h, w*1.62, side*w, a, b.ice, alpha)
  }
}

function waveShot(b, e, age, angle) {
  const { x, y, tx, ty } = e
  const { radius, projectileSpeed, windup } = heroes[e.type].skills[0]
  const color = b.magic[e.type]
  const dx = cos(angle), dy = sin(angle)
  const h = 1.23
  if (age < windup) {
    const p = age / windup, reach = .38 + .44*p*p
    const px = x+dx*reach, py = y+dy*reach
    b.light.sprite('glow', px, py, h, 1.53*p, color, p)
    b.ink.sprite('undertow', px, py, h, 1.12-.47*p, b.ice, p, -4*p)
    b.light.sprite('glow', px, py, h, .8*p*p, b.gold, p)
    return
  }
  // The bright core leaves the palm and meets the simulated wavefront.
  const travel = (age-windup)*projectileSpeed
  const d = min(hypot(tx-x, ty-y), travel + .82*max(0, 1-travel/1.6))
  const px = x+dx*d, py = y+dy*d
  const tail = min(d, 2.35)
  const ex = px-dx*tail, ey = py-dy*tail
  b.ink.line('plume', px, py, h, ex, ey, h, 2.6*radius, deep, .8, .04)
  b.light.line('plume', px, py, h, ex, ey, h, 2*radius, jade, .93, .03)
  // Two ribbons twist tightly around the moving core, leaving the ground clear.
  for (let side = -1; side <= 1; side += 2) {
    let ax = px, ay = py, ah = h
    for (let i = 1; i <= 7; i++) {
      const f = i/7, r = radius*side*sin(PI*f**.66)*(.99-.33*f)
      const a = f*4.1-age*17
      const bx = px-dx*tail*f-dy*r*cos(a), by = py-dy*tail*f+dx*r*cos(a), bh = h+r*sin(a)
      b.ink.line('plume', ax, ay, ah, bx, by, bh, .18*(1-f)+.06, b.ice, 1-f*.75)
      ax = bx
      ay = by
      ah = bh
    }
  }
  b.ink.sprite('disc', px, py, h, radius*1.86, deep, .9)
  b.ink.sprite('undertow', px, py, h, radius*2.22, jade, 1, -age*15)
  b.light.sprite('glow', px, py, h, radius*3.75, color, .87)
  b.ink.sprite('disc', px, py, h, radius*1.14, b.gold, 1)
  b.flash(px, py, h, radius*1.5, b.gold, 1, age*3)
}

export function drawTide(b, e, age, p, angle) {
  const { x, y, type, skill, second } = e
  if (skill === 0 && !second) return waveShot(b, e, age, angle)
  const color = b.magic[type], fade = 1-p
  if (skill === 1 && second) {
    const r = heroes[type].skills[1].recast.radius
    const size = r*(1-.86*ease(p))
    b.ink.ring('disc', x, y, .16, size, deep, .5*fade)
    b.ink.ring('undertow', x, y, .18, size, b.violet, .76*fade, p*4)
    b.light.ring('undertow', x, y, .19, size*.97, eddy, .59*fade, p*4-.13)
    b.wave(x, y, r*(1-p), eddy, fade)
    return
  }
  const u = b.units.find(unit => unit.id === e.src)
  if (!u) return
  const { x: px, y: py } = u
  if (skill === 1) {
    // The caster can still blink. The server pins the circle on impact.
    const r = heroes[type].skills[1].radius
    b.tell.ring('boundary', px, py, .1, r, e.team === b.team ? color : b.teamColors[1], .8)
    b.wave(px, py, r*(1-.8*p), color, .83)
  } else if (skill === 2) {
    const a = atan2(e.ty-py, e.tx-px) - 3.8*fade
    b.ink.sweep(px, py, .91, 1.4+.65*p, .81, a, 2.24, color, .95, 1.12)
    b.light.sweep(px, py, .96, 1.4+.65*p, .21, a, 2.3, b.gold, 1, 1.12)
    b.flash(px+cos(a)*1.78, py+sin(a)*1.78, 1.47, .92, b.gold, 1, a)
  } else if (skill === 3 && second) {
    b.wave(px, py, 1.23-.48*p, jade, fade, .15+2.3*p)
    b.burst(px, py, 1.09, .95, b.green, p, 7, e.id, 'drop')
  } else {
    const guard = skill === 3
    if (u.dashing) {
      const tail = min(1, 3.75/(hypot(px-x, py-y) || 1))
      wake(b, px+(x-px)*tail, py+(y-py)*tail, px, py, .83, 1.46, guard ? jade : color, 1)
    }
    b.wave(x, y, .65+1.05*ease(p), guard ? jade : color, fade*fade)
    if (guard) {
      if (u.shield) b.ink.sprite('shield', px, py, 1.26, 2.78*ease(min(1, .4+p*2)), jade, fade)
      b.light.ring('undertow', px, py, .17, 1.34, b.gold, fade, p*4)
    } else if (u.dashing) {
      const direction = atan2(py-y, px-x)
      b.ink.sweep(px, py, 1.04, 1.11, .57, direction+1.65, 3.3, b.gold, 1, .96)
      b.light.sweep(px, py, 1.04, 1.11, .24, direction+1.65, 3.3, b.white, 1, .96)
    }
  }
}

// A kick travels even if its first target died. Follow the actual clipped path.
function breaker(b, e, age, p) {
  const { x, y, tx, ty, flight, type } = e
  const r = heroes[type].skills[2].kickRadius
  const a = atan2(ty-y, tx-x), color = b.magic[type]
  const f = flight ? min(1, age/flight) : 1
  const px = x+(tx-x)*f, py = y+(ty-y)*f
  const alpha = clamp((1-p)*3.6)
  const contact = clamp(age/.36)
  b.flash(x, y, 1.13, 3.7*(1-contact), amber, 1-contact, a)
  b.burst(x, y, 1.13, 2.27, b.gold, contact, 16, e.id, 'drop')
  const trailing = clamp((age-flight)/.3)
  wake(b, x+(px-x)*trailing, y+(py-y)*trailing, px, py, .71, 2*r, color, alpha*(1-trailing))
  for (let side = -1; side <= 1; side += 2) {
    const dx = sin(a)*r*side, dy = -cos(a)*r*side
    const edge = e.team === b.team ? b.gold : b.teamColors[1]
    b.tell.line('spark', px+dx, py+dy, .15, tx+dx, ty+dy, .15, .13, edge, 1-f)
    b.ink.sweep(px, py, 1, r, .72, a, side*2.21, amber, alpha*(1-trailing), .94)
    b.light.sweep(px, py, 1, r, .31, a, side*2.21, b.gold, alpha*(1-trailing), .94)
    b.ink.stamp('crest', px+dx*.68, py+dy*.68, .95, 2.57, side*1.46, a, b.gold, alpha*(1-trailing))
  }
  b.wave(px, py, r, b.gold, alpha)
  if (trailing > 0) b.wave(tx, ty, r*(.45+trailing), color, 1-trailing)
  b.burst(px, py, 1, r, color, p, 13, e.id, 'drop')
}

function waveLanding(b, e, age, p) {
  const { x, y, angle, id } = e
  const target = b.units.find(u => u.id === e.target)
  const h = b.anchor(target) + (target?.lift || 0)
  const dx = cos(angle), dy = sin(angle)
  const punch = clamp((.16-age)/.11)
  const spread = ease(p), fade = 1-p

  // A short axial flash punches through the contact point. The two crests
  // split away from it in the actual incoming direction, even on a moving hit.
  b.light.line('plume', x, y, h, x-dx*1.52, y-dy*1.52, h-.3, .93, jade, punch, .1)
  b.flash(x-dx*.21, y-dy*.21, h, 2.95*punch, b.gold, punch, .27)
  // The centre of a large enemy can hide the hit. Carry spray past its silhouette.
  const spray = clamp(age/.24)
  for (let i = -2; i <= 2; i++) {
    const a = angle+i*.41, ux = cos(a), uy = sin(a)
    const tip = (i ? 1.02 : 1.35) + .92*ease(spray)
    const tail = tip*spray
    const z = i % 2 ? .28 : -.08
    b.ink.line('spark', x+ux*tip, y+uy*tip, h+z*tip, x+ux*tail, y+uy*tail, h+z*tail,
      .09, i ? b.ice : b.gold, 1-spray, i ? .29 : .5)
    b.light.sprite('glow', x+ux*tip, y+uy*tip, h+z*tip, .56, jade, 1-spray)
  }
  b.light.sprite('ripple', x, y, h, .68+2.36*spread, b.ice, fade*fade, .27)
  for (const side of [-1, 1]) {
    const r = .57+1.13*spread
    const a = angle + side*(1.67-1.27*spread)
    b.ink.sweep(x, y, h*.83, r, .65*fade, a, -side*1.92, jade, fade, .85)
    b.light.sweep(x, y, h*.83, r, .24*fade, a, -side*1.92, b.ice, fade, .85)
    const sx = x + r*cos(a), sy = y + r*sin(a)
    b.ink.stamp('crest', sx, sy, h*.83+.4, 1.5*fade, side*.94*fade, a, b.ice, fade)
  }
  b.burst(x, y, h*.65, 1.69, jade, p, 12, id, 'drop')
  b.burst(x, y, h, 1.21, b.gold, clamp(age/.23), 6, id+4)
}

export function drawTideHit(b, e, age, p) {
  if (e.skill === 2) return breaker(b, e, age, p)
  if (e.skill === 0 && e.second) return waveLanding(b, e, age, p)
  const { x, y, type, id } = e
  const color = b.magic[type], fade = 1-p
  if (e.skill === 0) {
    const flash = max(0, 1-age/.14)
    b.light.line('plume', x, y, .65, x, y, 3.05, .6, jade, flash, .04)
    b.flash(x, y, 1.23, 2.65*flash, b.ice, flash, .06)
    b.ink.sprite('undertow', x, y, 1.23, .7+1.4*ease(p), jade, fade, -p*3)
    b.burst(x, y, .94, 1.33, b.ice, p, 10, id, 'drop')
    return
  }
  const r = heroes[type].skills[1].radius
  const edge = e.team === b.team ? color : b.teamColors[1]
  b.ink.ring('disc', x, y, .11, r, deep, .46*fade)
  b.tell.ring('boundary', x, y, .12, r, edge, fade)
  const wave = r*(.18+.82*ease(min(1, p*1.43)))
  b.wave(x, y, wave, b.ice, fade)
  b.flash(x, y, .46, 3.25*fade, b.gold, fade)
  b.burst(x, y, .16, r, color, p, 21, id, 'drop')
  for (let i = 0; i < 8; i++) {
    const a = i*tau/8 + p
    const px = x+cos(a)*wave*.79, py = y+sin(a)*wave*.79
    const h = .22+.55*sin(p*PI)
    b.ink.stamp('crest', px, py, h, wave*.73, 1.42, a+PI/2, color, fade)
    b.light.stamp('crest', px, py, h+.08, wave*.67, 1.12, a+PI/2, b.ice, fade)
  }
}

export function tideStatus(b, u, t) {
  const { x, y, r, tideMark, tideSlow, buffs } = u
  if (tideSlow) {
    const alpha = min(.95, tideSlow*4)
    b.ink.ring('undertow', x, y, .17, r+.54, eddy, alpha, t*2)
    b.light.ring('ripple', x, y, .23, r+.24, eddy, alpha)
  } else if (tideMark != null) {
    b.ink.ring('undertow', x, y, .15, r+.39, b.ice, .67, -t)
  }
  if (buffs?.omnivamp) {
    for (let i = 0; i < 3; i++) {
      const p = (t*.9+i/3) % 1, a = t*3+i*tau/3
      const px = x+cos(a)*.87, py = y+sin(a)*.87, h = .29+1.82*p
      b.ink.sprite('drop', px, py, h, .32, jade, 1-p, 0, .68)
      b.light.sprite('glow', px, py, h, .86, b.green, 1-p)
    }
  }
}
