import { map } from '../shared/map.js'
import { heroes, skillFor } from '../shared/data.js'
import { destination, smartAim } from '../shared/aim.js'
import { head } from './ui.js'
import { clearSight } from './vision-mask.js'
import { path, seed } from './environment/gardenPaths.js'

const size = map.size
const scale = 3
const tau = Math.PI * 2
const colors = { ally: '#50e5ff', enemy: '#ff6663', me: '#ffed92' }
const ink = '#071623'
const camps = map.camps.filter((p) => p.kind === 'dragon' || p.kind === 'titan')
const signalColors = { attack: '#ff704c', retreat: '#fff05a', group: '#66ffad', here: '#8aeaff' }
const signalIcons = { attack: '!', retreat: '×', group: '+', here: '•' }

function circle(c, x, y, r, fill, outline, width = 0.7) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  if (outline) {
    c.strokeStyle = outline
    c.lineWidth = width
    c.stroke()
  }
}

function line(c, points, width, color) {
  c.beginPath()
  for (const p of points) c.lineTo(p.x, p.y)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}

function tile(c, x, y, r, color, border) {
  c.beginPath()
  c.moveTo(x, y - r)
  c.lineTo(x + r, y)
  c.lineTo(x, y + r)
  c.lineTo(x - r, y)
  c.closePath()
  c.fillStyle = color
  c.fill()
  if (border) {
    c.strokeStyle = border
    c.lineWidth = 0.85
    c.stroke()
  }
}

function frame(c, inset) {
  c.beginPath()
  c.roundRect(inset, inset, size - 2 * inset, size - 2 * inset, 2.7 - inset)
}

// All ground art is baked once, in the same world space as the movement obstacles.
function woodland(c, random) {
  for (const { x, y, r } of map.walls) circle(c, x + 0.45, y + 0.9, r + 0.55, '#0a262bae')
  for (const { x, y, r } of map.walls) circle(c, x, y, r + 0.25, '#122d36')
  for (const { x, y, r } of map.walls) circle(c, x, y - 0.5, r, '#677967')
  for (const { x, y, r } of map.walls) {
    circle(c, x, y - 0.24, r - 0.12, '#223d38')
    for (let i = 0; i < r; i++) {
      const a = random() * tau,
        b = random() * r * 0.73
      const u = x + b * Math.sin(a),
        v = y + b * Math.cos(a)
      const w = 0.66 + random() * 0.94
      c.fillStyle = '#0d2b2f'
      c.beginPath()
      c.moveTo(u, v - 1.85 * w)
      c.lineTo(u + w, v + 0.6 * w)
      c.lineTo(u, v + 0.9 * w)
      c.lineTo(u - w, v + 0.6 * w)
      c.fill()
      c.fillStyle = i % 2 ? '#396549' : '#44794e'
      c.beginPath()
      c.moveTo(u, v - 1.85 * w)
      c.lineTo(u, v + 0.68 * w)
      c.lineTo(u - w, v + 0.3 * w)
      c.fill()
    }
  }
  for (const { x, y, r, dx, dy } of map.brush) {
    line(c, [{ x: x - dx, y: y - dy }, { x: x + dx, y: y + dy }], 2 * r, '#43733d')
    for (let i = 0; i < 15; i++) {
      const t = random() * 2 - 1
      const u = x + t * dx + (random() - 0.5) * r * 1.25,
        v = y + t * dy + (random() - 0.22) * r
      c.beginPath()
      c.moveTo(u, v)
      c.lineTo(u + 0.4, v - 1.35)
      c.strokeStyle = i % 2 ? '#8dbc4d' : '#bdd47a'
      c.lineWidth = 0.45
      c.stroke()
    }
  }
}

