import { heroes } from '../../shared/data.js'
import { fire } from './lanterns.js'

const { cos, sin, PI, min, max } = Math
const clamp = v => min(1, max(0, v))
const skills = heroes[5].skills
const reach = distance => min(1.1, distance * .7)
const strength = b => b.reduced ? .55 : 1

// The star is born in the extended palm on release, not at the hero's
// feet on key-down. Flight still ends at the server's exact contact time.
export function drawShot(b, f, fade) {
  const { x, y, flight } = f.e
  const dx = f.tx-x, dy = f.ty-y
  const d = Math.hypot(dx, dy) || 1
  const ux = dx/d, uy = dy/d, start = reach(d)
  const a = clamp(f.age/flight)
  const head = start + a*(d-start)
  const tail = max(start, head - 2.3*(1-fade))
  const h = 1.7 + (f.to-1.7)*a
  const th = 1.7 + (f.to-1.7)*(tail-start)/(d-start)
  const px = x + ux*head, py = y + uy*head
  const bx = x + ux*tail, by = y + uy*tail
  const alpha = 1-fade, flare = clamp(1 - f.age/.12)*strength(b)
  const turn = Math.atan2(-uy*.77, ux)
  if (flare) {
    const mx = x + ux*start, my = y + uy*start
    b.flash(mx, my, 1.7, 1.57*flare, b.gold, flare, turn)
    b.light.line('plume', mx, my, 1.7, mx+ux*1.13, my+uy*1.13, 1.7, .57, b.magic[5], flare)
  }
  b.ink.line('plume', px, py, h, bx, by, th, .32, b.magic[5], alpha, .03)
  b.light.line('plume', px, py, h, bx, by, th, .14, b.gold, alpha, .025)
  b.ink.sprite('shard', px, py, h, .37, b.shade, alpha, turn, 1.76)
  b.ink.sprite('shard', px, py, h, .29, b.magic[5], alpha, turn, 1.74)
  b.ink.sprite('shard', px, py, h, .15, b.white, alpha, turn, 2.4)
  b.light.sprite('glow', px, py, h, 1.07, b.gold, alpha)
  if (!b.reduced) {
    for (let i = 1; i <= 4; i++) {
      const t = i/5, w = .14*sin(i*5 + 6*a)
      b.ink.sprite('spark', px+(bx-px)*t-w*uy, py+(by-py)*t+w*ux, h+(th-h)*t+w,
        .074, b.gold, (1-t)*alpha, turn, 2.9)
    }
  }
}

export function drawShotHit(b, e, h, p) {
  const { x, y } = e
  const fade = 1-p
  // Lift the flash towards the camera so a bulky target can't hide the hit.
  fire(b, x, y+.63, h+.75+p*.47, 1.48*fade, .27, fade)
  b.flash(x, y+.63, h+.75, 1.48*fade, b.gold, fade*strength(b), e.id)
  b.burst(x, y, h, 1.17, b.magic[5], p, b.reduced ? 4 : 9, e.id, 'spark')
}

export function drawBurn(b, e, age, p) {
  const u = b.units.find(unit => unit.id === e.target)
  if (!u) return
  const h = min(1.56, b.anchor(u))
  if (age < .24) {
    const contact = 1-age/.24
    b.ink.sprite('star', e.x, e.y, h, 2.76*contact, b.gold, contact, -.72, .23)
    b.flash(e.x, e.y, h, 1.65*contact, b.magic[5], contact*strength(b))
    b.burst(e.x, e.y, h, 1.28, b.gold, 1-contact, 8, e.id)
  }
  // Keep the victim readable during the ten ticks of burn damage.
  const fade = clamp((1-p)*5)
  for (let i = 0; i < (b.reduced ? 2 : 4); i++) {
    const t = (age*1.84 + i*.25)%1, a = i*2.4 + e.id
    const x = u.x + .53*cos(a), y = u.y + .53*sin(a)
    fire(b, x, y, .47 + t*.78, .92 - t*.39, .22*sin(a + age*4), fade*(1-t*t))
    b.ink.sprite('shard', x+.16*sin(a), y, h+t*.88, .13, b.gold, fade*(1-t), a, .48)
  }
}

function cleanse(b, e, age) {
  const u = b.units.find(unit => unit.id === e.src)
  if (!u) return
  const { x, y } = u
  const t = age-skills[3].windup
  if (t < 0) {
    const f = clamp(age/skills[3].windup)
    b.light.sprite('glow', x, y, 1.71, 1.34*f, b.green, f)
    return
  }
  const f = clamp(t/.65), fade = 1-f
  const rise = 1-fade**2
  b.light.sprite('glow', x, y, 1.11, 2.42, b.green, fade*strength(b))
  b.light.ring('lotus', x, y, .16, .57 + rise*.79, b.green, fade*.85)
  for (let i = 0; i < 2; i++) {
    const a = PI*i + rise*4.3
    b.ink.sweep(x, y, .42+rise*1.26, .98-.37*f, .24, a, 2.74, b.green, fade, .66)
    b.light.sweep(x, y, .42+rise*1.26, .99-.37*f, .071, a, 2.73, b.white, fade, .66)
  }
  for (let i = 0; i < 8; i++) {
    const a = i*2.4+e.id, r = (.56+.07*(i%4))*(1-.38*f)
    b.ink.sprite(i%2 ? 'petal' : 'star', x+r*cos(a), y+r*sin(a), .47+rise*(1.6+i*.14),
      .21 + .06*(i%3), b.green, fade, a+f*2, .52)
  }
}

