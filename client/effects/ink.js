import * as THREE from 'three'
import { cutOutline } from './stars.js'
import { fireStamps } from './fire.js'

const tau = Math.PI * 2
const viewSin = Math.sin(50 * Math.PI / 180)
const viewCos = Math.cos(50 * Math.PI / 180)
const uv = {}
const cell = 256, columns = 8
const width = cell * columns, height = cell * 6

// Monochrome stamps share one texture. The ink colour comes from the mesh vertices.
function stamps() {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const pen = (width = 2, alpha = 1) => {
    ctx.lineWidth = width
    ctx.strokeStyle = ctx.fillStyle = 'rgba(255,255,255,' + alpha + ')'
  }
  let index = 0
  function stamp(key, draw) {
    const x = (index % columns) * cell + 128
    const y = Math.floor(index / columns) * cell + 128
    index++
    uv[key] = [(x - 120) / width, 1 - (y + 120) / height,
      (x + 120) / width, 1 - (y - 120) / height]
    ctx.save()
    ctx.translate(x, y)
    pen()
    draw()
    ctx.restore()
  }
  function circle(r, start = 0, end = tau) {
    ctx.beginPath()
    ctx.arc(0, 0, r, start, end)
    ctx.stroke()
  }
  function path(data, fill = true) {
    const p = new Path2D(data)
    if (fill) ctx.fill(p)
    else ctx.stroke(p)
  }
  function rotate(n, draw) {
    ctx.save()
    for (let i = 0; i < n; i++) {
      draw(i)
      ctx.rotate(tau / n)
    }
    ctx.restore()
  }
  function gradient(key, stops) {
    stamp(key, () => {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 120)
      for (const [r, a] of stops) g.addColorStop(r, 'rgba(255,255,255,' + a + ')')
      ctx.fillStyle = g
      ctx.fillRect(-120, -120, 240, 240)
    })
  }
  gradient('glow', [[0, 1], [.14, .85], [.38, .36], [.68, .08], [1, 0]])
  gradient('disc', [[0, .34], [.6, .5], [.91, .85], [.98, 1], [1, 0]])
  gradient('ripple', [[0, 0], [.77, 0], [.94, .36], [.977, 1], [.99, .58], [1, 0]])
  gradient('shield', [[0, 0], [.7, .06], [.92, .29], [.971, 1], [.987, .45], [1, 0]])
  stamp('star', () => rotate(4, () => path('M0 -120 Q6 -6 75 0 L0 12 L-14 0Z')))
  stamp('shard', () => path('M-120 0 L10 -100 L120 0 L10 100Z'))
  stamp('spark', () => path('M-115 0 Q81 -143 111 -27 Q126 0 111 27 Q81 143 -115 0Z'))
  stamp('petal', () => path('M-117 0 C-54 -85 67 -110 116 -38 L90 -12 L119 8 Q80 127 -117 0Z'))
  stamp('sword', () => {
    path('M-60 -33 L65 -23 L120 0 L65 23 L-60 33 L-41 0Z')
    path('M-78 0 L-70 -92 L-49 -112 L-58 0 L-49 112 L-70 92Z M-81 -12 H-110 L-119 0 L-110 12 H-81Z')
  })
  stamp('plume', () => {
    const g = ctx.createLinearGradient(-120, 0, 120, 0)
    for (const [stop, opacity] of [[0, .85], [.12, .52], [.55, .17], [1, 0]]) {
      g.addColorStop(stop, 'rgba(255,255,255,' + opacity + ')')
    }
    ctx.fillStyle = g
    ctx.fillRect(-120, -120, 240, 240)
    ctx.beginPath()
    ctx.rect(-120,-120,240,240)
    ctx.clip()
    ctx.globalCompositeOperation = 'destination-in'
    const edge = ctx.createLinearGradient(0, -120, 0, 120)
    for (const [stop, opacity] of [[0, 0], [.36, 1], [.64, 1], [1, 0]]) {
      edge.addColorStop(stop, 'rgba(255,255,255,' + opacity + ')')
    }
    ctx.fillStyle = edge
    ctx.fillRect(-120, -120, 240, 240)
  })
  stamp('cross', () => path('M-34 -113 H34 V-34 H113 V34 H34 V113 H-34 V34 H-113 V-34 H-34Z'))
  stamp('gate', () => {
    pen(3.5)
    circle(110)
    circle(76)
    rotate(8, () => {
      pen(2.5)
      path('M0 -119 L11 -94 L0 -70 L-11 -94Z', false)
      path('M0 -109 L5 -94 L0 -81 L-5 -94Z')
      circle(99, .12, .665)
      pen(2, .66)
      circle(92, .15, .63)
      path('M0 -64 L20 -37 L0 -9 L-20 -37Z', false)
    })
  })
  stamp('frost', () => {
    circle(98)
    rotate(6, () => {
      pen(3)
      path('M0 -118 L6 -69 L1 -5 L-6 -69Z')
      path('M-25 -90 L0 -59 L25 -90 M-18 -67 L0 -46 L18 -67 M0 -70 L34 -59 L61 -35', false)
      ctx.save()
      ctx.rotate(tau / 12)
      path('M0 -109 L8 -88 L0 -61 L-8 -88Z', false)
      path('M0 -99 L4 -88 L0 -79 L-4 -88Z')
      ctx.restore()
    })
  })
  stamp('lotus', () => {
    circle(67)
    rotate(8, () => {
      pen(3, .94)
      path('M0 -113 Q-43 -64 0 -14 Q43 -64 0 -113Z', false)
      path('M0 -103 Q-22 -65 0 -38 Q22 -65 0 -103Z')
      pen(2, .6)
      circle(94, .14, .645)
      circle(100, .23, .55)
    })
  })
  stamp('aegis', () => {
    circle(110)
    rotate(4, () => {
      pen(4)
      path('M-74 -85 H74 L57 -68 H-57Z M-56 -53 H-20 V-35 H-36 V-16 H-56Z M-47 -48 V-42', false)
      path('M0 -120 L17 -103 L0 -87 L-17 -103Z M0 -64 L11 -37 L0 -12 L-11 -37Z')
      circle(99, .22, .52)
      circle(99, 1.06, 1.35)
    })
  })
  stamp('wing', () => {
    path('M-112 -2 L-31 -9 L-84 -32 L-3 -21 L-52 -63 L54 -44 L14 -79 L96 -35 L119 0 L96 35 L14 79 L54 44 L-52 63 L-3 21 L-84 32 L-31 9 L-112 2Z')
  })
  // The perimeter is visible even above a busy ground texture. The teeth
  // point inward so overlapping hazard circles have legible safe edges.
  stamp('boundary', () => {
    pen(3)
    circle(117)
    rotate(12, i => {
      pen(1.7, .8)
      circle(111, .047, .477)
      if (i % 3 === 0) {
        path('M-16 -118 L0 -104 L16 -118 L0 -111 Z M0 -100 L4 -95 L0 -84 L-4 -95 Z')
      } else path('M0 -114 L3 -110 L0 -104 L-3 -110 Z')
    })
  })
  stamp('feather', () => {
    path('M-118 69 Q-45 14 116 -75 Q88 -19 44 3 L66 -21 Q42 2 -4 15 L29 -7 Q-40 18 -57 34 Z')
    path('M-86 40 Q-52 -7 6 -43 L-19 -15 Q22 -54 103 -74 Q8 -24 -86 40Z')
  })
  stamp('rift', () => {
    rotate(7, i => {
      ctx.save()
      ctx.scale(i % 2 ? .93 : .68, i % 3 ? .87 : 1)
      path('M-10 -3 L-6 -26 L-16 -41 L4 -61 L-3 -86 L12 -114 L2 -85 L12 -63 L-7 -38 L3 -28 L8 -3 Z')
      path('M-9 -44 L-23 -56 L-21 -69 L-33 -80 L-25 -67 L-28 -55 L-9 -40 Z M7 -64 L32 -88 L31 -106 L37 -87 L10 -56 Z')
      ctx.restore()
    })
  })
  stamp('lion', () => {
    for (const sign of [-1,1]) {
      ctx.save()
      ctx.scale(sign,1)
      path('M0 -112 L38 -77 L81 -94 L67 -61 L113 -41 L88 -25 L117 17 L83 8 L87 52 L53 34 L72 -18 L46 -61 L11 -38 Z')
      path('M7 -14 Q19 -50 64 -48 L38 -36 L63 -32 L38 -10 L48 -26 L15 -5Z')
      path('M19 -6 L41 -20 L32 -6 L16 2 Z M45 -6 L56 -16 L47 19 L57 42 L45 64 L40 33 L16 25 L27 6 L35 0 L31 9 L42 12 Z')
      path('M0 4 L19 7 L13 15 L0 21 L0 27 L15 20 L33 34 L24 57 L20 35 L0 31 Z')
      path('M27 66 L34 45 L42 76 L0 111 L8 86 L0 92 L0 69 Z')
      ctx.restore()
    }
  })
  stamp('lantern', () => {
    path('M-66 -96 L0 -110 L66 -96 L65 -80 L0 -90 L-65 -80 Z')
    path('M-66 -70 L-38 -75 L-32 49 L-49 41 Z M-28 -77 L0 -80 L28 -77 L22 51 L0 55 L-22 51 Z M66 -70 L38 -75 L32 49 L49 41Z')
    path('M-48 51 L0 65 L48 51 L46 67 L0 80 L-46 67 Z M-6 74 L6 74 L12 115 L-12 115 Z')
  })
  stamp('crest', () => {
    // Curling foam, with a broken second edge for the wake behind it.
    path('M-118 45 C-36 46 -42 -83 43 -82 Q95 -81 111 -22 Q77 -61 51 -32 Q67 -36 74 -19 Q35 -29 26 4 Q38 -2 50 10 C-4 3 -22 104 -118 45Z')
    path('M-97 66 Q-52 82 8 41 Q-52 106 -97 66Z M-80 15 Q-61 -2 -51 -31 Q-50 2 -80 15Z')
  })
  stamp('undertow', () => rotate(3, () => {
    path('M-111 5 C-104 -72 -27 -115 41 -72 C-21 -90 -63 -57 -69 -28 Q-56 -49 -36 -50 Q-80 -26 -46 29 C-71 11 -76 -4 -79 -26 Q-83 -9 -79 2 Q-89 -15 -83 -34 Q-102 -21 -111 5Z')
    path('M-47 -107 Q32 -131 79 -76 Q15 -117 -47 -107Z M-27 -48 Q-59 -24 -32 6 Q-41 -21 -27 -48Z')
    pen(3)
    circle(107, -.55, .36)
    circle(94, -.31, .2)
  }))
  stamp('drop', () => {
    path('M0 117 C-15 55 -85 -19 -62 -75 Q0 -154 62 -75 C85 -19 15 55 0 117Z')
  })
  // The sword wake has a split spine and a thin, unbroken cutting edge.
  stamp('wisp', () => {
    path('M-119 54 Q-76 60 -38 -18 L-51 -4 Q-23 -64 24 -51 L7 -46 Q65 -51 120 1 Q79 -17 47 7 C12 30 -6 -5 -52 54 L-37 28 Q-74 72 -119 54Z')
    path('M-71 83 Q-52 81 -25 41 C12 -21 39 53 94 4 Q72 34 44 30 L57 25 Q21 27 -1 50 L3 38 Q-28 44 -40 78 L-39 67Z')
    pen(3, .78)
    path('M-113 22 C-63 29 -25 -119 86 -34 M-100 74 Q-83 81 -68 74 M-79 -19 L-48 -51 M-13 61 Q0 48 17 44', false)
  })
  stamp('needle', () => {
    path('M-120 0 Q-20 -19 38 -22 L77 -13 L120 0 L68 8 L38 18 Q-51 8 -120 0Z')
    pen(2.6, .7)
    path('M-111 -7 L-4 -30 M-47 15 L55 26', false)
  })
  stamp('sundial', () => rotate(6, () => {
    pen(2.25)
    circle(116, -.06, .96)
    pen(1.8, .74)
    circle(111, .13, .8)
    path('M0 -119 L6 -108 L0 -91 L-6 -108Z M0 -90 L3 -86 L0 -81 L-3 -86Z')
    path('M-17 -109 L-7 -105 L-2 -97 L-11 -103Z M17 -109 L7 -105 L2 -97 L11 -103Z')
  }))
  stamp('orbit', () => {
    for (let i = 0; i < 3; i++) {
      pen(i === 0 ? 2.3 : 1.25, i ? .78 : 1)
      ctx.beginPath()
      for (let j = 0; j <= 128; j++) {
        const a = j * tau / 128
        const r = 115 + 2.1 * Math.cos(7 * a + i * 2) + 1.8 * Math.sin(4 * a - i)
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      }
      ctx.stroke()
    }
  })
  stamp('cutFan', () => {
    const scaleX = 240 / Math.max(...cutOutline.map(([x]) => x))
    const scaleY = 120 / Math.max(...cutOutline.map(([, y]) => y))
    ctx.beginPath()
    for (const [x, y] of cutOutline) ctx.lineTo(x * scaleX - 120, y * scaleY)
    ctx.closePath()
    pen(2.2, .92)
    ctx.stroke()
    pen(1, .16)
    ctx.fill()
  })
  // Draw along the long axis of a vertical trail, from the sky to its tip.
  for (const glow of [true, false]) stamp(glow ? 'boltGlow' : 'bolt', () => {
    ctx.rotate(Math.PI / 2)
    ctx.lineJoin = 'round'
    const trunk = 'M39 -120 L3 -87 L8 -84 L-15 -59 L4 -65 L-24 -30 L-17 -31 L-40 -3 L12 -20 L-8 11 L-3 15 L-17 43 L12 34 L-4 76 L1 75 L0 119'
    const forks = 'M-15 -59 L-43 -47 L-41 -39 L-67 -29 L-64 -19 L-89 -8 L-93 13 L-108 33 M-67 -29 L-91 -27 L-117 -5 M3 -17 L43 -4 L36 4 L64 27 L57 30 L77 66 L74 75 L98 108 M64 27 L89 37 L103 54 M-17 43 L-56 70 L-42 70 L-72 108'
    const alpha = ctx.createLinearGradient(0, -120, 0, 120)
    alpha.addColorStop(0, 'transparent')
    alpha.addColorStop(.18, 'white')
    alpha.addColorStop(.78, 'white')
    alpha.addColorStop(1, 'transparent')
    ctx.strokeStyle = alpha
    if (glow) {
      ctx.shadowColor = 'white'
      ctx.shadowBlur = 15
      ctx.globalAlpha = .54
    }
    ctx.lineWidth = glow ? 5 : 1.8
    path(forks, false)
    ctx.lineWidth = glow ? 11 : 4.5
    path(trunk, false)
    if (glow) {
      ctx.lineWidth = 29
      ctx.globalAlpha = .16
      path(trunk, false)
    }
  })
  stamp('slow', () => {
    path('M-116 -114 L0 -61 L116 -114 L95 -55 L0 5 L-95 -55Z M-106 -15 L0 40 L106 -15 L84 44 L0 114 L-84 44Z')
  })
  stamp('swallow', () => {
    // Keep the split tail and the gaps between folds visible at battle scale.
    for (const sign of [-1, 1]) {
      ctx.save()
      ctx.scale(1, sign)
      pen()
      path('M117 0 L65 -18 L-30 -119 L-9 -33 L-41 -9 L-117 -34 L-70 0Z')
      ctx.globalCompositeOperation = 'destination-out'
      pen(1, .65)
      path('M-27 -111 L59 -19 L0 -37 L-35 -12 L28 -15Z M-108 -30 L-36 -7 L25 -12 L-37 -1Z')
      ctx.restore()
    }
  })
  stamp('kiteFrame', () => rotate(4, () => {
    pen(2.4)
    path('M0 -115 L115 0 M0 -90 L28 -62 L0 -34 L-28 -62Z', false)
    pen(1.4, .72)
    path('M0 -107 L107 0 M0 -109 V-31 M-42 -53 L0 -23 L42 -53', false)
    path('M0 -81 L8 -62 L0 -46 L-8 -62Z')
  }))
  stamp('silk', () => ctx.fillRect(-120, -100, 240, 200))
  fireStamps(ctx, stamp, path, circle, pen, rotate)
  stamp('porcelain', () => {
    path('M0 -107 Q59 -109 95 -78 L83 9 Q76 67 14 111 Q0 119 -14 111 Q-76 67 -83 9 L-95 -78 Q-59 -109 0 -107Z')
    ctx.globalCompositeOperation = 'destination-out'
    path('M0 -100 L13 -70 L0 -35 L-13 -70Z M-25 66 Q0 72 25 66 Q0 85 -25 66Z')
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.scale(s, 1)
      path('M13 9 Q30 -15 74 -17 Q51 16 13 9Z M15 -13 Q44 -46 84 -54 L35 -28Z M31 22 L65 10 L46 28 L53 26 L21 52 L38 28Z')
      ctx.restore()
    }
  })
  stamp('quill', () => {
    path('M119 0 L-41 -92 L-6 -5 L-119 0Z')
    pen(1, .58)
    path('M119 0 L-41 92 L-6 5 L-119 0Z')
    pen(1, .29)
    path('M-41 -92 L-119 0 L-6 -5Z M-41 92 L-119 0 L-6 5Z')
  })
  const tex = new THREE.CanvasTexture(canvas)
  tex.name = '云阙 · 术法纹章'
  return tex
}