function valley(team) {
  const paper = document.createElement('canvas')
  paper.width = paper.height = size * scale
  const c = paper.getContext('2d')
  c.scale(scale, scale)
  c.lineCap = c.lineJoin = 'round'
  const random = seed(137)
  c.fillStyle = '#456942'
  c.fillRect(0, 0, size, size)
  for (let i = 0; i < 2600; i++) {
    circle(c, random() * size, random() * size, random() * 4, i % 2 ? '#b5bf6619' : '#0b3e382e')
  }
  for (const [index, p] of map.cores.entries()) {
    const tint = team === index ? '#366979' : '#785052'
    circle(c, p.x, p.y, 19, '#404e49', '#baa975a6', 0.6)
    circle(c, p.x, p.y, 17.5, tint, '#bab99587', 0.4)
    circle(c, p.x, p.y, 9, '#e3c5921c', '#bfb38864', 0.5)
    circle(c, p.x, p.y, 7.5, null, '#e1cc9394', 0.3)
  }
  // Let both mouths widen against the banks. Roads go over the river at crossings.
  for (const [width, color] of [[11, '#284a40'], [9.8, '#4aafae'], [8.2, '#278697'], [5, '#21647e']]) {
    line(c, map.river, width, color)
    for (const end of [map.river[0], map.river.at(-1)]) circle(c, end.x, end.y, width / 2 + 1.3, color)
  }
  const river = path(map.river)
  for (let i = 0; i < 240; i++) {
    const [x, y] = river.at(random() * river.length, (random() - 0.5) * 9)
    c.fillStyle = '#a9ffff33'
    c.fillRect(x, y, 1.3, 0.38)
  }
  for (const [index, lane] of map.lanes.entries()) {
    const wide = index === 1 ? 7.6 : 6.5
    line(c, lane, wide + 1.4, '#344633bd')
    line(c, lane, wide, '#818253')
    line(c, lane, wide - 1.5, '#a09573')
    line(c, lane, wide - 3, '#a9ad963f')
    c.setLineDash([0.16, 1.9])
    line(c, lane, wide - 3.1, '#d9d7b326')
    c.setLineDash([])
  }
  for (const { x, y, kind } of map.camps) {
    if (kind === 'dragon' || kind === 'titan') {
      circle(c, x, y, 6.3, '#214868', kind === 'dragon' ? '#e1884a' : '#b98aeb', 0.65)
      circle(c, x, y, 5.5, '#0a233b', '#838b6e', 0.4)
    } else {
      circle(c, x, y, kind === 'small' ? 1.65 : 2.45, '#192d2c', '#d9bc76aa', 0.42)
      circle(c, x, y, 0.8, kind === 'red' ? '#ff7651' : kind === 'blue' ? '#5cbaff' : '#d2b977')
    }
  }
  woodland(c, random)
  for (let i = 0; i < 4900; i++) {
    c.fillStyle = i % 2 ? '#fbefac10' : '#060f191c'
    c.fillRect(random() * size, random() * size, random() + 0.2, 0.48)
  }
  const shade = c.createRadialGradient(60, 60, 36, 60, 60, 81)
  shade.addColorStop(0, '#051e240c')
  shade.addColorStop(1, '#0012288a')
  c.fillStyle = shade
  c.fillRect(0, 0, size, size)
  return paper
}

// The server filters out concealed enemies. The veil shows allied sight on the ground
// without dimming public information such as intact towers and objective timers.
function fogLayer(team) {
  const veil = document.createElement('canvas')
  veil.width = veil.height = size * 2
  const c = veil.getContext('2d')
  c.scale(2, 2)
  c.fillStyle = '#021026'
  const reveal = document.createElement('canvas')
  reveal.width = reveal.height = 64
  const light = reveal.getContext('2d')
  const radius = reveal.width / 2
  const feather = 3
  const blend = light.createRadialGradient(radius, radius, radius - 2 * feather, radius, radius, radius)
  blend.addColorStop(0, '#000')
  blend.addColorStop(1, '#0000')
  light.fillStyle = blend
  light.fillRect(0, 0, reveal.width, reveal.height)
  // Center the soft edge on the server's hard visibility boundary.
  function illuminate({ x, y }, range) {
    const r = (range * radius) / (radius - feather)
    c.drawImage(reveal, x - r, y - r, r * 2, r * 2)
  }
  return ({ units, wards, reveals }) => {
    c.globalCompositeOperation = 'source-over'
    c.fillRect(0, 0, size, size)
    clearSight(c, team, units, wards, reveals, illuminate)
    return veil
  }
}

