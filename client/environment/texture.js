import * as THREE from 'three'
import { seed } from './gardenPaths.js'

// A tapered fir spray. Layered side shoots and warm emerging tips survive the
// mip levels used by the tilted game camera.
export function firTexture() {
  const n = 256, rand = seed(18126)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const g = canvas.getContext('2d')
  function shoot(x, y, u, v, width, value) {
    const angle = Math.atan2(v - y, u - x)
    const a = Math.sin(angle) * width, b = Math.cos(angle) * width
    g.fillStyle = 'rgb(' + value + ',0,0)'
    g.beginPath()
    g.moveTo(x - a * .53, y + b * .53)
    g.quadraticCurveTo(.55 * x + .45 * u - a * 1.27, .55 * y + .45 * v + b * 1.27, u, v)
    g.quadraticCurveTo(.55 * x + .45 * u + a, .55 * y + .45 * v - b, x + a * .59, y - b * .59)
    g.fill()
  }
  function bough(x, y, u, v, size, tone, sign) {
    shoot(x, y, u, v, size, tone * .6)
    for (let i = 0; i < 7; i++) {
      const t = i * .136
      const px = x + (u - x) * t, py = y + (v - y) * t
      const r = (.7 + rand() * .52) * (1.23 - .66 * t)
      for (const d of [-1, 1]) {
        const dx = (d === sign ? .69 : .08) * size * sign
        const dy = (d === sign ? .43 : 1.21) * size
        const ex = px + (u - x) * .26 + dx * r
        const ey = py + (v - y) * .22 + dy * r
        const shade = tone + t * 42 + rand() * 32
        shoot(px, py, ex, ey, size * .39 * r, shade)
        shoot(px, py - 1, ex - .5, ey - 2, size * .11, shade + 30)
      }
    }
  }
  shoot(128, -3, 133, 245, 32, 78)
  for (let i = 0; i < 11; i++) {
    const y = i * 18
    const d = 1 - .055 * i
    for (const sign of [-1, 1]) {
      const h = y + rand() * 11
      const u = 128 + sign * (72 + rand() * 27) * d
      const v = h + (.22 + rand() * .16) * (250 - h)
      bough(128, h, u, v, 17 * d, 62 + i * 5 + rand() * 41, sign)
    }
    bough(127, y, 120 + 16 * rand(), y + 53, 14, 72 + 8 * i, 1)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.flipY = false
  return tex
}

// Four hand-generated tile masks: light dapples, chipped rock, moss and bark.
export function gardenTexture() {
  const n = 256, rand = seed(9868)
  const c = document.createElement('canvas')
  c.width = c.height = n
  const g = c.getContext('2d', { willReadFrequently: true })
  const data = new Uint8Array(n * n * 4)
  function layer(channel) {
    const values = g.getImageData(0, 0, n, n).data
    for (let i = 0; i < values.length; i += 4) data[i + channel] = values[i]
    g.fillStyle = '#800000'
    g.fillRect(0, 0, n, n)
  }
  function dab(x, y, w, h, a, value) {
    g.beginPath()
    g.ellipse(x, y, w, h, a, 0, Math.PI * 2)
    g.fillStyle = 'rgb(' + value + ',0,0)'
    g.fill()
  }
  g.fillStyle = '#800000'
  g.fillRect(0, 0, n, n)
  for (let i = 0; i < 90; i++) {
    const x = rand() * n, y = rand() * n, tone = 22 + rand() * 190
    for (let j = 0; j < 28; j++) {
      const a = rand() * 6.28, r = rand() * 24
      const u = (x + Math.cos(a) * r + n) % n, v = (y + Math.sin(a) * r + n) % n
      const w = 2 + rand() * 11, h = 2 + rand() * 5
      g.globalAlpha = .52
      dab(u, v, w, h, -.43, tone + rand() * 38)
      if (u < w || u > n - w) dab(u + (u < w ? n : -n), v, w, h, -.43, tone)
      if (v < w || v > n - w) dab(u, v + (v < w ? n : -n), w, h, -.43, tone)
    }
  }
  g.globalAlpha = 1
  layer(0)
  for (let i = 0; i < 1450; i++) {
    const x = rand() * n, y = rand() * n
    const w = (.13 + rand() ** 3) * (i < 350 ? 50 : 13), h = w * (.14 + rand() * .79)
    g.fillStyle = 'rgb(' + (50 + rand() * 148) + ',0,0)'
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + w, y - h * .55)
    g.lineTo(x + w * .65, y + h * .4)
    g.lineTo(x - w * .47, y + h)
    g.fill()
  }
  g.lineWidth = 1.45
  for (let i = 0; i < 31; i++) {
    let x = rand() * n, y = rand() * n
    g.beginPath()
    g.moveTo(x, y)
    for (let j = 0; j < 5; j++) g.lineTo(x += (rand() - .42) * 28, y += (rand() - .1) * 14)
    g.strokeStyle = '#150000'
    g.stroke()
    g.translate(1.5, .5)
    g.strokeStyle = '#cf0000'
    g.stroke()
    g.resetTransform()
  }
  layer(1)
  for (let i = 0; i < 425; i++) {
    const x = rand() * n, y = rand() * n, tone = 18 + rand() * 202
    for (let j = 0; j < 23; j++) {
      const u = (x + rand() * 24) % n, v = (y + rand() * 14) % n
      dab(u, v, 1 + rand() * 5, 1 + rand() * 2.5, -.31, tone + 52 * rand())
    }
  }
  layer(2)
  for (let i = 0; i < 550; i++) {
    dab(rand() * n, rand() * n, 2 + rand() * 5, 5 + rand() * 82, .03 + rand() * .22, 22 + rand() * 214)
  }
  layer(3)
  const tex = new THREE.DataTexture(data, n, n)
  tex.minFilter = THREE.LinearMipMapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}
