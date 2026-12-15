import * as THREE from 'three'
import { path, seed } from './gardenPaths.js'

const tau = 2 * Math.PI
export const gates = [[-Math.PI / 2, -3.1], [-Math.PI / 4, 0], [0, 3.1]]
const banners = [
  { enamel: '#224665', light: '#55bcf8', edge: '#99eaff' },
  { enamel: '#733b3b', light: '#f5765b', edge: '#ffb688' },
]
const granite = ['#828b82', '#757e78', '#757f7a', '#8d958d', '#919789', '#858d88']
const pavingStone = ['#928e76', '#a49c81', '#9f957d', '#aaa182', '#8e8b71', '#a1987a']
const pick = (list, rand) => list[Math.floor(rand() * list.length)]
const polar = (a, d) => [Math.cos(a) * d, Math.sin(a) * d]

function layer(pixels, size) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = pixels
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.scale(pixels / size, pixels / size)
  ctx.lineJoin = ctx.lineCap = 'round'
  return ctx
}

function shape(c, points, fill, line, width) {
  c.beginPath()
  c.moveTo(...points[0])
  for (let i = 1; i < points.length; i++) c.lineTo(...points[i])
  if (fill) {
    c.closePath()
    c.fillStyle = fill
    c.fill()
  }
  if (line) {
    c.strokeStyle = line
    c.lineWidth = width
    c.stroke()
  }
}

function ring(c, r, width, color, a = 0, b = tau) {
  c.beginPath()
  c.arc(0, 0, r, a, b)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}

function wash(c, x, y, r, tint) {
  const gradient = c.createRadialGradient(x, y, 0, x, y, r)
  gradient.addColorStop(0, tint)
  gradient.addColorStop(1, tint.slice(0, 7) + '00')
  c.fillStyle = gradient
  c.fillRect(x - r, y - r, r * 2, r * 2)
}

function fleck(c, x, y, w, h, tint) {
  const tilt = Math.sin(x * 7 + y * 3) * .71
  shape(c, [[x - w, y + h * tilt], [x - w * .34, y - h], [x + w, y - tilt * h],
    [x + w * .58, y + .68 * h], [x - w * .37, y + h]], tint)
}

// Carve the corners back, then paint a north-west bevel and a recessed seam.
function block(c, corners, tint, rand, broken = false) {
  const points = []
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]
    for (const n of [-1, 1]) {
      const b = corners[(i + n + corners.length) % corners.length]
      const f = broken ? .09 + .32 * rand() : .025 + .15 * rand()
      points.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f])
    }
  }
  const depth = broken ? .085 : .108
  shape(c, points.map(([x, y]) => [x + .05, y + depth]), broken ? '#403b2b72' : '#293638d4')
  shape(c, points, tint)
  let first = 0
  for (let k = 1; k < points.length; k++) {
    if (points[k][0] + points[k][1] < points[first][0] + points[first][1]) first = k
  }
  points.push(...points.splice(0, (first + 6) % 8))
  shape(c, points.slice(0, 4), null, broken ? '#ffedc166' : '#eae5bf77', .061)
  shape(c, points.slice(4, 8), null, '#25373948', .056)
  if (rand() < (broken ? .15 : .32)) {
    const n = Math.floor(rand() * 4) * 2
    const a = points[n], b = points[(n + 2) % 8], d = points[(n + 4) % 8]
    const point = (s, t) => [a[0] * (1 - s - t) + b[0] * s + d[0] * t, a[1] * (1 - s - t) + b[1] * s + d[1] * t]
    shape(c, [point(.42, 0), point(.36, .23), point(.48, .29), point(rand() * .31, .37 + rand() * .49)], null, '#28373866', .044)
    shape(c, [point(.36, .23), point(.22, .33), point(.48, .29)], '#273e3327')
  }
}