function structure(c, x, y, color, core) {
  if (core) {
    circle(c, x, y, 5.2, ink, color)
    tile(c, x, y, 4.3, color)
    tile(c, x, y - 0.6, 2.2, '#fff9dc')
  } else {
    circle(c, x, y, 3.15, ink, color, 0.55)
    c.fillStyle = color
    c.fillRect(x - 1.9, y - 1.36, 3.8, 1.08)
    c.fillRect(x - 1.1, y - 0.4, 2.2, 1.6)
    c.fillRect(x - 1.65, y + 1.1, 3.3, 0.76)
    c.fillStyle = '#fffde3'
    c.fillRect(x - 0.58, y - 2, 1.16, 1.25)
  }
}

function epic(c, x, y, kind, timer) {
  const color = kind === 'dragon' ? '#ffd472' : '#da97ff'
  if (timer > 0) {
    circle(c, x, y, 4.4, '#06142cce', color, 0.42)
    c.font = 'bold 4.6px sans-serif'
    c.fillStyle = '#fff2d8'
    c.fillText(Math.ceil(timer), x, y + 0.3, 7.4)
  } else {
    circle(c, x, y, 4.7, ink, color)
    c.fillStyle = color
    c.beginPath()
    c.moveTo(x, y + 3.4)
    c.lineTo(x - 2.65, y + 0.6)
    c.lineTo(x - 3.2, y - 3.1)
    c.lineTo(x - 1, y - 1.3)
    c.lineTo(x, y - 2.55)
    c.lineTo(x + 1, y - 1.3)
    c.lineTo(x + 3.2, y - 3.1)
    c.lineTo(x + 2.65, y + 0.6)
    c.fill()
    tile(c, x, y + 0.6, 1.2, ink)
  }
}

function portrait(c, x, y, image, color, angle) {
  const r = angle === undefined ? 4.35 : 5.15
  circle(c, x, y, r + 1.5, color, ink, 0.88)
  if (image.naturalWidth) {
    c.save()
    circle(c, x, y, r, null, ink, 0.35)
    c.clip()
    c.imageSmoothingQuality = 'high'
    c.drawImage(image, x - r, y - r, r * 2, r * 2)
    c.restore()
  }
  if (angle !== undefined) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.beginPath()
    c.moveTo(6.7, -2.9)
    c.lineTo(11.2, 0)
    c.lineTo(6.7, 2.9)
    c.closePath()
    c.strokeStyle = ink
    c.lineWidth = 0.92
    c.stroke()
    c.fillStyle = color
    c.fill()
    c.restore()
  }
}

function ping(c, x, y, { kind, age }) {
  const color = signalColors[kind]
  const fade = Math.min(1, 3 - age)
  if (fade <= 0) return
  for (let i = 0; i < 2; i++) {
    const t = (age * 1.35 + i * 0.5) % 1
    c.globalAlpha = fade * (1 - t)
    circle(c, x, y, 3 + 14 * t, null, color, 1.3)
  }
  c.globalAlpha = fade
  tile(c, x, y, 5.8, color, ink)
  c.fillStyle = ink
  c.font = 'bold 7px sans-serif'
  c.fillText(signalIcons[kind], x, y + 0.25)
  c.globalAlpha = 1
}

function waypoint(c, { x, y }) {
  circle(c, x, y, 2.65, '#112a24ad', '#7cffae', 0.95)
  tile(c, x, y, 1.28, '#f4ffe2')
}

function wardMarker(c, { x, y }) {
  c.beginPath()
  c.moveTo(x, y - 3.4)
  c.lineTo(x + 1.3, y - 1.3)
  c.lineTo(x + 3.35, y)
  c.lineTo(x + 1.3, y + 1.3)
  c.lineTo(x, y + 3.4)
  c.lineTo(x - 1.3, y + 1.3)
  c.lineTo(x - 3.35, y)
  c.lineTo(x - 1.3, y - 1.3)
  c.closePath()
  c.fillStyle = ink
  c.fill()
  c.strokeStyle = '#b3ffe7'
  c.lineWidth = 0.7
  c.stroke()
  circle(c, x, y, 1.1, '#32ffcb')
}

