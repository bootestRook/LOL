import { Color } from 'three'
import { heroes } from '../../shared/data.js'

const { sin, cos, min, atan2, PI } = Math
const tau = 2 * PI
const [dash, , field, spin] = heroes[8].skills
const pine = new Color(0x075656)
const cinnabar = new Color(0xff632d)
const ease = p => p * (2 - p)

function swallow(b, x, y, z, size, angle, tint, fade) {
  b.ink.stamp('swallow', x, y, z, size * 1.12, size * 1.17, angle, pine, fade)
  b.ink.stamp('swallow', x, y, z + .02, size, size, angle, tint, fade)
  b.light.stamp('swallow', x, y, z + .03, size, size, angle, b.white, .61 * fade)
  b.light.sprite('glow', x, y, z, size * 1.52, tint, .41 * fade)
}

// Marks can land on separate attacks, so use the location of the second hit.
export function drawWeave(b, { x, y }, p) {
  const fade = 1 - p * p
  const reach = .66 + .89 * ease(p)
  for (const sign of [-1, 1]) {
    const color = sign === 1 ? b.gold : b.magic[8]
    const a = sign * (.84 - p * .23)
    b.ink.sprite('needle', x, y, 1.3, 2.4 * fade, pine, fade, a, 1.5)
    b.ink.stamp('needle', x, y, 1.3, reach * 2.5, 1.58 * fade, a, color, fade, true)
    b.light.stamp('needle', x, y, 1.3, reach * 2, .49 * fade, a, b.white, fade, true)
  }
  b.flash(x, y, 1.3, 2.12 * fade, b.gold, fade, .21)
  b.ink.sprite('kiteFrame', x, y, 1.3, reach * 1.88, b.gold, fade)
}

function crossing(b, e, p) {
  const { x, y, tx, ty, skill } = e
  const a = atan2(ty - y, tx - x)
  const fade = 1 - p
  const radius = dash.radius
  const color = e.kind === 'kite' ? b.gold : b.magic[8]
  const width = radius * fade
  b.ink.line('spark', x, y, .48, tx, ty, 1, width * .98, pine, .84 * fade)
  b.ink.line('spark', x, y, .48, tx, ty, 1, width * .72, color, fade)
  b.light.line('silk', x, y, .48, tx, ty, 1, width * .16, b.white, fade)
  b.light.line('plume', tx, ty, 1, x, y, .48, width * 3, color, .84 * fade)
  if (skill === -1) return
  for (const sign of [-1, 1]) {
    const dx = -sin(a) * radius * sign, dy = cos(a) * radius * sign
    b.ink.line('needle', x + dx, y + dy, .2, tx + dx, ty + dy, .24, .58, color, fade)
    b.light.line('needle', x + dx, y + dy, .22, tx + dx, ty + dy, .26, .22, b.white, fade)
  }
  const t = ease(min(1, p * 2.15))
  swallow(b, x + (tx - x) * t, y + (ty - y) * t, 1.12, 1.66 * fade, a, color, fade)
  b.flash(tx, ty, .9, 1.61 * fade, color, fade)
}

// Keep the swap trails thin: flying along the line deals no damage.
function exchange(b, { src, x, y, tx, ty }, p) {
  const caster = b.units.find(u => u.id === src)
  // Movement can be cut short by another spell or crowd control.
  if (!caster?.dashing || !caster.kite) return
  const dx = tx - x, dy = ty - y
  const angle = atan2(dy, dx)
  const arc = sin(PI * p)
  for (const back of [false, true]) {
    const color = back ? b.gold : cinnabar
    const { x: px, y: py } = back ? caster.kite : caster
    const ox = (back ? tx : x) * .55 + px * .45
    const oy = (back ? ty : y) * .55 + py * .45
    const lift = 1 + arc * (back ? .86 : -.26)
    b.ink.line('plume', px, py, lift, ox, oy, .95, .63, color, .9 * arc)
    b.light.line('spark', px, py, lift, ox, oy, .95, .19, b.white, arc)
    swallow(b, px, py, lift, 1.1 + .55 * arc, back ? angle + PI : angle, color, min(1, arc * 3))
  }
}

function whirl(b, e, p) {
  const { x, y } = e
  const paper = e.kind === 'kite'
  const color = paper ? b.gold : b.magic[8]
  const fade = 1 - p * p, sign = paper ? -1 : 1
  const r = spin.radius
  b.ink.ring('ripple', x, y, .13, r, pine, .74 * fade)
  b.tell.ring('boundary', x, y, .15, r, e.team === b.team ? color : b.teamColors[1], .78 * fade)
  for (let i = 0; i < 2; i++) {
    const a = PI * i + sign * tau * ease(p)
    const h = .37 + .28 * i
    b.ink.sweep(x, y, h, r, .87, a, sign * 2.9, pine, fade, .34)
    b.light.sweep(x, y, h, r, .68, a, sign * 2.74, color, fade, .34)
    b.light.sweep(x, y, h, r - .16, .15, a, sign * 2.21, b.white, fade, .34)
    swallow(b, x + (r - .12) * cos(a), y + (r - .12) * sin(a), h + .18,
      1.19 * fade, a + sign * PI / 2, color, fade)
  }
}

