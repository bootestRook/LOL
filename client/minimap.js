import { map } from '../shared/map.js'
import { heroes, skillFor } from '../shared/data.js'
import { destination, smartAim, structure } from '../shared/aim.js'
import { farLocation, trinkets } from '../shared/vision.js'
import { head } from './ui.js'
import { clearSight } from './vision-mask.js'
import { controlledHero } from './player-motion.js'
import { parapet } from './environment/paving.js'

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

// The courtyard and its gate openings share the ground's orientation even on red team.
function courtyard(c, index, ally) {
  c.save()
  const spawn = map.spawns[index], court = map.courts[index]
  const edge = ally ? '#97ccca' : '#dba581'
  c.translate(court.x, court.y)
  if (spawn.x > spawn.y) c.rotate(Math.PI)
  c.beginPath()
  for (const [x, y] of parapet) c.lineTo(x, y)
  c.closePath()
  c.fillStyle = ally ? '#467f93cd' : '#a75753cd'
  c.fill()
  c.strokeStyle = edge
  c.lineWidth = 0.85
  c.stroke()
  c.restore()
  circle(c, spawn.x, spawn.y, map.fountainRadius, ally ? '#285470' : '#763f49', edge)
}

// Fill overlapping cliff discs as a single silhouette. Only the outer rim
// should be visible at HUD scale, including in places without allied sight.
function woodland(c) {
  c.beginPath()
  for (const { x, y, r } of map.walls) {
    c.moveTo(x + r, y)
    c.arc(x, y, r, 0, tau)
  }
  c.save()
  c.shadowColor = '#142c2cbd'
  c.shadowOffsetY = 0.47 * scale
  c.shadowBlur = 0.85 * scale
  c.fillStyle = '#132e28'
  c.fill()
  c.restore()
  for (const { x, y, r, dx, dy } of map.brush) {
    const strip = [{ x: x - dx, y: y - dy }, { x: x + dx, y: y + dy }]
    line(c, strip, 2 * r, '#466b37')
    line(c, strip, 2 * r - 1, '#9eca5b')
  }
}

