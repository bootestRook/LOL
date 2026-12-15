// Monochrome masks are baked once into the battle atlas. The same soot and
// flame shapes can be layered at different angles without new draw calls.
export function fireStamps(ctx, stamp, path, circle, pen, rotate) {
  let seed = 421
  function random() {
    seed = Math.imul(seed, 16807) >>> 0
    return seed / 4294967296
  }
  function puff(x, y, r, strength) {
    const ink = ctx.createRadialGradient(x, y, 0, x, y, r)
    ink.addColorStop(0, 'rgba(255,255,255,' + strength + ')')
    ink.addColorStop(.52, 'rgba(255,255,255,' + strength * .58 + ')')
    ink.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = ink
    ctx.fillRect(x - r, y - r, 2*r, 2*r)
  }
  stamp('smoke', () => {
    puff(0, 0, 107, .56)
    for (let i = 0; i < 60; i++) {
      const a = 2.4*i, d = Math.sqrt(random()) * 71
      puff(Math.cos(a)*d, Math.sin(a)*d, 11 + 36*random(), .16 + .34*random())
    }
  })
  stamp('scorch', () => {
    puff(0, 0, 101, .87)
    for (let i = 0; i < 45; i++) {
      ctx.save()
      ctx.rotate(i*2.4 + random()*.3)
      ctx.scale(.75 + .57*random(), .21 + .79*random())
      puff(0, 44, 41, .36)
      pen(1, .16 + .37*random())
      path('M-4 20 Q-5 39 -1 96 L2 58 L4 65 L3 24Z')
      for (let j = 0; j < 7; j++) {
        const size = 3.25*random()
        ctx.fillRect(random()*19 - 9, 41 + random()*70, size, size*1.4)
      }
      ctx.restore()
    }
  })
  stamp('flare', () => {
    // Split tongues with transparent fissures. The narrow tip is at the top.
    const g = ctx.createLinearGradient(0, -120, 0, 120)
    for (const [at, a] of [[0, .26], [.48, .9], [.78, 1], [1, 0]])
      g.addColorStop(at, 'rgba(255,255,255,' + a + ')')
    ctx.fillStyle = g
    path('M-15 117 C-75 99 -81 50 -112 9 Q-84 21 -65 48 C-78 2 -54 -16 -77 -75 Q-30 -48 -34 9 C-9 -22 -6 -80 -22 -119 C38 -82 26 -5 51 19 Q72 -7 65 -54 C102 -25 65 61 72 51 L112 20 Q80 111 19 116 Q52 75 20 45 Q31 67 12 81 Q2 36 -9 16 C-16 52 -51 56 -15 117Z')
    path('M-91 -6 L-110 -52 Q-85 -35 -91 -6Z M50 -60 L37 -103 Q59 -83 50 -60Z M92 8 L105 -22 L103 -4Z')
  })
  stamp('lampRim', () => {
    pen(2.3)
    circle(118)
    rotate(4, () => {
      path('M0 -118 L5 -113 L0 -104 L-5 -113Z')
      pen(1.4, .81)
      circle(112, -.19, -.047)
      circle(112, .047, .19)
    })
  })
  stamp('sunbird', () => {
    // Sun wheel and paired wings, based on the shape of the hero's relic.
    ctx.scale(1, -1)
    pen(4)
    circle(34)
    pen(1.8)
    circle(41)
    rotate(8, () => path('M0 -33 Q2 -15 10 -9 L4 -6 L0 0 L-5 -6 Q0 -14 0 -33Z'))
    for (const d of [-1, 1]) {
      ctx.save()
      ctx.scale(d, 1)
      path('M12 -44 C50 -54 64 -27 117 -96 C109 -52 81 -21 45 -20 L57 -29 L41 -25 Q34 -41 12 -44Z M46 -15 Q85 -20 116 -54 Q96 -9 60 -4 L72 -11 L44 -5Z M45 0 Q84 2 106 -23 Q92 9 69 11 L43 5Z M43 11 L84 18 L54 23 L38 18Z')
      path('M2 -45 L0 -111 Q6 -63 21 -65 Q8 -53 2 -45Z M1 42 L24 39 C30 73 68 73 72 41 Q52 55 50 37 L41 30 C104 28 78 117 15 68 L22 98 L1 42Z M1 61 Q10 84 1 117Z')
      ctx.restore()
    }
  })
}