// Each road has two independently eroded banks. The old stone road only survives
// in short clusters of slabs, mostly down the middle of the dirt track.
function lane(c, points, radius, rand) {
  const road = path(points)
  const steps = Math.ceil(road.length * 1.9)
  const edges = [-1, 1].map(s => Array.from({ length: steps + 1 }, (_, i) => {
    const d = i * road.length / steps
    return [d, s * (radius + Math.sin(.47 * d + s) * .29 + Math.cos(d * .92) * .22 + (rand() - .5) * .59)]
  }))
  for (const [spread, tint] of [[1.52, '#6e925326'], [1.06, '#81945640'], [.6, '#8e985844'],
    [.14, '#98905c68'], [-.27, '#9c865eb3'], [-.68, '#a28c6bcc'], [-1.32, '#a99e7a4f']]) {
    const [left, right] = edges.map((bank, i) => bank.map(([d, edge]) => road.at(d, edge + (i ? 1 : -1) * (spread + rand() * .27))))
    shape(c, left.concat(right.reverse()), tint)
  }
  for (let i = 0; i < road.length * 6; i++) {
    const d = rand() * road.length, x = (rand() - .5) * 2.2 * radius
    const [px, py] = road.at(d, x)
    fleck(c, px, py, .31 + rand() * 1.2, .18 + rand() * .56, i % 2 ? '#cab59123' : '#624e3921')
  }

  // Soft ruts and pebbles follow the lane tangent, including around the side bends.
  for (const side of [-1, 1]) {
    for (let d = 0; d < road.length; d += .75) {
      const t = side * (1.47 + .18 * Math.sin(d * .55))
      const a = road.at(d, t)
      const b = road.at(d + .72, t + rand() * .14)
      const e = road.at(d + .1, t - .06 - rand() * .32)
      shape(c, [a, b, e], rand() < .45 ? '#cdbd8f31' : '#6b594228')
      const [x, y] = road.at(d, t + .5 - rand())
      fleck(c, x, y, .047 + rand() * .09, .055, '#55482e60')
    }
  }
  const n = 5, width = radius * .339
  const course = d => Array.from({ length: n + 1 }, (_, i) => [d + rand() * .38, (i - n / 2 + rand() * .47) * width])
  let previous = course(0)
  let patch = 0, density = .7
  for (let d = .97; d < road.length; d += .69 + rand() * .93) {
    const row = course(d)
    if (patch-- <= 0) {
      density = density > .4 ? .02 + .12 * rand() : .41 + .19 * rand()
      patch = Math.floor(rand() * 6)
    }
    const cluster = density + .11 * Math.sin(d * .69)
    for (let j = 0; j < n; j++) {
      if (rand() + Math.abs(j - 2) * .128 > cluster) continue
      const wear = .086 + rand() ** 2 * .59
      const corners = [previous[j], row[j], row[j + 1], previous[j + 1]].map(([a, b]) =>
        road.at(a * (1 - wear) + (d - .42) * wear, b * (1 - wear) + (j - 2) * width * wear))
      block(c, corners, pick(pavingStone, rand), rand, true)
    }
    previous = row
  }

  for (const bank of edges) {
    for (const [d, edge] of bank) {
      const [x, y] = road.at(d, edge * (.79 + rand() * .43))
      const size = .12 + .72 * rand()
      fleck(c, x, y, size, size * .63, rand() < .5 ? '#39664967' : '#75844983')
      if (rand() < .36) wash(c, x, y, size + .92, '#637f4481')
      for (let i = 0; i < 4; i++) {
        const x1 = x + (rand() - .5) * .88, y1 = y + (rand() - .5) * .8
        if (i === 0 && rand() < .52) {
          const w = .073 + rand() * .117
          fleck(c, x1, y1, w, w * .72, '#4a4a317a')
          fleck(c, x1 - .024, y1 - .05, w * .87, w * .6, '#cbb588ab')
        } else shape(c, [[x1, y1], [x1 - .12, y1 + .07], [x1 + .36 * rand() - .25, y1 - .28 * rand()]], '#acc15f80')
      }
    }
  }
}

function wilderness(c, map, rand) {
  c.fillStyle = '#4e7749'
  c.fillRect(0, 0, map.size, map.size)
  for (let i = 0; i < 4400; i++) {
    const x = rand() * map.size, y = rand() * map.size
    const w = 1.13 + rand() * 2.4, h = .4 + rand() * 1.6
    fleck(c, x, y, w, h, pick(['#aec26214', '#20584823', '#a3aa531b', '#38665422'], rand))
  }
  for (const wall of map.walls) {
    wash(c, wall.x, wall.y, wall.r + 4.28, '#173c43a8')
    for (let i = 0; i < 11; i++) {
      const [dx, dy] = polar(rand() * tau, wall.r + rand() * 1.1)
      const x = wall.x + dx, y = wall.y + dy
      fleck(c, x, y, .17 + rand() * .47, .24, i % 2 ? '#889c5469' : '#3e5d4069')
      fleck(c, x - .13, y, .18, .093, '#97ab577a')
    }
  }
}