export function createMinimap(canvas, team) {
  canvas.width = canvas.height = size * scale
  const c = canvas.getContext('2d')
  c.scale(scale, scale)
  c.lineJoin = 'round'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const paper = valley(team)
  const fog = fogLayer(team)
  const edge = c.createLinearGradient(0, 0, size * 0.36, size)
  edge.addColorStop(0, '#d7bd79')
  edge.addColorStop(0.23, '#91774d')
  edge.addColorStop(0.63, '#6e6049')
  edge.addColorStop(1, '#b1986a')
  const faces = heroes.map((_, index) => {
    const image = new Image()
    image.src = head(index)
    return image
  })
  const color = (u) => (u.team === team ? colors.ally : colors.enemy)

  function draw(state, myId, focus, signals, goal, aim) {
    c.clearRect(0, 0, size, size)
    c.save()
    frame(c, 0.65)
    c.clip()
    c.drawImage(paper, 0, 0, size, size)
    c.globalAlpha = 0.54
    c.drawImage(fog(state), 0, 0, size, size)
    c.globalAlpha = 1
    c.beginPath()
    for (const corner of focus.corners) c.lineTo(corner.x, corner.y)
    c.closePath()
    c.fillStyle = '#d3f7ff15'
    c.fill()
    c.lineWidth = 1.6
    c.strokeStyle = '#01131b99'
    c.stroke()
    c.lineWidth = 0.75
    c.strokeStyle = '#f2fffff0'
    c.stroke()
    for (const p of state.wards) wardMarker(c, p)
    for (const p of camps) epic(c, p.x, p.y, p.kind, state.epics[p.kind])
    for (const unit of state.units) {
      if (unit.hidden || unit.hp <= 0) continue
      const { x, y } = unit
      if (unit.kind === 'minion') {
        if (unit.type === 'super') tile(c, x, y, 2.35, color(unit), ink)
        else circle(c, x, y, unit.type === 'cannon' ? 1.65 : 1.05, color(unit), ink, 0.32)
      } else if (unit.kind === 'keg') {
        tile(c, x, y, 1.6, unit.owner === myId ? colors.me : color(unit), ink)
      } else if (unit.kind === 'tower' || unit.kind === 'core') {
        structure(c, x, y, color(unit), unit.kind === 'core')
      } else if (unit.kind === 'monster' && unit.type !== 'dragon' && unit.type !== 'titan') {
        circle(c, x, y, unit.type === 'small' ? 1.35 : 1.95, '#ffca59', ink, 0.55)
      }
    }
    let player
    for (const u of state.units) {
      if (u.kind !== 'hero' || u.hidden || u.hp <= 0) continue
      if (u.id === myId) player = u
      else portrait(c, u.x, u.y, faces[u.type], color(u))
    }
    if (player) {
      if (goal) waypoint(c, goal)
      portrait(c, player.x, player.y, faces[player.type], colors.me, player.angle)
    }
    for (const p of signals) ping(c, p.x, p.y, p)
    const skill = player && aim?.skill >= 0 && skillFor(player, aim.skill)
    if (skill?.global && !aim.cancel) {
      const direction = aim.ground || aim.x || aim.y
        ? aim
        : smartAim(state.units, player, aim.skill, skill, (u) => !u.hidden)
      const { x, y } = aim.ground ?? destination(player, skill, direction.x, direction.y)
      circle(c, x, y, skill.radius, '#32eaff44', ink, 2.4)
      circle(c, x, y, skill.radius, null, '#84faff', 1.2)
      circle(c, x, y, 0.95, '#fffde4', ink, 0.45)
    }
    c.restore()
    frame(c, 1.4)
    c.strokeStyle = ink
    c.lineWidth = 1
    c.stroke()
    frame(c, 0.65)
    c.strokeStyle = edge
    c.lineWidth = 0.94
    c.stroke()
  }

  function toWorld(clientX, clientY) {
    const bounds = canvas.getBoundingClientRect()
    const clamp = (t) => size * Math.max(0, Math.min(1, t))
    return {
      x: clamp((clientX - bounds.left) / bounds.width),
      y: clamp((clientY - bounds.top) / bounds.height),
    }
  }
  return { draw, toWorld }
}