// World ink and glow share two batches. A small third pass is used only when a
// ground telegraph is active, so tall leaves cannot hide pending damage.
// Coordinates throughout are (mapX, mapY, height) until written to Three's X,Y,Z.
class Batch {
  constructor(scene, atlas, luminous, capacity = 4096) {
    const geometry = new THREE.BufferGeometry()
    const data = new Float32Array(capacity * 4 * 9)
    const buffer = new THREE.InterleavedBuffer(data, 9).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
    geometry.setAttribute('color', new THREE.InterleavedBufferAttribute(buffer, 4, 3))
    geometry.setAttribute('uv', new THREE.InterleavedBufferAttribute(buffer, 2, 7))
    const indices = new Uint16Array(capacity * 6)
    for (let i = 0; i < capacity; i++) {
      const k = i * 4
      indices.set([k, k + 1, k + 2, k, k + 2, k + 3], i * 6)
    }
    geometry.setIndex(new THREE.BufferAttribute(indices, 1))
    geometry.setDrawRange(0, 0)
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true, map: atlas, depthWrite: false, side: THREE.DoubleSide,
      transparent: true, forceSinglePass: true, fog: false, toneMapped: false,
      // Screen blend retains colour when several ultimates overlap.
      blending: luminous ? THREE.CustomBlending : THREE.NormalBlending,
      blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor,
      premultipliedAlpha: luminous,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = luminous ? '法术辉光' : '法术轨迹'
    mesh.frustumCulled = false
    mesh.renderOrder = luminous ? 14 : 13
    scene.add(mesh)
    this.mesh = mesh
    this.buffer = buffer
    this.data = data
    this.offset = 0
  }