// These worn trails pass between the cliff discs on the two distinct river banks.
// Match the rotational symmetry of the corresponding passages in shared/map.js.
const trails = [
  [[92, 11], [82, 12.5], [76, 15.4], [73, 21], [71, 26], [70.8, 33], [68, 36.4], [62.5, 36], [60, 31]],
  [[73, 21], [68, 22.1], [61, 20.3], [58, 14], [52, 13.5], [47, 19], [42, 21], [36, 22], [31, 27.3], [27, 30]],
  [[60, 31], [56, 30], [53, 27], [50.5, 24], [47, 19], [47, 11]],
  [[83, 35], [76, 34], [70, 34.5]],
  [[70.8, 33], [74.9, 36], [75.5, 41], [72, 45], [67.7, 46], [65, 51]],
  [[62.5, 36], [56, 37.5], [52, 41], [47, 46.6], [44, 49]],
  [[23, 75], [23, 70], [27, 68], [30.4, 65], [31, 60], [30, 54], [27.6, 50], [21, 48], [20, 44], [16, 39], [10, 38]],
  [[27, 68], [20, 69], [15, 66], [9, 64]],
  [[37, 46], [42, 50], [46, 52], [42, 60]],
  [[31, 60], [38, 59], [42, 60], [42, 66], [44, 72], [43, 77]],
  [[27, 68], [32, 67.8], [33.9, 73.3], [34, 78], [29, 83.5], [23, 84.4], [17, 82.7], [10, 82]],
]

function footpaths(c, size, rand) {
  for (const line of trails) {
    for (const reflected of [false, true]) {
      const points = reflected ? line.map(([x, y]) => [size - x, size - y]) : line
      c.beginPath()
      c.moveTo(...points[0])
      for (let j = 1; j < points.length - 1; j++) {
        const [u, v] = points[j]
        const toward = ([a, b]) => {
          const t = Math.min(.5, 1.45 / Math.hypot(a - u, b - v))
          return [u + t * (a - u), v + t * (b - v)]
        }
        c.lineTo(...toward(points[j - 1]))
        c.quadraticCurveTo(u, v, ...toward(points[j + 1]))
      }
      c.lineTo(...points.at(-1))
      for (let w = 5; w > .6; w -= .56) {
        c.strokeStyle = '#936a4925'
        c.lineWidth = w
        c.stroke()
      }
      const route = path(points.map(([x, y]) => ({ x, y })))
      for (let d = 0; d < route.length; d += .22) {
        const [x, y] = route.at(d, (rand() - .5) * 4)
        fleck(c, x, y, .17 + rand() * .7, .1 + rand() * .55, rand() < .56 ? '#bda07430' : '#38593639')
      }
    }
  }
}

