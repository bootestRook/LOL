import { Color } from 'three'
import { heroes, kegLink, kegFuse } from '../../shared/data.js'
import { distSq } from '../../shared/aim.js'

const { sin, cos, PI, min, max } = Math
const tau = 2*PI
const clamp = v => min(1, max(0, v))
const connected = (a, b) => distSq(a, b) <= kegLink ** 2 + 1e-7
const radius = heroes[5].skills[1].radius
const coal = new Color(0x29131d)
const copper = new Color(0xb33e16)
const blush = new Color(0xff4516)
const silk = new Color(0xffc362)
const sky = new Color(0x65eaff)

// A dark twisted cord remains legible against both jungle and paving.
// The dashed preview is deliberately different from a committed link.
function thread(b, a, end, color, preview) {
  const dx = end.x - a.x, dy = end.y - a.y
  const d = Math.hypot(dx, dy)
  if (d < .88) return
  const start = .42/d, stop = 1-start
  const h = .38
  const n = Math.ceil((d-.84) / (preview ? .56 : .4))
  b.ink.line('silk', a.x, a.y, h, end.x, end.y, h, .109, coal, .87)
  for (let i = 0; i < n; i++) {
    const f = start + (stop-start)*i/n, g = f + (stop-start)*(preview ? .67 : .88)/n
    b.ink.line('silk', a.x + dx*f, a.y + dy*f, h, a.x + dx*g, a.y + dy*g, h,
      preview ? .099 : .041, color, preview ? 1 : .87)
  }
  if (preview) b.flash(a.x + dx*.5, a.y + dy*.5, h, .48, color, .92)
}

// Only the small inner arc measures time. The thin outer circle is always
// the actual blast radius, including while the last pip is waiting for a hit.
function lampDial(b, lamp, time, color) {
  const { x, y, decay, nextDecay } = lamp
  const left = clamp((nextDecay - time) / decay)
  const angle = PI*.5
  const tip = angle + tau*left
  b.ink.sweep(x, y, .12, .91, .16, angle, -tau, coal, .68, 0, true)
  b.ink.sweep(x, y, .13, .88, .10, angle, -tau*left, color, 1, 0, true)
  b.light.sweep(x, y, .14, .88, .055, angle, -tau*left, b.white, .83, 0, true)
  b.light.sprite('glow', x + .83*cos(tip), y + .83*sin(tip), .16, .47, color, .86)
}

export function drawLamps(b, time, aim) {
  for (const lamp of b.units) {
    if (lamp.kind !== 'keg' || !lamp.hp || lamp.hidden) continue
    const { x, y, hp, team, lit } = lamp
    const ready = hp === 1, ally = team === b.team
    const color = ally ? sky : b.teamColors[1]
    const pulse = b.reduced ? 0 : sin(time * 7)
    const fuse = lit && clamp((time - lit.at) / kegFuse)
    const preview = aim && lamp.owner === aim.owner && connected(lamp, aim)
    const rim = preview ? b.green : lit ? silk : color
    b.ink.ring('lampRim', x, y, .1, radius, coal, .32)
    const layer = ally ? b.ink : b.tell
    layer.ring('lampRim', x, y, .12, radius, rim, preview || lit ? 1 : ready ? .68 : .44)
    if (lit) {
      b.light.sprite('glow', x, y, .81, 2.1 + fuse, b.magic[5], .6 + .4*fuse)
      b.ink.sprite('flare', x, y, 1.46, .77 + fuse, silk, .98, .1, .64)
      b.light.ring('ripple', x, y, .13, radius*(1 - fuse*.76), b.gold, .83)
    } else if (ready) {
      b.light.sprite('glow', x, y, 1.35, 1.3 + .18*pulse, b.magic[5], .9)
      b.ink.ring('ripple', x, y, .13, .75, silk, .86)
      b.light.ring('ripple', x, y, .14, .77, b.gold, .74 + .16*pulse)
    } else lampDial(b, lamp, time, color)
    for (const other of b.units) {
      if (other.kind === 'keg' && lamp.id < other.id && lamp.owner === other.owner && connected(lamp, other))
        thread(b, lamp, other, lit || other.lit ? b.gold : silk, false)
    }
    if (preview) thread(b, lamp, aim, b.green, true)
  }
}

