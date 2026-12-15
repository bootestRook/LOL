import { heroes, kegLink } from '../../shared/data.js'
import { distSq } from '../../shared/aim.js'

const { sin, cos, PI, min, max } = Math
const clamp = v => min(1, max(0, v))
const connected = (a, b) => distSq(a, b) <= kegLink ** 2 + 1e-7

function thread(b, a, end, color, preview) {
  const h = .48
  b.ink.line('spark', a.x, a.y, h, end.x, end.y, h, .24, b.shade, .78)
  b.tell.line('spark', a.x, a.y, h, end.x, end.y, h, .14, color, 1)
  b.light.line('spark', end.x, end.y, h, a.x, a.y, h, .23, color, .84)
  const n = preview ? 4 : 2
  for (let i = 1; i < n; i++) {
    const x = a.x + (end.x - a.x)*i/n, y = a.y + (end.y - a.y)*i/n
    b.ink.sprite('shard', x, y, h, .42, b.shade, .91)
    b.light.sprite('shard', x, y, h, .29, color, 1)
  }
}

// Ground circles show damage, the threads show connectivity. Those two
// radii differ slightly, so the preview tests the actual server distance.
export function drawLamps(b, t, aim) {
  for (const lamp of b.units) {
    if (lamp.kind !== 'keg') continue
    const { x, y, hp, team, type } = lamp
    const ready = hp === 1
    const color = team === b.team ? b.gold : b.teamColors[1]
    const radius = heroes[type].skills[1].radius
    const alpha = ready ? .84 + .11*sin(t*6) : .52
    b.ink.ring('ripple', x, y, .1, radius, b.shade, alpha*.57)
    b.tell.ring('boundary', x, y, .12, radius, color, alpha)
    b.light.sprite('glow', x, y, 1.27, ready ? 1.34 : .68, b.magic[type], alpha*.78)
    if (ready) b.light.ring('ripple', x, y, .13, .74, color, alpha)
    for (const other of b.units) {
      if (other.kind === 'keg' && lamp.id < other.id && lamp.owner === other.owner && connected(lamp, other))
        thread(b, lamp, other, color, false)
    }
    if (aim && lamp.owner === aim.owner && connected(lamp, aim))
      thread(b, lamp, aim, b.green, true)
  }
}

function floatingLamp(b, x, y, h, scale, alpha, angle) {
  b.ink.sprite('lantern', x, y, h, scale, b.magic[5], alpha, angle)
  b.light.sprite('glow', x, y, h, scale*1.36, b.gold, alpha*.92)
  b.light.sprite('lantern', x, y, h, scale, b.gold, alpha*.54, angle)
}

export function drawArtisan(b, e, age, p, radius) {
  const { x, y, tx, ty, skill, type } = e
  const fire = b.magic[type]
  if (skill === 0) {
    // The travelling star is a separate event, only emitted on release.
    const f = p*.84 / (Math.hypot(tx-x, ty-y) || 1)
    b.flash(x+(tx-x)*f, y+(ty-y)*f, 1.46, .48+.81*p, fire, p, p*PI)
  } else if (skill === 1) {
    b.wave(tx, ty, .45+radius*.69*p, b.gold, 1-p)
    b.burst(tx, ty, .66, 1.11, fire, p, 8, e.id)
  } else {
    const u = b.units.find(unit => unit.id === e.src)
    if (!u) return
    const f = clamp((age-.25)*1.9)
    b.light.ring('gate', u.x, u.y, .14, radius, b.green, 1-f, -2*p)
    b.wave(u.x, u.y, radius*(.64+.36*f), b.green, 1-f, .2+2.55*f)
    b.burst(u.x, u.y, .58, radius, b.green, (age-.25)/.56, 13, e.id)
  }
}

export function lanternRing(b, e, radius, age, alpha) {
  for (let i = 0; i < 6; i++) {
    const a = i*PI/3 + age*.19
    const h = 1.14 + .22*sin(i+age*2)
    floatingLamp(b, e.x + cos(a)*radius*.95, e.y + sin(a)*radius*.95,
      h, .76, .81*alpha, .13*sin(i+age))
  }
}

// Freeze the links at impact. A lamp placed later can join the next hop
// but should not retroactively receive a spark from a spent lamp.
export function burstLinks(e, units) {
  return units.filter(u => u.kind === 'keg' && u.hp && u.owner === e.src && connected(u, e))
}

export function drawImpact(b, e, age, p, links) {
  const { kind, x, y, type, id } = e
  const fire = b.magic[type]
  const fade = 1-p
  if (kind === 'burn') {
    const victim = b.units.find(u => u.id === e.target)
    if (!victim) return
    for (let i = 0; i < 5; i++) {
      const f = (age*1.94 + i/5) % 1
      const a = i*2.4+age*2+id
      const px = victim.x + .67*cos(a), py = victim.y + .67*sin(a)
      b.light.line('plume', px, py, .35+f, px+.17*sin(a), py, 1.33+f, .58, fire, 1-f, .05)
      b.ink.sprite('shard', px, py, .4+f, .38, b.gold, 1-f, .25*sin(a), .41)
    }
  } else if (kind === 'rain') {
    const radius = heroes[type].skills[2].radius
    for (let wave = 0; wave < 3; wave++) {
      const t = age-wave*.25
      if (t < -.25 || t > .43) continue
      const alpha = clamp(1-t/.43)
      for (let i = 0; i < 5; i++) {
        const a = i*2.4 + id + wave
        const r = radius*Math.sqrt((i+.2)/6)
        const px = x + cos(a)*r, py = y + sin(a)*r
        const h = max(.21, -t*22)
        b.light.line('plume', px, py, h, px+.51, py, h+3.43, .37, fire, alpha, .06)
        if (t < 0) floatingLamp(b, px, py, h, .78, alpha, -.16)
        else b.flash(px, py, h, 1.14*alpha, b.gold, alpha)
      }
      if (t >= 0) b.wave(x, y, radius*(1-alpha*alpha), e.swift && e.team === b.team ? b.green : b.gold, alpha*.86)
    }
  } else {
    const sun = kind === 'sun'
    const radius = sun ? 170/125 : heroes[type].skills[1].radius
    const f = clamp(p*2.5)
    b.ink.ring('rift', x, y, .15, radius, fire, fade)
    b.wave(x, y, radius*(1-(1-f)**2), b.gold, fade)
    b.burst(x, y, .41, radius, fire, p, sun ? 22 : 15, id)
    b.flash(x, y, .86, (sun ? 3.88 : 2.8)*fade, fire, fade)
    if (sun) b.pillar(x, y, 11, 2.7*fade, b.gold, fade)
    else if (age < .33) {
      const k = age/.33
      for (const u of links) {
        const px = x + (u.x-x)*k, py = y + (u.y-y)*k
        b.light.line('plume', px, py, .88, x, y, .64, .51, b.gold, 1, .15)
        b.flash(px, py, .88, 1.35, fire, 1)
      }
    }
  }
}