function banks(c, mask, map, rand) {
  // Two separately graded pools. Each fans out into silt and reeds at
  // both ends, leaving the three lane beds dry and uninterrupted.
  const mid = map.river.findIndex(p => p.x + p.y === map.size)
  for (const points of [map.river.slice(0, mid + 1), map.river.slice(mid).reverse()]) {
    const river = path(points)
    const length = river.length - 4.85
    const count = Math.ceil(length * 2.5)
    const left = [], right = []
    for (let i = 0; i <= count; i++) {
      const d = length * i / count
      const edge = Math.min(d, length - d)
      const marsh = Math.max(0, 1 - Math.abs(edge - 2.9) / 8.5)
      const span = 5.15 + marsh * 1.79 + Math.sin(d * .51) * .32 + .34 * rand()
      const drift = Math.sin(d * .68) * .36 + Math.cos(d * 1.21) * .15
      left.push([d, drift - span])
      right.unshift([d, drift + span])
      if (i % 3 === 0) {
        wash(c, ...river.at(d), span + 3.4, '#4d5645a9')
        if (marsh) wash(c, ...river.at(d), span + 2.7, '#785d3c85')
      }
    }
    const outline = left.concat(right)
    for (let i = 32; i > 0; i--) {
      const grade = i / 32
      const border = outline.map(([d, v]) => {
        const rounded = Math.sqrt(Math.min(1, d / 3.2, (length - d) / 3.2))
        const inset = (1 - grade) * 5.76
        return river.at(inset + d * (1 - 2 * inset / length), v * grade * rounded)
      })
      shape(mask, border, 'rgb(' + (256 - 8 * i) + ',0,0)')
    }
    for (const [d, v] of outline) {
      const rim = Math.sqrt(Math.min(1, d / 3.2, (length - d) / 3.2))
      const [x, y] = river.at(d, v * rim * (.78 + rand() * .42))
      const marsh = d < 6 || d > length - 6
      fleck(c, x, y, .25 + rand(), .17 + rand() * .58, marsh ? '#50453167' : '#b0a4743d')
      if (marsh) wash(c, x, y, 1.3 + rand(), '#443c3445')
      if (rand() < .76) continue
      for (let j = 0; j < 4; j++) {
        const size = .056 + .174 * rand()
        const px = x + rand() * 1.3 - .65, py = y + rand() * 1.3 - .65
        fleck(c, px, py, size, size * .7, '#303f35a1')
        fleck(c, px - .045, py - .054, size, size * .7, '#98a18a')
      }
    }
  }
}

function clearing(c, { x, y, kind }, rand) {
  const buff = kind !== 'small'
  const r = buff ? 4.3 : 3.5
  wash(c, x, y, r + 1.66, buff ? '#7c7561' : '#8d7455')
  wash(c, x, y, r, kind === 'blue' ? '#438aaada' : kind === 'red' ? '#c66037db' : '#bb9165a8')
  const accent = kind === 'blue' ? '#88d6ee95' : '#f8a15692'
  for (let j = 0; j < 32; j++) {
    const [dx, dy] = polar(rand() * tau, r * (.46 + rand() * .38))
    const s = .07 + rand() * .23
    fleck(c, x + dx, y + dy, 2 * s, s, '#332e283f')
    fleck(c, x + dx - .04, y + dy - .06, 1.8 * s, s, buff && j % 4 === 0 ? accent : '#aba88f69')
  }
}

// Each fissure follows two neighbouring pieces of fractured basalt. Clip
// jittered cells on their perpendicular bisectors so they share exact edges.
function fracture(x, y, sites) {
  let cell = [[x - 2, y - 2], [x + 2, y - 2], [x + 2, y + 2], [x - 2, y + 2]]
  for (const [a, b] of sites) {
    const dx = a - x, dy = b - y, d2 = dx * dx + dy * dy
    if (!d2 || d2 > 15) continue
    const clipped = []
    const signed = ([u, v]) => (u - x) * dx + (v - y) * dy - d2 / 2
    for (let i = 0; i < cell.length; i++) {
      const p = cell[i], q = cell[(i + 1) % cell.length]
      const f = signed(p), g = signed(q)
      if (f < 0) clipped.push(p)
      if ((f < 0) !== (g < 0)) {
        const t = f / (f - g)
        clipped.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])])
      }
    }
    cell = clipped
  }
  return cell
}