// Baked once. Layer trails, water and lanes in the same order as the 3D ground.
function valley(team) {
  const paper = document.createElement('canvas')
  paper.width = paper.height = size * scale
  const c = paper.getContext('2d')
  c.scale(scale, scale)
  c.lineCap = c.lineJoin = 'round'
  const mid = size / 2
  const canopy = c.createRadialGradient(mid, mid, size * 0.27, mid, mid, size * 0.62)
  canopy.addColorStop(0, '#728455')
  canopy.addColorStop(1, '#365544')
  c.fillStyle = canopy
  c.fillRect(0, 0, size, size)
  for (const trail of map.trails) line(c, trail, 5, '#998f64')
  line(c, map.river, map.riverWidth, '#68c2ba')
  line(c, map.river, map.riverWidth - 1.6, '#2798af')
  line(c, map.river, map.riverWidth - 5, '#227a99')
  for (const [index, lane] of map.lanes.entries()) {
    const wide = map.laneWidths[index]
    line(c, lane, wide, '#a1915f')
    line(c, lane, wide - 1.4, '#d5c18d')
  }
  for (const index of map.courts.keys()) courtyard(c, index, team === index)
  for (const { x, y, kind } of map.camps) {
    if (kind === 'dragon' || kind === 'titan') {
      circle(c, x, y, 6.3, '#214868', kind === 'dragon' ? '#e1884a' : '#b98aeb', 0.65)
      circle(c, x, y, 5.5, '#0a233b', '#838b6e', 0.4)
    } else {
      circle(c, x, y, kind === 'small' ? 1.65 : 2.45, '#192d2c', '#d9bc76aa', 0.42)
      circle(c, x, y, 0.8, kind === 'red' ? '#ff7651' : kind === 'blue' ? '#5cbaff' : '#d2b977')
    }
  }
  woodland(c)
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

function structureMarker(c, { x, y, kind }, color) {
  if (kind === 'core') {
    circle(c, x, y, 4.8, ink, color, 0.8)
    tile(c, x, y, 4.1, color)
    tile(c, x, y - 0.5, 2, '#fff9dc')
  } else if (kind === 'inhibitor') {
    tile(c, x, y, 2.9, color, ink)
    tile(c, x, y - 0.3, 1.1, '#fff9dc')
  } else {
    circle(c, x, y, 3.2, ink, color, 0.7)
    c.fillStyle = color
    c.fillRect(x - 2.25, y - 1.65, 4.5, 1.35)
    c.fillRect(x - 1.3, y - 0.5, 2.6, 1.9)
    c.fillRect(x - 2, y + 1.3, 4, 1)
    c.fillStyle = '#fffde3'
    c.fillRect(x - 0.7, y - 2.4, 1.4, 1.5)
  }
}

function epic(c, { x, y, kind }, timer, fontSize) {
  const color = kind === 'dragon' ? '#ffd472' : '#da97ff'
  if (timer > 0) {
    circle(c, x, y, fontSize * 0.9, '#06142c', color, 0.6)
    c.font = `bold ${fontSize}px sans-serif`
    c.fillStyle = '#fff2d8'
    c.fillText(Math.ceil(timer), x, y + 0.4, fontSize * 1.55)
  } else {
    circle(c, x, y, 5.7, ink, color, 0.8)
    c.fillStyle = color
    c.beginPath()
    c.moveTo(x, y + 4.1)
    c.lineTo(x - 3.2, y + 0.7)
    c.lineTo(x - 3.9, y - 3.7)
    c.lineTo(x - 1.2, y - 1.6)
    c.lineTo(x, y - 3.1)
    c.lineTo(x + 1.2, y - 1.6)
    c.lineTo(x + 3.9, y - 3.7)
    c.lineTo(x + 3.2, y + 0.7)
    c.fill()
    tile(c, x, y + 0.7, 1.5, ink)
  }
}

function portrait(c, unit, image, color, angle) {
  const { x, y } = unit
  const r = angle === undefined ? 4.9 : 5.4
  if (unit.owner != null) {
    // The controlled arrow follows the mask, even when it borrows an enemy's form.
    tile(c, x, y, r + 1.6, color, ink)
    tile(c, x, y, r, '#7b1f22')
    c.fillStyle = '#fff4d2'
    c.font = 'bold 5.5px sans-serif'
    c.fillText('偶', x, y + .25)
  } else {
    circle(c, x, y, r + 1.5, color, ink, 0.88)
    if (image.naturalWidth) {
      c.save()
      circle(c, x, y, r, null, ink, 0.35)
      c.clip()
      c.imageSmoothingQuality = 'high'
      c.drawImage(image, x - r, y - r, r * 2, r * 2)
      c.restore()
    }
  }
  if (angle !== undefined) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.beginPath()
    c.moveTo(7, -3.2)
    c.lineTo(12, 0)
    c.lineTo(7, 3.2)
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

function preview(c, { x, y }, radius) {
  circle(c, x, y, radius, '#32eaff44', ink, 2.4)
  circle(c, x, y, radius, null, '#84faff', 1.2)
  circle(c, x, y, 0.95, '#fffde4', ink, 0.45)
}

function wardMarker(c, { x, y, trace, disabled, enemy, control, far, remaining }) {
  if (trace) return
  const tint = enemy ? '#ff6059' : disabled ? '#83989b' : control ? '#ffd78e' : far ? '#6acbff' : '#32ffcb'
  if (far && remaining) circle(c, x, y, 7 - remaining, null, tint, 1)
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
  c.strokeStyle = tint
  c.lineWidth = 0.7
  c.stroke()
  circle(c, x, y, 1.1, tint)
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
    c.lineWidth = 2
    c.strokeStyle = '#01131b99'
    c.stroke()
    c.lineWidth = 0.95
    c.strokeStyle = '#f2fffff0'
    c.stroke()
    for (const p of state.wards) wardMarker(c, p)
    // Keep three-digit timers near 8 CSS pixels on small screens without covering the river.
    const timerSize = Math.max(6.5, Math.min(9.5, 8 * size / canvas.clientWidth))
    for (const p of camps) epic(c, p, state.epics[p.kind], timerSize)
    for (const unit of state.units) {
      if (unit.far) {
        const { x, y } = unit.far
        circle(c, x, y, trinkets.far.radius, '#45baff33', '#83deff', 0.85)
        tile(c, x, y, 2.2, '#b7efff', ink)
      }
      if (unit.hidden || unit.hp <= 0) continue
      const { x, y } = unit
      if (unit.kind === 'minion') {
        if (unit.type === 'super') tile(c, x, y, 2.35, color(unit), ink)
        else circle(c, x, y, unit.type === 'cannon' ? 1.65 : 1.05, color(unit), ink, 0.32)
      } else if (unit.kind === 'keg') {
        tile(c, x, y, 1.6, unit.owner === myId ? colors.me : color(unit), ink)
      } else if (structure(unit)) {
        structureMarker(c, unit, color(unit))
      } else if (unit.kind === 'monster' && unit.type !== 'dragon' && unit.type !== 'titan') {
        circle(c, x, y, unit.type === 'small' ? 1.35 : 1.95, '#ffca59', ink, 0.55)
      }
    }
    const player = controlledHero(state.units, myId)
    for (const u of state.units) {
      if (u.kind !== 'hero' || u.hidden || u.hp <= 0 || u === player) continue
      portrait(c, u, faces[u.type], color(u))
    }
    if (player.hp) {
      if (goal) waypoint(c, goal)
      portrait(c, player, faces[player.type], colors.me, player.angle)
    }
    for (const p of signals) ping(c, p.x, p.y, p)
    const skill = player.hp && aim?.skill >= 0 && skillFor(player, aim.skill)
    if (player.hp && player.trinket === 'far' && aim?.skill === -2 && !aim.cancel) {
      const point = aim.ground ?? { x: player.x + aim.x, y: player.y + aim.y }
      circle(c, player.x, player.y, trinkets.far.range, null, '#91deffd9', 0.7)
      preview(c, farLocation(player, point), trinkets.far.radius)
    } else if (skill?.global && !aim.cancel) {
      const direction = aim.ground || aim.x || aim.y ? aim
        : smartAim(state.units, player, aim.skill, skill, (u) => !u.hidden)
      preview(c, aim.ground ?? destination(player, skill, direction.x, direction.y), skill.radius)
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