  flush() {
    this.mesh.visible = this.offset !== 0
    if (!this.offset) return
    this.mesh.geometry.setDrawRange(0, this.offset / 36 * 6)
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0, this.offset)
    this.buffer.needsUpdate = true
    this.offset = 0
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.material.dispose()
    this.mesh.geometry.dispose()
  }

  vertex(x, y, h, c, a, u, v) {
    const data = this.data
    let i = this.offset
    data[i++] = x
    data[i++] = h
    data[i++] = y
    data[i++] = c.r
    data[i++] = c.g
    data[i++] = c.b
    data[i++] = a
    data[i++] = u
    data[i++] = v
    this.offset = i
  }

  stamp(key, x, y, h, width, depth, angle, color, alpha, billboard = false) {
    if (alpha <= 0 || this.offset >= this.data.length) return
    const [u, v, s, t] = uv[key]
    const cos = Math.cos(angle) * .5
    const sin = Math.sin(angle) * .5
    const fy = billboard ? -viewSin : 1
    const fh = billboard ? viewCos : 0
    const ax = cos * width, ay = sin * width * fy, ah = sin * width * fh
    const bx = -sin * depth, by = cos * depth * fy, bh = cos * depth * fh
    this.vertex(x-ax-bx, y-ay-by, h-ah-bh, color, alpha, u, v)
    this.vertex(x+ax-bx, y+ay-by, h+ah-bh, color, alpha, s, v)
    this.vertex(x+ax+bx, y+ay+by, h+ah+bh, color, alpha, s, t)
    this.vertex(x-ax+bx, y-ay+by, h-ah+bh, color, alpha, u, t)
  }

  sprite(key, x, y, h, size, color, alpha, angle = 0, aspect = 1) {
    this.stamp(key, x, y, h, size * aspect, size, angle, color, alpha, true)
  }

  ring(key, x, y, h, radius, color, alpha, angle = 0) {
    this.stamp(key, x, y, h, radius*2, radius*2, angle, color, alpha)
  }

  line(key, x, y, h, tx, ty, th, w, color, alpha, tip = w) {
    if (alpha <= 0 || this.offset >= this.data.length) return
    const [u, v, s, t] = uv[key]
    // Extrude orthogonally to both the view direction and the trail tangent.
    let ax = (ty-y)*viewSin - (th-h)*viewCos
    let ay = -(tx-x)*viewSin
    let ah = (tx-x)*viewCos
    const len = 2 * Math.hypot(ax, ay, ah) || 1
    ax /= len
    ay /= len
    ah /= len
    this.vertex(x-ax*w, y-ay*w, h-ah*w, color, alpha, u, v)
    this.vertex(tx-ax*tip, ty-ay*tip, th-ah*tip, color, alpha, s, v)
    this.vertex(tx+ax*tip, ty+ay*tip, th+ah*tip, color, alpha, s, t)
    this.vertex(x+ax*w, y+ay*w, h+ah*w, color, alpha, u, t)
  }

  // A curved ribbon with a fine trailing edge and solid leading edge.
  sweep(x, y, h, radius, width, angle, span, color, alpha, slope = 0, solid = false) {
    if (alpha <= 0) return
    const [u, v, s, t] = uv.glow
    const a = (u+s)*.5, b = (v+t)*.5
    const n = Math.ceil(Math.abs(span) * 5)
    let ox = 0, oy = 0, ix = 0, iy = 0, oh = 0, oa = 0
    for (let i = 0; i <= n; i++) {
      if (this.offset >= this.data.length) return
      const f = i/n
      const dir = angle + span * (f-1)
      const dx = Math.cos(dir), dy = Math.sin(dir)
      const r = radius - width * (solid ? 1 : Math.sin(f * Math.PI * .82))
      const px = x+dx*radius, py = y+dy*radius, ph = h+slope*(f-.5)
      const qx = x+dx*r, qy = y+dy*r, qa = solid ? alpha : alpha*f*(i === n ? .75 : 1)
      const inner = solid ? 1 : .32
      if (i) {
        this.vertex(ox, oy, oh, color, oa, a, b)
        this.vertex(ix, iy, oh, color, oa*inner, a, b)
        this.vertex(qx, qy, ph, color, qa*inner, a, b)
        this.vertex(px, py, ph, color, qa, a, b)
      }
      ox = px; oy = py; ix = qx; iy = qy; oh = ph; oa = qa
    }
  }
}

export function createInk(scene) {
  const atlas = stamps()
  const ink = new Batch(scene, atlas, false)
  const light = new Batch(scene, atlas, true)
  const tell = new Batch(scene, atlas, false, 128)
  tell.mesh.name = '法术边界'
  tell.mesh.material.depthTest = false
  tell.mesh.renderOrder = 15
  return {
    ink, light, tell,
    flush() { ink.flush(); light.flush(); tell.flush() },
    dispose() { ink.dispose(); light.dispose(); tell.dispose(); atlas.dispose() },
  }
}