function den(c, mask, { x, y, kind }, rand) {
  const fire = kind === 'dragon'
  const rock = fire ? ['#573f38', '#634940', '#674841', '#69493b'] : ['#313951', '#3a4365', '#404a72', '#42395d']
  const edge = fire ? '#ff7938' : '#ad7dff'
  const opening = fire ? -Math.PI * .25 : Math.PI * .75
  const rim = Array.from({ length: 36 }, (_, i) => polar(i * tau / 36, 5.85 + rand() * .9))
  c.save()
  c.translate(x, y)
  wash(c, 0, 0, 7.8, fire ? '#5a3534' : '#323253')
  for (const r of [4.8, 6.1, 7.2]) {
    const [px, py] = polar(opening, r)
    wash(c, px, py, 4, fire ? '#7c483ec4' : '#423a66cd')
  }
  c.save()
  shape(c, rim, '#202533')
  c.clip()
  const sites = []
  for (let u = -6; u <= 6; u++) {
    for (let v = -6; v <= 6; v++) sites.push([(u + rand() - .5) * 1.53, (v + rand() - .5) * 1.53])
  }
  const cracks = []
  for (const [u, v] of sites) {
    const r = Math.hypot(u, v)
    if (r > 8.3) continue
    const slab = fracture(u, v, sites)
    const tint = pick(rock, rand)
    shape(c, slab, tint, '#211d2b85', .073)
    shape(c, [slab[0], slab[1], [u, v]], '#e6d1af11')
    shape(c, [slab[0], slab[1]], null, '#ffe7da4f', .054)
    if (r > 2 && r < 5.8 && rand() < .47) {
      const n = Math.floor(rand() * slab.length)
      cracks.push([slab[n], slab[(n + 1) % slab.length], slab[(n + 2) % slab.length]])
    }
  }
  for (const crack of cracks) {
    shape(c, crack, null, edge + '26', .41)
    shape(c, crack, null, edge + 'ab', .121)
    shape(c, crack.slice(0, 2), null, fire ? '#ffca64' : '#cfb0fa', .047)
    wash(c, ...crack[1], 1.22, edge + '45')
  }
  wash(c, 0, 0, 4.55, fire ? '#925240bd' : '#493980b8')
  c.restore()
  for (let i = 0; i < 135; i++) {
    const [px, py] = polar(rand() * tau, 4.44 + rand() * 2.33)
    const s = .1 + rand() * .36
    fleck(c, px, py, s * 1.2, s, pick(rock, rand))
    fleck(c, px, py - .14, .61 * s, .32 * s, '#d5c0a740')
  }
  c.restore()
  shape(mask, rim.map(([u, v]) => [x + u, y + v]), '#000')
}

// A course of fitted voussoirs. Larger radius changes the block count and the
// bond so seams do not line up across the stonework.
function course(c, inside, outside, count, rand, tint = granite) {
  const step = tau / count
  const start = rand() * step
  for (let i = 0; i < count; i++) {
    const a = i * step + start, b = a + step - .048 / outside
    const corners = [polar(a, inside), polar(a, outside), polar(b, outside), polar(b, inside)]
    block(c, corners, pick(tint, rand), rand)
  }
}

function plinth(c, point, r, team, rand) {
  const { enamel, light } = banners[team]
  c.save()
  c.translate(point.x, point.y)
  wash(c, .08, .18, r + .81, '#1c2832d2')
  ring(c, r * .5, r, '#36444a')
  // The scorched inner slabs remain visible after the tower falls.
  course(c, r * .23, r * .64, 8, rand, ['#50605d', '#475258', '#576060', '#646962'])
  for (let j = 0; j < 17; j++) {
    const [x, y] = polar(rand() * tau, rand() * r * .48)
    const s = .05 + rand() * .18
    fleck(c, x, y, s, s * .72, '#2b3535b8')
    fleck(c, x - .02, y - .048, .91 * s, s * .62, '#71766ab7')
  }
  course(c, r * .65, r, 14, rand)
  ring(c, r * .73, .26, enamel)
  ring(c, r * .75, .066, '#cfb178')
  for (let i = 0; i < 7; i++) {
    c.rotate(tau / 7)
    shape(c, [[0, r - .05], [.24, r * .75], [0, r * .62], [-.24, r * .75]], enamel, '#c2a173', .09)
    shape(c, [[0, r - .21], [.1, r * .75], [-.1, r * .75]], light)
  }
  c.restore()
}