// Traveling sparks follow only the branches the simulation ignited. A lamp
// removed mid-flight takes its spark with it, even at a three-way fork.
function drawFuse(b, e, age) {
  const f = clamp(age / kegFuse)
  for (const u of b.units) {
    if (u.kind !== 'keg' || u.lit?.from !== e.target || !u.hp) continue
    const dx = u.x-e.x, dy = u.y-e.y
    const x = e.x + dx*f, y = e.y + dy*f, h = .61 + sin(f*PI)*.24
    b.ink.line('silk', x, y, h, u.x, u.y, .61, .113, coal, .87)
    b.ink.line('plume', x, y, h, e.x, e.y, .43, .43, blush, 1, .03)
    b.light.line('plume', x, y, h, e.x, e.y, .43, .24, b.gold, 1, .03)
    b.flash(x, y, h, 1.14, b.gold, 1, f*2)
    b.light.sprite('glow', x, y, h, 1.25, silk, 1)
  }
}

export function fire(b, x, y, h, size, angle, alpha) {
  b.ink.sprite('flare', x, y, h, size, blush, alpha, angle, .77)
  b.ink.sprite('flare', x, y, h - size*.086, size*.78, silk, alpha, angle, .76)
  b.light.sprite('flare', x, y, h - size*.13, size*.56, b.white, alpha, angle, .79)
  b.light.sprite('glow', x, y, h, size*1.62, b.magic[5], alpha*.83)
}

export function drawLampHit(b, e, p) {
  const { x, y, hp } = e
  const fade = 1-p
  b.flash(x, y, .9, fade * (hp ? 1.55 : 1.27), hp ? b.gold : b.ice, fade)
  b.burst(x, y, .82, hp ? .92 : 1.48, hp ? silk : b.ice, p, hp ? 6 : 10, e.id)
  if (!hp) {
    b.ink.sprite('smoke', x, y, .6 + p, 1.3 + p, b.shade, .75*fade)
    b.ink.ring('ripple', x, y, .12, 1.15 - p, b.ice, fade)
  }
}

export function drawBlast(b, e, age) {
  const { x, y, id } = e
  const sun = e.kind === 'sun'
  const r = sun ? 170/125 : radius
  const spin = id * 2.4
  const hot = clamp(1 - age/.23)
  const ash = clamp(1 - age/.92)
  const front = 1 - clamp(1 - age/.19)**2
  const amount = b.reduced ? .63 : 1
  b.ink.ring('scorch', x, y, .115, r*.94, coal, ash)
  b.ink.ring('rift', x, y, .119, r*.72, coal, ash*.83, spin)
  if (age < .55) {
    const p = age/.55
    for (let i = 0; i < (b.reduced ? 4 : 8); i++) {
      const a = spin + i*2.4, v = (i*7%11)/11
      const d = r*(.23+.4*v)*(1-(1-p)**4)
      const px = x + d*cos(a), py = y + d*sin(a)
      const h = .42 + p*(.8+v)
      b.ink.sprite('smoke', px, py, h, (1.24+v)*(1+.72*p), coal, (1-p*p)*.67, a + p*.25)
      if (p < .59) fire(b, px, py, h, (.65 + 1.54*v)*(1-p), -cos(a)*.86, clamp(1.8-3*p)*amount)
    }
    b.burst(x, y, .58, r, copper, p, b.reduced ? 7 : 16, id)
  }
  if (hot > 0) {
    const core = hot*amount
    b.light.ring('ripple', x, y, .15, r*front, silk, core)
    b.ink.ring('rift', x, y, .16, r*.72, silk, core, spin)
    b.light.sprite('glow', x, y, .75, 4.6*hot, b.magic[5], core)
    b.flash(x, y, .75, (sun ? 3.66 : 2.42)*hot, b.gold, core, spin)
    for (let i = 0; i < (b.reduced ? 5 : 13); i++) {
      const a = i*2.4+spin, dx = r*cos(a), dy = r*sin(a)
      const d = front*(.55 + .41*(i%3)/2)
      const trail = d - .38*hot, lift = 1.9*front*(i%5)/5
      b.light.line('plume', x+d*dx, y+d*dy, .5+lift, x+trail*dx, y+trail*dy,
        .37+lift*.6, .11, b.gold, core, .028)
    }
  }
  if (sun) b.pillar(x, y, 10, 2.4*hot, b.gold, hot*amount)
  else if (age < kegFuse) drawFuse(b, e, age)
}