export function drawArtisan(b, e, age, p) {
  const { x, y, tx, ty, skill } = e
  if (skill === 0) {
    const dx = tx-x, dy = ty-y, d = Math.hypot(dx, dy) || 1
    const lift = clamp(p/.63)
    const f = reach(d)*(.25+.75*lift)/d
    const px = x+dx*f, py = y+dy*f, h = 1.24+.46*lift
    b.light.sprite('glow', px, py, h, .48+p*.73, b.magic[5], p)
    b.ink.sprite('star', px, py, h, .69*p, b.gold, p, .89+p*.4)
    b.light.sprite('glow', px, py, h, .47*p, b.white, p)
  } else if (skill === 1) {
    const fade = 1-p
    b.wave(tx, ty, .4 + 1.13*(1-fade**3), b.gold, fade**2)
    b.ink.sprite('smoke', tx, ty, .34, 1.41+p, b.shade, fade*.41)
    b.burst(tx, ty, .25, .95, b.gold, p, 7, e.id)
  } else if (skill === 3) cleanse(b, e, age)
  else {
    const color = e.team === b.team ? b.ice : b.teamColors[1]
    b.tell.ring('lampRim', tx, ty, .14, skills[2].radius, color, .87)
    b.ink.ring('sunbird', tx, ty, .13, 2.86, b.shade, p*.83)
    const caster = b.units.find(u => u.id === e.src)
    if (caster) b.flash(caster.x, caster.y, 2.22+p*.36, .97*p, b.gold, p)
  }
}

function fallingLamp(b, x, y, height, alpha) {
  const dx = height*.26
  b.light.line('plume', x+dx, y, height, x+dx+.68, y, height+2.82, .48, b.magic[5], alpha, .12)
  b.ink.sprite('lantern', x+dx, y, height, .79, b.shade, alpha, -.25)
  b.ink.sprite('lantern', x+dx, y, height, .66, b.magic[5], alpha, -.25)
  b.light.sprite('glow', x+dx, y, height, .89, b.gold, alpha)
}

// Three waves per volley. The first wave deals damage the instant the
// rain event arrives. Only later waves show incoming lanterns before impact.
export function drawStorm(b, e, age, remaining) {
  const { x, y } = e, r = skills[2].radius
  const elapsed = 8-remaining, alpha = clamp(remaining*2)
  const color = e.team !== b.team ? b.teamColors[1] : e.swift ? b.green : b.ice
  b.ink.ring('disc', x, y, .097, r, b.shade, .34*alpha)
  b.ink.ring('smoke', x, y, .1, r, b.shade, .35*alpha, .52)
  b.ink.ring('sunbird', x, y, .12, r*.66, b.shade, (.24 + .59*clamp(1-elapsed))*alpha)
  b.ink.ring('sunbird', x, y, .13, r*.66, b.gold, clamp(1-elapsed*1.7)*.58)
  b.tell.ring('lampRim', x, y, .15, r, color, .92*alpha)
  b.light.ring('ripple', x, y, .16, r, color, .21*alpha)
  for (let wave = 0; wave < 3; wave++) {
    const t = age-wave*.25
    if (t < -.25 || t > 1.15) continue
    for (let i = 0; i < 4; i++) {
      const a = i*2.4 + e.id + wave*1.36
      const d = r*Math.sqrt((i+.31)/4.75)
      const px = x + d*cos(a), py = y + d*sin(a)
      if (t < 0) {
        const h = .26-t*25
        fallingLamp(b, px, py, h, clamp((t+.25)*18))
        b.ink.ring('glow', px, py, .13, .89, b.shade, .62)
      } else {
        b.ink.ring('scorch', px, py, .13, 1.28, b.shade, .76*clamp(1-t/1.15)*alpha, a)
        if (t > .39) continue
        const f = t/.39
        const hot = (1-f*f)*strength(b)
        fire(b, px, py, .51+.62*f, 1.98+.23*sin(a)-f*.78, .31*cos(a), hot)
        b.light.ring('ripple', px, py, .14, .15+f, b.gold, hot*.69)
        if (!b.reduced) b.burst(px, py, .47, .83, b.gold, f, 4, i)
      }
    }
  }
}