function fountain(c, team, rand) {
  const { enamel, light, edge } = banners[team]
  ring(c, 2.72, 5.44, '#35464b')
  course(c, 4.74, 5.47, 32, rand)
  ring(c, 4.63, .12, '#c4a06b')
  ring(c, 4.35, .4, enamel)
  ring(c, 4.11, .076, '#bda77d')
  const arch = new Path2D('M 0 -3.98 Q 1.87 -2.29 .32 -1.19 L 0 -.87 L -.32 -1.19 Q -1.87 -2.29 0 -3.98 Z')
  const lancet = new Path2D('M 0 -3.57 C 1.01 -2.72 .76 -1.51 0 -1.43 C -.76 -1.51 -1.01 -2.72 0 -3.57 Z')
  const crest = new Path2D('M 0 -.96 L .23 -.36 L .74 -.23 L .22 .11 L 0 .96 L -.22 .11 L -.74 -.23 L -.23 -.36 Z')
  c.save()
  for (let i = 0; i < 8; i++) {
    c.rotate(tau / 8)
    c.fillStyle = '#899184'
    c.strokeStyle = '#bdad88'
    c.lineWidth = .112
    c.fill(arch)
    c.stroke(arch)
    c.fillStyle = i % 2 ? '#56696a' : enamel
    c.strokeStyle = '#334753'
    c.fill(lancet)
    c.stroke(lancet)
    c.lineWidth = .05
    c.strokeStyle = '#e6c589'
    c.stroke(lancet)
    shape(c, [[-.48, -2.89], [0, -2.49], [.48, -2.89]], null, '#b7b081', .1)
    shape(c, [[0, -3.33], [.17, -2.95], [0, -2.54], [-.17, -2.95]], light)
    ring(c, 4.34, .09, light, .068, .39)
    shape(c, [[-.19, -4.36], [0, -4.58], [.19, -4.36], [0, -4.14]], edge)
    c.rotate(tau / 16)
    shape(c, [[0, -2.9], [.3, -3.57], [0, -4.16], [-.3, -3.57]], '#5a7173', '#b99962', .09)
    shape(c, [[0, -3.19], [.12, -3.61], [0, -3.91], [-.12, -3.61]], '#e8c483')
    c.rotate(-tau / 16)
  }
  c.restore()
  ring(c, .58, 1.16, enamel)
  ring(c, 1.18, .14, '#c0a06b')
  ring(c, 1.05, .038, light)
  c.fillStyle = light
  c.fill(crest)
  c.strokeStyle = edge
  c.lineWidth = .06
  c.stroke(crest)
  wash(c, 0, 0, 2.82, light + '40')
}

// The three gateways cut across the ring of steps. Projecting the stair
// courses down each lane avoids a straight circular seam across the exits.
function causeway(c, angle, offset, team, rand) {
  c.save()
  c.rotate(angle)
  c.translate(0, offset)
  const width = offset ? 3.52 : 3.87
  const { enamel, light } = banners[team]
  const flagstone = ['#8b9185', '#9da093', '#a1a28e', '#8b958c', '#959a8a']
  // The first three courses fan out from the circular court to the straight road.
  const inner = v => Math.sqrt(10.12 ** 2 - (offset + v) ** 2)
  const stone = (d, v) => [d + Math.max(0, (14.94 - d) / 4.98) * (inner(v) - 9.96), v]
  const lip = Array.from({ length: 9 }, (_, i) => stone(9.96, width * (1 - i / 4)))
  shape(c, lip.concat([[24.96, -width], [24.96, width]]), '#394645')
  for (let j = 0; j < 13; j++) {
    const step = j >= 6
    const start = step ? 19.92 + (j - 6) * .72 : 9.96 + j * 1.66
    const end = start + (step ? .72 : 1.66)
    const count = j % 2 ? 4 : 3
    for (let k = 0; k < count; k++) {
      const a = width * (2 * k / count - 1), b = a + 2 * width / count - .056
      block(c, [stone(start, a), stone(end - .04, a), stone(end - .04, b), stone(start, b)], pick(flagstone, rand), rand)
    }
    if (step) {
      shape(c, [[end, -width], [end, width]], null, '#293c44b4', .145)
      shape(c, [[end - .11, -width], [end - .11, width]], null, '#e3d5b59e', .07)
    }
  }
  for (const sign of [-1, 1]) {
    c.save()
    c.scale(1, sign)
    c.translate(0, width - .06)
    const join = inner((width - .06) * sign)
    const rail = [[join, 0], [join + .51, -.33], [22.68, -.33], [24.72, 0], [22.68, .33], [join + .51, .33]]
    shape(c, rail, '#39494e', '#afa98c', .092)
    shape(c, [[join + .56, 0], [22.45, 0]], null, enamel, .312)
    shape(c, [[join + .78, 0], [22.38, 0]], null, light + 'a4', .092)
    for (const d of [11.3, 15.7, 20.1]) {
      shape(c, [[d - .9, 0], [d, -.46], [d + 1.18, 0], [d, .46]], '#6b715f', '#ddc88e', .086)
      shape(c, [[d - .34, 0], [d + .25, -.21], [d + .49, 0], [d + .25, .21]], '#d0b581')
    }
    c.restore()
  }
  for (let j = 0; j < 4; j++) {
    for (let k = 0; k < 5; k++) {
      if (j > 0 && rand() * 4 < j) continue
      const x = 25 + j * 1.15, y = width * (.4 * k - 1) + rand() * .29
      block(c, [[x, y], [x + 1.07, y], [x + .94, y + 1.1], [x, y + 1.19]], pick(pavingStone, rand), rand, true)
    }
  }
  c.restore()
}

