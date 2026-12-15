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

export function drawTideStrike(b, e, a, dist, p) {
  const { x, y, id } = e
  const r = min(2.15, dist*.88), h = 1.15
  const px = x + cos(a)*r, py = y + sin(a)*r
  const alpha = 1-p, color = b.magic[e.type]
  b.ink.line('spark', x, y, h, px, py, h, .45*alpha, color, alpha)
  b.light.line('spark', x, y, h, px, py, h, .18*alpha, b.white, alpha)
  b.ink.sprite('ripple', px, py, h, .3+1.13*ease(p), b.gold, alpha, a)
  b.burst(px, py, h, .74, color, p, 5, id, 'drop')
}

function waveShot(b, e, age, angle) {
  const { x, y, tx, ty } = e
  const { radius, projectileSpeed } = heroes[e.type].skills[0]
  const color = b.magic[e.type]
  const dx = cos(angle), dy = sin(angle)
  if (age < .25) {
    const p = age/.25
    b.light.sprite('glow', x+dx*.75, y+dy*.75, 1.3, 2*p, color, p)
    b.ink.sprite('undertow', x+dx*.75, y+dy*.75, 1.3, 1.1*p, b.ice, p, -4*p)
    return
  }
  const d = min(hypot(tx-x, ty-y), (age-.25)*projectileSpeed)
  const px = x+dx*d, py = y+dy*d
  const tail = max(0, d-3)
  wake(b, x+dx*tail, y+dy*tail, px, py, 1.05, radius*1.8, color, 1)
  for (let i = 0; i < 8; i++) {
    const t = (age*3+i*.618) % 1
    const r = min(d, t*2.7), spread = sin(i*4)*radius*1.2
    b.ink.sprite('drop', px-dx*r-dy*spread, py-dy*r+dx*spread, .89+sin(i*3+t)*.46,
      .19, b.ice, 1-t, i, .67)
  }
  b.ink.sprite('disc', px, py, 1.05, radius*2, deep, 1)
  b.ink.sprite('undertow', px, py, 1.05, radius*2, color, 1, -age*13)
  b.light.sprite('ripple', px, py, 1.05, radius*2, b.ice, 1)
  b.flash(px, py, 1.05, radius*1.74, color, 1, age*5)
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

export function drawTideHit(b, e, age, p) {
  if (e.skill === 2) return breaker(b, e, age, p)
  const { x, y, type, id } = e
  const color = b.magic[type], fade = 1-p
  if (e.skill === 0) {
    b.flash(x, y, 1.07, 1.95*fade, color, fade)
    b.ink.sprite('ripple', x, y, 1.07, 1.05+1.4*ease(p), b.ice, fade)
    b.burst(x, y, .87, 1.62, color, p, 12, id, 'drop')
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
