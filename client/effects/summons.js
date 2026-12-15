const { sin, cos, PI, min, max } = Math

// A single fractured streak joins two short pillars. Neither end has a damage zone.
function blink(b, e, p, angle) {
  const { x, y, tx, ty, id } = e
  const fade = 1-p
  const bolt = max(0, 1-p*2.75)
  if (bolt) {
    let ax = x, ay = y, ah = 1.24
    for (let i = 1; i <= 9; i++) {
      const f = i / 9
      const wave = .29 * sin(f*PI) * sin(i*8.7 + id)
      const px = x + (tx-x)*f - sin(angle)*wave
      const py = y + (ty-y)*f + cos(angle)*wave
      const h = 1.24 + sin(f*PI)*.44 + wave
      b.ink.line('plume', ax, ay, ah, px, py, h, .35, b.gold, bolt, .17)
      b.light.line('spark', ax, ay, ah, px, py, h, .19, b.white, bolt)
      b.light.sprite('glow', px, py, h, 1, b.gold, bolt*.41)
      ax = px
      ay = py
      ah = h
    }
  }
  b.pillar(x, y, 3.7*fade, 1.1, b.gold, fade)
  b.flash(x, y, 1.25, 1.88*fade, b.gold, fade, .05)
  b.wave(x, y, .88*fade, b.gold, fade)
  b.pillar(tx, ty, 5.9, 1.63*fade, b.gold, fade)
  b.flash(tx, ty+.32, 1.65, 2.48*fade, b.gold, fade, .05)
  b.burst(tx, ty, 1.38, 1.95, b.gold, p, 14, id)
  b.wave(tx, ty, .35 + p, b.gold, fade)
}

function wings(b, unit, p) {
  const { x, y } = unit
  const fade = 1-p*p, open = .54+.46*min(1,p*7)
  const beat = sin(p*PI*3.4)
  if (p < .54) {
    b.pillar(x, y, 3.8, 1.84, b.green, (1-p/.54)*.85)
    b.wave(x, y, .45 + 2.2*p, b.green, 1-p/.54)
  }
  for (let side = -1; side <= 1; side += 2) {
    for (let j = 0; j < 5; j++) {
      const s = (1.65 - j*.16)*open
      const px = x + side*(s*.51+.43)
      const h = 1.92 - .22*j + beat*.19
      const pitch = .27+beat*.21-j*.16
      b.ink.sprite('feather', px, y, h, s*.58, j % 2 ? b.green : b.white, .85*fade,
        side*(pitch-.53), 1.66*side)
      b.light.sprite('glow', px, y, h, s, b.green, .19*fade)
    }
    const t = (p*1.75+(side+1)*.22)%1
    b.light.sprite('cross', x+side*.92, y, .68+t*2, .48, b.green, fade*sin(t*PI))
  }
}

function restore(b, e, p) {
  const caster = b.units.find(u => u.id === e.src)
  const ally = e.target == null ? null : b.units.find(u => u.id === e.target)
  if (caster) wings(b, caster, p)
  if (ally) wings(b, ally, p)
  if (caster && ally && p < .32) {
    // Keep the connection attached while both recipients accelerate.
    const progress = p/.32
    for (let i = 0; i < 11; i++) {
      const t = progress - i*.045
      if (t < 0) break
      const x = caster.x + (ally.x-caster.x)*t
      const y = caster.y + (ally.y-caster.y)*t
      const h = 1.3 + sin(t*PI)*1.18
      b.light.sprite('glow', x, y, h, .94, b.green, (1-i/11)*(1-progress))
      b.ink.sprite('shard', x, y, h, .29, b.white, (1-i/11)*(1-progress), t*PI, .49)
    }
  }
}

export function drawSummoner(b, e, p) {
  if (e.spell === 'flash') return blink(b, e, p, Math.atan2(e.ty-e.y, e.tx-e.x))
  if (e.spell === 'heal') return restore(b, e, p)
  const unit = b.units.find(u => u.id === (e.target ?? e.src) && !u.hidden)
  const x = unit?.x ?? e.tx, y = unit?.y ?? e.ty
  const fade = 1-p
  const color = e.spell === 'ignite' ? b.teamColors[1] : e.spell === 'exhaust' ? b.violet
    : e.spell === 'smite' || e.spell === 'barrier' ? b.gold : b.ice
  if (e.spell === 'smite') {
    b.pillar(x, y, 7, 1.9*fade, color, fade)
    b.light.line('spark', x-.8, y, 6, x, y, .1, .5*fade, b.white, fade)
  } else if (e.spell === 'cleanse') {
    b.wave(x, y, 1.5, b.white, fade, p*3.6)
    b.pillar(x, y, 4, 2*fade, color, fade)
  } else if (e.spell === 'exhaust') {
    b.ink.ring('gate', x, y, .12, 1+fade, color, fade, p*3)
  }
  b.wave(x, y, .45 + 1.3*p, color, fade)
  b.flash(x, y, 1, 1.56*fade, color, fade)
  b.burst(x, y, .45, 1.15, color, p, 10, e.id)
}

export function spellStatus(b, u, t) {
  const { x, y, buffs, angle } = u
  if (buffs.ignite) {
    for (let i = 0; i < 6; i++) {
      const rise = (t*1.7 + i*.31) % 1
      const px = x + .65*cos(i*2.4), py = y + .65*sin(i*2.4)
      b.light.sprite('glow', px, py, .44+rise*1.67, 1.22, b.teamColors[1], 1-rise)
      b.ink.sprite('shard', px, py, .55+rise*1.7, .51, b.gold, 1-rise, .1, .42)
    }
  }
  if (buffs.exhaust) {
    b.ink.ring('gate', x, y, .14, 1.19, b.violet, 1, -t*2)
    b.light.ring('ripple', x, y, .16, 1.19, b.violet, .75)
  }
  if (buffs.ghost) {
    for (let i = -1; i <= 1; i++) {
      const px = x + .5*i*sin(angle), py = y - .5*i*cos(angle)
      const h = .72 + .14*sin(t*7+i)
      b.light.line('plume', px, py, h, px-1.6*cos(angle), py-1.6*sin(angle), .25, .36, b.ice, .76, .05)
    }
  }
}