// Straight masonry courses follow the curtain walls. Moss gathers where
// the foundation meets the soil, and in joints away from the three exits.
function outerBailey(c, rand) {
  const parapet = [[-13, 13], [-13, -22.36], [-10, -23.82], [5.3, -23.82],
    [11.3, -21.73], [17.33, -17.33], [21.73, -11.3], [23.82, -5.3], [23.82, 10], [22.36, 13]]
  c.save()
  shape(c, parapet, '#384647', '#29352c8c', .72)
  c.clip()
  for (let y = -24; y < 13;) {
    const height = 1.23 + rand() * .83
    for (let x = -13 - rand() * 2; x < 24;) {
      const width = 1.6 + rand() * 1.77
      const u = x + width - .042, v = y + height - .049
      if (x - y < 39) {
        block(c, [[x, y], [u, y], [u, v], [x, v]], pick(granite, rand), rand)
        if (rand() < .19) {
          wash(c, u, v, 1.5, '#40593897')
          for (let i = 0; i < 7; i++) {
            const d = rand() ** 2 * 1.2
            fleck(c, i % 2 ? u - d : u, i % 2 ? v : v - d, .06 + rand() * .25, .16, '#7080459a')
          }
        }
      }
      x += width
    }
    y += height
  }
  shape(c, parapet, null, '#30443fce', 1.92)
  shape(c, parapet, null, '#99a18a', 1.47)
  shape(c, parapet, null, '#5c685a', .86)
  c.restore()
}

function courtyard(c, spawn, core, team, rand) {
  const sign = core.x > spawn.x ? 1 : -1
  c.save()
  c.translate(spawn.x + sign * 2.1, spawn.y - sign * 2.1)
  if (sign < 0) c.rotate(Math.PI)
  outerBailey(c, rand)
  c.save()
  // The high court ends in a half-round apse facing the main gate.
  c.beginPath()
  c.arc(0, 0, 10.44, -.375 * tau, .125 * tau)
  c.closePath()
  c.fillStyle = '#394847'
  c.fill()
  c.clip()
  const radii = [.28, 2.12, 3.81, 5.48, 6.64, 8.27, 9.76, 10.43]
  for (let i = 1; i < radii.length; i++) {
    const r = radii[i]
    course(c, radii[i - 1] + .045, r, Math.max(8, Math.round(2.66 * r)), rand)
  }
  // Dark drop and a pale lip give the outer courses the look of low steps.
  for (const r of [9.76, 10.43]) {
    ring(c, r + .049, .16, '#17273795')
    ring(c, r - .043, .065, '#f0dfb799')
  }
  c.restore()
  for (let j = 0; j < 450; j++) {
    const [x, y] = polar(rand() * tau, 3.2 + rand() * 19.4)
    const s = .1 + rand() * .54
    fleck(c, x, y, s, .24 * s, '#dbd7b424')
  }
  // Inlaid bronze tie straps secure the edges of the high court.
  c.save()
  c.rotate(Math.PI / 8)
  c.scale(1.22, 1.22)
  for (let j = 0; j < 8; j++) {
    c.rotate(tau / 8)
    const strap = [[11.5, -.11], [12.7, -.19], [13.02, -.53], [13.47, -.2],
      [15.74, 0], [13.47, .2], [13.02, .53], [12.7, .19], [11.5, .11]]
    shape(c, strap, '#464c49ae', '#b7a97e90', .08)
    shape(c, [[11.95, 0], [13, -.24], [14.69, 0], [13, .24]], '#beb78e9c')
    ring(c, 13, .15, '#414e4bc5', .061, .724)
    ring(c, 13, .063, '#d2bc87b5', .063, .722)
  }
  c.restore()
  for (const [angle, offset] of gates) causeway(c, angle, offset, team, rand)
  for (const [r, width, tint] of [[10.13, .57, '#2d3e43'], [10.13, .35, banners[team].enamel],
    [10.13, .118, '#cdb783'], [9.39, .14, '#cab781']]) {
    ring(c, r, width, tint, -.375 * tau, .125 * tau)
  }
  // Tufts, lost stones and dark moss spread from the curtain wall.
  for (let j = 0; j < 211; j++) {
    const [x, y] = polar(rand() * tau, 17.9 + rand() * 6.81)
    const w = .49 + 1.56 * rand()
    wash(c, x, y, w, '#4b603ab9')
    for (let k = 0; k < 7; k++) {
      const [px, py] = polar(rand() * tau, rand() * w * .7)
      fleck(c, x + px, y + py, .06 + rand() * .27, .13, k % 2 ? '#50663774' : '#95a3516f')
    }
  }
  c.restore()
  c.save()
  c.translate(spawn.x, spawn.y)
  fountain(c, team, rand)
  c.restore()
  plinth(c, core, 3.09, team, rand)
}

