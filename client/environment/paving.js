import * as THREE from 'three'
import { map } from '../../shared/map.js'
import { path, seed } from './gardenPaths.js'

const tau = 2 * Math.PI
// Project each tower onto its road. The steps begin beyond the plinth,
// even where the diagonal gate extends farther than the side gates.
export const gates = [-Math.PI / 2, -Math.PI / 4, 0].map((angle, lane) => {
  const tower = map.towers.find(t => t.team === 0 && t.tier === 3 && t.lane === lane)
  const x = tower.x - map.courts[0].x, y = tower.y - map.courts[0].y
  const dx = Math.cos(angle), dy = Math.sin(angle)
  return { angle, offset: y * dx - x * dy, width: lane === 1 ? 4.5 : 4.1, start: x * dx + y * dy + 2.95 }
})
export const stairs = { rows: 7, depth: .55 }
const banners = [
  { enamel: '#224665', light: '#55bcf8', edge: '#99eaff' },
  { enamel: '#733b3b', light: '#f5765b', edge: '#ffb688' },
]
const granite = ['#839095', '#7e8b90', '#879499', '#818e93', '#7c898f']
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

// Adjacent stones share vertices. Paint the grout on their common edge,
// with a fine highlight just inside the bevel.
function slab(c, corners, tint) {
  shape(c, corners, tint, '#43556190', .063)
  shape(c, corners.slice(0, 3).map(([x, y]) => [x + .028, y + .038]), null, '#e9f5ed47', .04)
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
  // Worn patches follow the same regular running bond around each bend.
  const width = radius * .37, pitch = 1.36
  for (let row = 0; row < road.length / pitch; row++) {
    const d = row * pitch
    const wear = .34 + .28 * Math.sin(.38 * d) + .14 * Math.cos(.91 * d)
    for (let col = -2; col <= 2; col++) {
      if (rand() + .11 * Math.abs(col) > wear) continue
      const v = width * (col - (row % 2) * .5)
      const a = v - width / 2, b = v + width / 2
      c.globalAlpha = .44 + rand() * .26
      slab(c, [road.at(d + pitch, a), road.at(d, a), road.at(d, b), road.at(d + pitch, b)], pick(pavingStone, rand))
    }
  }
  c.globalAlpha = 1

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

function footpaths(c, trails, rand) {
  for (const line of trails) {
    const points = line.map(({ x, y }) => [x, y])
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
    const route = path(line)
    for (let d = 0; d < route.length; d += .22) {
      const [x, y] = route.at(d, (rand() - .5) * 4)
      fleck(c, x, y, .17 + rand() * .7, .1 + rand() * .55, rand() < .56 ? '#bda07430' : '#38593639')
    }
  }
}

function banks(c, mask, map, rand) {
  // Two separately graded pools. Each fans out into silt and reeds at
  // both ends, leaving the three lane beds dry and uninterrupted.
  const mid = map.river.findIndex(p => p.x + p.y === map.size)
  for (const points of [map.river.slice(0, mid + 1), map.river.slice(mid).reverse()]) {
    const river = path(points)
    const length = river.length - map.laneWidths[1] / 2
    const count = Math.ceil(length * 2.5)
    const left = [], right = []
    for (let i = 0; i <= count; i++) {
      const d = length * i / count
      const edge = Math.min(d, length - d)
      const marsh = Math.max(0, 1 - Math.abs(edge - 2.9) / 8.5)
      const span = map.riverWidth / 2 + marsh * 1.79 + Math.sin(d * .51) * .32 + .34 * rand()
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

// Draw actual concentric arcs, so a change of block count between rings
// never opens triangular cracks at the joints.
function course(c, inner, outer, n, rand, palette = granite, start = 0, end = tau) {
  for (let i = 0; i < n; i++) {
    const a = start + (end - start) * i / n, b = start + (end - start) * (i + 1) / n
    c.beginPath()
    c.arc(0, 0, outer, a, b)
    c.arc(0, 0, inner, b, a, true)
    c.closePath()
    c.fillStyle = pick(palette, rand)
    c.fill()
    c.strokeStyle = '#344753bc'
    c.lineWidth = .056
    c.stroke()
  }
  ring(c, outer - .065, .055, '#f5f3d883', start, end)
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
  course(c, r * .64, r, 16, rand)
  ring(c, r * .73, .26, enamel)
  ring(c, r * .75, .066, '#cfb178')
  for (let i = 0; i < 8; i++) {
    c.rotate(tau / 8)
    shape(c, [[0, r - .05], [.24, r * .75], [0, r * .62], [-.24, r * .75]], enamel, '#c2a173', .09)
    shape(c, [[0, r - .21], [.1, r * .75], [-.1, r * .75]], light)
  }
  c.restore()
}

function fountain(c, team, radius, rand) {
  const { enamel, light, edge } = banners[team]
  // Shallow concentric steps open onto the court. Keep the gold lip on
  // the same radius as the healing field, even at the corners of the map.
  ring(c, radius / 2, radius, '#394952')
  const start = -.34 * tau, end = .09 * tau
  for (let row = 0; row < 4; row++) {
    const r = radius + .55 * row
    course(c, r, r + .55, 16, rand, granite, start, end)
    ring(c, r + .55, .126, '#23394b9c', start, end)
    ring(c, r + .43, .076, '#fff3c1a1', start, end)
  }
  course(c, 4.75, 6.5, 24, rand)
  course(c, 6.5, radius - .18, 32, rand)
  ring(c, radius - .2, .26, enamel)
  ring(c, radius - .05, .085, '#ecc880')
  ring(c, 4.86, .09, light)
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

// Fitted stone thresholds. The last seven rows meet the posts on the
// slopes, and the inlay stays outside the marching columns.
function causeway(c, { angle, offset, width: w, start }, team, rand) {
  c.save()
  c.rotate(angle)
  c.translate(0, offset)
  const landing = start + stairs.rows * stairs.depth
  const entry = start - 9 * 1.6
  const { enamel, light } = banners[team]
  for (let row = 0; row < 9 + stairs.rows; row++) {
    const step = row >= 9
    const x = start + (row - 9) * (step ? stairs.depth : 1.6)
    const end = x + (step ? stairs.depth : 1.6)
    const n = step ? 5 : 3
    for (let k = 0; k < n; k++) {
      const a = w * (2 * k / n - 1), b = w * (2 * (k + 1) / n - 1)
      slab(c, [[x, b], [x, a], [end, a], [end, b]], pick(granite, rand))
    }
    if (step) {
      shape(c, [[end, -w], [end, w]], null, '#20374795', .14)
      shape(c, [[end - .12, -w], [end - .12, w]], null, '#eadfc896', .073)
    }
  }
  for (const sign of [-1, 1]) {
    c.save()
    c.scale(1, sign)
    c.translate(0, w - .08)
    shape(c, [[entry - .8, 0], [entry, -.23], [start, -.23], [landing, 0], [start, .23], [entry, .23]],
      '#39494e', '#b4a888', .083)
    shape(c, [[entry + .1, 0], [start, 0]], null, enamel, .26)
    shape(c, [[entry + .1, 0], [start, 0]], null, light + '98', .065)
    for (const d of [entry, (entry + start) / 2, start]) {
      shape(c, [[d - .66, 0], [d, -.35], [d + .66, 0], [d, .35]], '#766949', '#ddc88e', .083)
      shape(c, [[d - .28, 0], [d, -.14], [d + .28, 0], [d, .14]], '#ebd6a5')
    }
    c.restore()
  }
  c.restore()
}

// Straight masonry courses follow the curtain walls. Moss gathers where
// the foundation meets the soil, and in joints away from the three exits.
const corner = (gates[1].start - 2) * Math.SQRT1_2
export const parapet = [
  [-21, 21], [-21, -20], [-14, -gates[0].start], [-2, -gates[0].start], [2, -23], [10, -21], [13, -23],
  [corner - 4, -corner - 4], [corner + 4, -corner + 4], [23, -13], [21, -10], [23, -2],
  [gates[2].start, 2], [gates[2].start, 14], [20, 21],
]

function outerBailey(c, rand) {
  c.save()
  shape(c, parapet, '#384647', '#29352c8c', .72)
  c.clip()
  // One continuous staggered grid from the fountain to the high ground.
  // Its long joints run parallel to the centre lane on both sides.
  c.save()
  c.rotate(-Math.PI / 4)
  const width = 3.2, height = 1.6
  for (let row = -20; row < 20; row++) {
    const y = row * height, bottom = y + height
    for (let col = -11; col < 11; col++) {
      const x = (col + .5 * (row & 1)) * width, right = x + width
      slab(c, [[x, bottom], [x, y], [right, y], [right, bottom]], pick(granite, rand))
    }
  }
  c.restore()
  wash(c, 2, -2, 20, '#abd5eb35')
  shape(c, parapet, null, '#30443fce', 1.92)
  shape(c, parapet, null, '#99a18a', 1.47)
  shape(c, parapet, null, '#5c685a', .86)
  c.restore()
}

function courtyard(c, map, team, rand) {
  const spawn = map.spawns[team], court = map.courts[team], core = map.cores[team]
  const sign = core.x > spawn.x ? 1 : -1
  c.save()
  c.translate(court.x, court.y)
  if (sign < 0) c.rotate(Math.PI)
  outerBailey(c, rand)
  // Weathering stays at the foot of the ramparts, out of the central court.
  for (const wall of map.walls) {
    const x = (wall.x - court.x) * sign, y = (wall.y - court.y) * sign
    if (Math.hypot(x, y) > 26) continue
    wash(c, x, y, wall.r + 2.2, '#335444ba')
  }
  // A low-contrast stone seal marks the fork between the guards and the three exits.
  c.save()
  c.translate(9.45, -9.45)
  c.scale(1.33, 1.33)
  ring(c, 3.52, .14, '#354d6075')
  ring(c, 3.39, .075, '#ddd9bf8c')
  ring(c, 3.03, .45, '#38556333')
  for (let i = 0; i < 8; i++) {
    c.rotate(tau / 8)
    shape(c, [[0, .49], [-.49, 1.62], [0, 2.72], [.49, 1.62]],
      '#9abad040', '#4256699c', .092)
    shape(c, [[0, .64], [.32, 1.66], [0, 2.41]], '#f5eacf57')
    shape(c, [[-.21, 3.19], [0, 2.92], [.21, 3.19], [0, 3.46]], '#e4d7ae9c')
  }
  c.restore()
  for (const gate of gates) causeway(c, gate, team, rand)
  c.restore()
  c.save()
  c.translate(spawn.x, spawn.y)
  if (sign < 0) c.rotate(Math.PI)
  fountain(c, team, map.fountainRadius, rand)
  c.restore()
  plinth(c, core, 3.83, team, rand)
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
  footpaths(c, map.trails, rand)
  banks(c, mask, map, rand)
  map.lanes.forEach((points, i) => lane(c, points, map.laneWidths[i] / 2, rand))
  for (const camp of map.camps) {
    if (camp.kind === 'dragon' || camp.kind === 'titan') den(c, mask, camp, rand)
    else clearing(c, camp, rand)
  }
  map.spawns.forEach((spawn, team) => courtyard(c, map, team, seed(431 + 127 * spawn.x + spawn.y)))
  for (const tower of [...map.towers, ...map.baseTowers, ...map.inhibitors]) plinth(c, tower, 2.18, tower.team, rand)
  c.globalCompositeOperation = 'lighter'
  for (const [x, y] of fires) wash(c, x, y, 3.8, '#ffac4b5a')
  occlusion(mask, shadows)
  return [c, mask].map(ctx => {
    const tex = new THREE.CanvasTexture(ctx.canvas)
    tex.flipY = false
    return tex
  })
}