export function drawKite(b, e, p) {
  if (e.skill === 3) return whirl(b, e, p)
  if (e.skill === 0 || e.skill === -1) return crossing(b, e, p)
  if (e.skill === 1 || e.second) return exchange(b, e, p)
  const { x, y, tx, ty } = e
  const fade = 1 - p, t = ease(min(1, p * 2.4))
  const cx = (x + tx) / 2, cy = (y + ty) / 2
  const a = atan2(ty - y, tx - x)
  for (const back of [false, true]) {
    const ox = back ? tx : x, oy = back ? ty : y
    const px = ox + (cx - ox) * t, py = oy + (cy - oy) * t
    const h = .6 + sin(PI * t) * .64
    const color = back ? b.gold : b.magic[8]
    b.ink.line('plume', px, py, h, ox, oy, .92, field.width, color, fade)
    b.light.line('spark', ox, oy, .94, px, py, h, .18, color, fade)
    swallow(b, px, py, h, 1.96 * fade, back ? a + PI : a, color, fade)
  }
  b.wave(cx, cy, field.radius * ease(min(1, .23 + 2.1 * p)), b.magic[8], fade)
  b.light.ring('kiteFrame', cx, cy, .18, field.radius * t, b.gold, fade)
  b.burst(cx, cy, .3, field.radius, b.gold, p, 10, e.id, 'swallow')
}

export function drawKiteShard(b, { x, y, tx, ty }, p) {
  const dx = tx - x, dy = ty - y
  const t = min(1, p * 1.31), tail = Math.max(0, 1.31 * p - .35)
  const px = x + dx * t, py = y + dy * t
  const height = .52 + .66 * t + .73 * sin(t * PI)
  const fade = min(1, (1 - p) * 4)
  const ox = x + dx * tail, oy = y + dy * tail
  const h = .52 + .66 * tail + .73 * sin(tail * PI)
  b.ink.line('plume', px, py, height, ox, oy, h, .46, cinnabar, .72 * fade)
  b.light.line('spark', ox, oy, h, px, py, height, .14, b.gold, fade)
  swallow(b, px, py, height, .95 * fade, atan2(dy, dx), b.gold, fade)
  if (t === 1) b.flash(tx, ty, 1.18, .67 * fade, b.gold, fade)
}

// Render the tether from the interpolated actor only while both ends are visible.
export function kiteThread(b, u, t) {
  const { x, y, kite } = u
  const fade = min(1, u.kiteTime * 6)
  const dx = kite.x - x, dy = kite.y - y
  if (dx * dx + dy * dy < .64) return
  const pulse = .5 + .36 * sin(t * 3.5)
  b.ink.line('silk', x, y, .71, kite.x, kite.y, 1.16, .087, cinnabar, .87 * fade)
  b.light.line('silk', x, y, .71, kite.x, kite.y, 1.16, .028, b.gold, .98 * fade)
  b.flash(x + dx * pulse, y + dy * pulse, .71 + .45 * pulse, .51, b.gold, fade)
}

function windField(b, { x, y }, shards, t, edge, fade) {
  const r = field.radius
  b.ink.ring('disc', x, y, .1, r, pine, .36 * fade)
  b.ink.ring('ripple', x, y, .12, r, edge, .44 * fade)
  b.ink.ring('kiteFrame', x, y, .14, r, b.gold, .61 * fade)
  b.tell.ring('boundary', x, y, .16, r, edge, .86 * fade)
  b.light.ring('boundary', x, y, .17, r, b.gold, .58 * fade)
  for (let i = 0; i < field.shards; i++) {
    if (!(shards & (1 << i))) continue
    const a = i * tau / field.shards
    const px = x + r * cos(a), py = y + r * sin(a)
    const lift = .52 + .12 * sin(t * 3 + i * PI)
    b.ink.line('silk', px, py, .1, px, py, lift, .08, cinnabar, fade)
    swallow(b, px, py, lift, 1.11, a + PI, b.gold, fade)
  }
}

// Snapshots can reveal either marker independently of the moving hero.
export function kiteGround(b, u, t) {
  // A mark can outlast the paper itself. Its colour and slant match the
  // corresponding stroke of the X drawn when the second source connects.
  if (u.kiteMarks) for (const { id, sources } of u.kiteMarks) {
    const target = b.units.find(v => v.id === id)
    if (!target || target.hidden || !target.hp) continue
    const x = target.x, y = target.y + target.r + .52
    const color = sources === 1 ? b.magic[8] : b.gold
    const tilt = sources === 1 ? -.84 : .84
    b.tell.sprite('shard', x, y, .51, 1.03, pine, .86, PI / 2, 1.1)
    b.tell.sprite('kiteFrame', x, y, .51, 1.19, color, .8)
    b.tell.stamp('needle', x, y, .51, 1.06, .88, tilt, color, 1, true)
  }
  if (!u.kite && !u.kiteField) return
  const edge = u.team === b.team ? b.magic[8] : b.teamColors[1]
  const fade = min(1, u.kiteTime * 5)
  if (u.kiteField) windField(b, u.kiteField, u.kiteShards, t, edge, fade)
  if (!u.kite) return
  const { x, y } = u.kite
  b.ink.ring('disc', x, y, .11, .96, pine, .58 * fade)
  b.tell.ring('kiteFrame', x, y, .13, 1.22, edge, fade)
  b.light.ring('glow', x, y, .16, 1.54, edge, .6 * fade)
  for (let i = 0; i < u.swaps; i++) {
    const px = x + (i - (u.swaps - 1) / 2) * .42
    b.tell.sprite('shard', px, y + .89, .25, .44, pine, fade, PI / 2, 1.23)
    b.tell.sprite('shard', px, y + .89, .25, .32, b.gold, fade, PI / 2, 1.29)
  }
}