// Ordered RGB channels carry water depth, contact shadows, and canopy shade.
function occlusion(mask, shadows) {
  mask.globalCompositeOperation = 'lighter'
  for (const canopy of [false, true]) {
    const stamp = layer(96, 96)
    const gradient = stamp.createRadialGradient(48, 48, 0, 48, 48, 48)
    gradient.addColorStop(0, canopy ? '#0000ff' : '#00ff00')
    gradient.addColorStop(.58, canopy ? '#0000c0' : '#00b500')
    gradient.addColorStop(1, '#000')
    stamp.fillStyle = gradient
    stamp.fillRect(0, 0, 96, 96)
    for (const [x, y, r, strength, leaf = false, type] of shadows) {
      if (leaf !== canopy) continue
      mask.globalAlpha = strength
      if (type === 'fir') {
        mask.save()
        mask.translate(x, y)
        mask.rotate(.722)
        mask.scale(r, r)
        const crown = [[.93,0]]
        for (const sign of [1,-1]) {
          const edge = []
          for (let i = 0; i < 6; i++) {
            const w = (.12 + .046 * i) * sign
            edge.push([.81 - i * .126, w], [.68 - i * .126, w * .54])
          }
          crown.push(...(sign < 0 ? edge.reverse() : edge))
        }
        shape(mask, crown, '#007300')
        mask.restore()
      } else mask.drawImage(stamp.canvas, x - r, y - r, r * 2, r * 2)
    }
  }
}

export function paving(map, shadows, fires) {
  const c = layer(matchMedia('(pointer: coarse)').matches ? 2048 : 4096, map.size)
  const mask = layer(1024, map.size)
  const rand = seed(68175)
  wilderness(c, map, rand)
  footpaths(c, map.size, rand)
  banks(c, mask, map, rand)
  map.lanes.forEach((points, i) => lane(c, points, i === 1 ? 4.35 : 3.48, rand))
  for (const camp of map.camps) {
    if (camp.kind === 'dragon' || camp.kind === 'titan') den(c, mask, camp, rand)
    else clearing(c, camp, rand)
  }
  map.spawns.forEach((spawn, team) => courtyard(c, spawn, map.cores[team], team, seed(431 + 127 * spawn.x + spawn.y)))
  for (const tower of map.towers) plinth(c, tower, 2.18, tower.team, rand)
  c.globalCompositeOperation = 'lighter'
  for (const [x, y] of fires) wash(c, x, y, 3.8, '#ffac4b5a')
  occlusion(mask, shadows)
  return [c, mask].map(ctx => {
    const tex = new THREE.CanvasTexture(ctx.canvas)
    tex.flipY = false
    return tex
  })
}
