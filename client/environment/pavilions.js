import { gates, stairs } from './paving.js'

const TAU = Math.PI * 2
const stone = 0x757f84, dark = 0x343d4d, edge = 0xb7b9ac
const bronze = 0x805433, gold = 0xd8ae69, glint = 0xffdf97
const teams = [
  { cloth: 0x2861a6, shadow: 0x1e365e, lit: 0x53d9fb },
  { cloth: 0xb93141, shadow: 0x602539, lit: 0xff6647 },
]

// The corner shop faces the healing circle. Keep the counter on the
// unwalkable plinth so the whole fountain stays open for the team.
function shop({ at, surface, lathe, face }, x, y, sign, team, lights) {
  at(x, y)
  const u = sign * Math.SQRT1_2
  const point = (w, d, h, color) => [x + (d + w) * u, y + (w - d) * u, h, color]
  surface(1)
  lathe(x, y, 0, [
    [-3, 2.86, dark], [.74, 2.8, stone], [.85, 2.91, edge], [1, 2.7, dark],
    [1.08, 2.73, gold], [1.1, 2.61, 0x824631],
  ], 12)
  surface(0)
  for (const k of [-1, 1]) {
    for (const d of [-1, 1]) {
      const [a, b] = point(k * 1.44, d)
      lathe(a, b, 1.1, [[0, .24, dark], [.24, .23, gold], [.3, .16, bronze],
        [2.04, .14, 0x9d3721], [2.19, .24, gold], [2.4, .39, 0x592519]], 8)
    }
    const [a, b] = point(k * 1.86, 1.47)
    lathe(a, b, 1.64, [[0, .043, gold], [.26, .11, 0xcf3714], [.34, .21, gold],
      [.46, .33, 0xff571c], [.77, .36, 0xffd060], [1.02, .29, 0xff8521],
      [1.1, .19, gold], [1.16, .054, bronze], [1.82, .045, bronze]], 8)
    lights.push([a, b, 2.37, 0xff8522, 1.97])
  }
  // A wood counter, brass bands and rows of coloured bottles.
  const lip = (w, d, h, color) => point(w * 1.55, d, h, color)
  face(lip(-1, 2, 1.08, bronze), lip(1, 2, 1.08, bronze), lip(1, 2, 1.73, gold), lip(-1, 2, 1.73, gold))
  face(lip(-1, 2, 1.73, gold), lip(1, 2, 1.73, gold), lip(1, .87, 1.73, bronze), lip(-1, .87, 1.73, bronze))
  for (const k of [-2, -1, 0, 1, 2]) {
    const [a, b] = point(k * .54, 1.66 - .12 * (k % 2))
    const tint = [0xdd3727, 0x6ffaba, team.lit, 0xff7915, 0x9483ff][k + 2]
    lathe(a, b, 1.73, [[0, .19, bronze], [.23, .24, tint], [.34, .12, tint],
      [.41, .09, glint], [.48, .12, gold]], 6)
  }
  // Four curved tiled slopes, each finished with upturned gilt eaves.
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2
    const tile = (t, r, h, color) => point(
      r * (Math.cos(a) + t * Math.sin(a)), r * (Math.sin(a) - t * Math.cos(a)),
      h + .43 * t ** 4 * (r / 2.4) ** 2, color)
    for (let j = 0; j < 12; j++) {
      const p = j / 6 - 1, q = (j + 1) / 6 - 1
      const band = (r, h, shade, end, z, tint) => face(
        tile(p, r, h, shade), tile(q, r, h, shade), tile(q, end, z, tint), tile(p, end, z, tint))
      band(2.26, 3.12, 0x69251f, 2.39, 3.29, gold)
      band(2.39, 3.29, gold, 2.4, 3.38, glint)
      const darkTile = j % 2 ? team.shadow : 0x234457
      band(2.4, 3.38, darkTile, 1.52, 3.61, team.cloth)
      band(1.52, 3.61, darkTile, .91, 3.93, team.cloth)
      band(.91, 3.93, darkTile, .12, 4.84, 0x619697)
    }
    face(tile(1, 2.55, 3.55, glint), tile(.91, 2.3, 3.47, gold),
      tile(.91, 1.51, 3.69, bronze), tile(1, .57, 4.75, gold))
  }
  lathe(x, y, 4.68, [[0, .44, bronze], [.15, .42, gold], [.27, .27, dark],
    [.52, .34, team.lit], [.77, .18, glint], [1.2, 0, gold]], 8)
}
// The stepped plinth meets the dragon model's feet at 1.5 above the playfield.
function plinth({ at, surface, lathe, face }, x, y, team) {
  at(x, y)
  surface(1)
  lathe(x, y, 0, [
    [-3, 2.35, dark], [.15, 2.54, dark], [.28, 2.54, stone], [.46, 2.37, edge],
    [.52, 2.13, dark], [1.06, 2.03, stone], [1.16, 2.27, dark], [1.32, 2.34, stone],
    [1.48, 2.25, edge],
  ], 12)
  surface(0)
  lathe(x, y, 0, [
    [1.48, 2.24, bronze], [1.5, 2.17, gold], [1.5, 2.11, dark], [1.5, 1.91, team.shadow],
    [1.5, 1.82, gold], [1.5, 1.74, stone], [1.5, 1.25, 0x293a42], [1.5, 1.06, 0x172331],
  ], 12)
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8
    const dx = Math.cos(a), dy = Math.sin(a)
    const p = (r, w, h, color) => [x + dx * r - dy * w, y + dy * r + dx * w, h, color]
    face(p(1.7, 0, 1.509, bronze), p(2, -.21, 1.509, gold), p(2.28, 0, 1.509, glint), p(2, .21, 1.509, gold))
    face(p(1.84, 0, 1.52, team.shadow), p(2, -.11, 1.52, team.cloth), p(2.14, 0, 1.52, team.lit), p(2, .11, 1.52, team.cloth))
    surface(1)
    lathe(x + dx * 2.1, y + dy * 2.1, 0, [
      [.12, .49, dark], [.5, .37, stone], [1.01, .31, stone], [1.27, .16, edge],
    ], 4, a + Math.PI / 4)
    surface(0)
  }
}

function brazier({ at, surface, lathe, face }, fires, x, y, h) {
  at(x, y)
  surface(1)
  lathe(x, y, 0, [
    [-.45, .84, dark], [h - .77, .69, stone], [h - .65, .82, edge], [h - .52, .8, stone],
  ], 4, Math.PI / 4)
  lathe(x, y, h, [
    [-.56, .48, bronze], [-.47, .43, gold], [-.36, .44, dark],
    [-.18, .7, bronze], [-.06, .77, glint], [0, .66, 0xbc4b19],
  ], 8)
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4 + Math.PI / 4
    const dx = Math.cos(a), dy = Math.sin(a)
    const tip = [x + dx * .64, y + dy * .64, h + .53, gold]
    const root = [x + dx * .63, y + dy * .63, h - .32, bronze]
    for (const s of [-1, 1]) {
      face(root, tip, [x + dx * .89 + dy * s * .17, y + dy * .89 - dx * s * .17, h - .02, s > 0 ? dark : glint])
    }
  }
  surface(4)
  lathe(x, y, h, [
    [0, .5, 0xf56417], [.27, .46, 0xfff08c, 0, 0, .25], [.63, .32, 0xffd53e, -.09, 0, .45],
    [1.07, .137, 0xff9613, .08, .06, .66], [1.54, 0, 0xff480d, -.09, -.09, 1],
  ], 6)
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4 + .46
    const dx = Math.cos(a), dy = Math.sin(a)
    lathe(x + dx * .35, y + dy * .35, h, [
      [.02, .18, 0xff9c16], [.35, .17, 0xfff8a9, dx * .09, dy * .09, .26],
      [.67, .092, 0xffac08, dx * .22, dy * .2, .58],
      [.92 + .19 * dx, 0, 0xff5509, dx * .15, dy * .15, .88],
    ], 4, a)
  }
  surface(0)
  fires.push([x, y, h + .35])
}

// Wind and highlights follow the same folds through the cloth and its stitched edge.
function pennant({ at, lathe, face }, x, y, dir, team) {
  at(x, y)
  lathe(x, y, 2.75, [
    [0, .106, dark], [2.67, .092, bronze], [2.84, .19, gold], [3.32, 0, glint],
  ], 6)
  function seam(t, h, color, raised) {
    const fold = Math.sin(t * 1.84 + .4)
    return [x + t * .42 * dir, y + .15 * fold + .054 * t + raised, 5.32 - h - t * .043 + .094 * fold,
      color, .9 + .17 * fold, t / 6]
  }
  const hem = [1.6, 1.68, 1.57, 1.56, 1.52, 1.39, 1.07]
  for (let i = 0; i < 6; i++) {
    const j = i + 1
    const weave = (a, b, c, d, top, bottom, lift = 0) => face(
      seam(i, a, top, lift), seam(j, b, top, lift), seam(j, c, bottom, lift), seam(i, d, bottom, lift))
    weave(0, 0, .105, .105, glint, gold)
    weave(.105, .105, hem[j] - .11, hem[i] - .11, team.cloth, team.shadow)
    weave(hem[i] - .11, hem[j] - .11, hem[j], hem[i], gold, bronze)
    if (i > 0 && i < 5) {
      const a = .28 + .235 * Math.abs(i - 3), b = .28 + .235 * Math.abs(j - 3)
      weave(a, b, b + .15, a + .15, glint, gold, .052)
      weave(1.51 - a, 1.51 - b, 1.66 - b, 1.66 - a, gold, bronze, .052)
    }
  }
  face(seam(2.38, .8, team.cloth, .08), seam(3, .555, team.lit, .08),
    seam(3.62, .8, team.cloth, .08), seam(3, 1.07, team.lit, .08))
}

function arcade(batch, point, rand, team, dir, across) {
  const { at, face, lathe, surface } = batch
  function pier(d, h, intact) {
    const [x, y] = point(d, -1.74)
    at(x, y)
    surface(6)
    lathe(x, y, 0, [
      [-3, 1.33, dark], [.55, 1.17, stone], [.78, 1.05, edge], [.9, .78, dark],
      [h - .27, .78, stone], [h - .17, .97, dark], [h, 1.03, edge], [h + .19, .91, stone],
    ], 4, Math.PI / 4)
    if (intact) {
      lathe(x, y, h, [[.14, .72, dark], [.49, .67, stone], [.91, .54, edge], [1.8, 0, stone]], 4, Math.PI / 4)
    } else {
      lathe(x, y, h, [[0, .72, dark], [.58, .64, 0x74875e]], 5, .4, .49)
    }
    for (const offset of [-.57, .57]) {
      const [fx, fy] = point(d + offset, -1.17)
      lathe(fx, fy, 0, [[.5, .19, dark], [h - .33, .136, edge], [h, .23, dark]], 5)
    }
    surface(0)
    lathe(x, y, h, [[-.32, .817, bronze], [-.23, .871, gold]], 4, Math.PI / 4)
    // Trapezoidal exterior buttress extending out over the cliff.
    const [bx, by] = point(d, -3.07)
    const [ex, ey] = point(d, -2.36)
    surface(6)
    lathe(bx, by, 0, [
      [-4.3, 1.42, dark], [.18, 1.33, stone], [.44, 1.19, edge],
      [.62, 1.1, dark], [h - .92, .83, 0x899480, ex - bx, ey - by],
      [h - .77, .73, edge, ex - bx, ey - by],
    ], 4, Math.PI / 4)
    surface(0)
  }
  // Tapered voussoirs create a pointed arch and the stumps of a fallen one.
  function vault(start, span, h, broken) {
    const mid = start + span / 2
    const [x, y] = point(mid, -1.74)
    at(x, y)
    surface(1)
    for (const sign of [-1, 1]) {
      const side = (t, width, depth, color) => {
        const a = t * Math.PI / 2
        const d = mid + sign * (span / 2 + width) * Math.cos(a)
        const z = h + (1.84 + width) * Math.sin(a) + .62 * (1 - Math.cos(a))
        return point(d, -1.74 + depth, z, color)
      }
      const count = broken ? (sign > 0 ? 2 : 3) : 6
      for (let i = 0; i < count; i++) {
        const t = i / 6, u = (i + .96) / 6
        const top = rand() < .3 ? 0x829162 : 0x98a099
        const section = (w, depth, tint, w2, depth2, tint2) => face(
          side(t, w, depth, tint), side(u, w, depth, tint),
          side(u, w2, depth2, tint2), side(t, w2, depth2, tint2))
        for (const k of [-1, 1]) {
          section(-.44, .43 * k, dark, -.28, .48 * k, edge)
          section(-.28, .48 * k, dark, .22, .43 * k, stone)
          section(.22, .43 * k, stone, .33, .36 * k, edge)
        }
        section(.33, -.36, top, .33, .36, top)
        section(-.44, -.43, dark, -.44, .43, dark)
        face(side(u, -.44, -.43, dark), side(u, -.44, .43, dark), side(u, .33, .36, stone), side(u, .33, -.36, stone))
      }
    }
    if (!broken) lathe(x, y, h, [[2, .29, bronze], [2.78, .51, stone], [2.92, .42, gold], [3.34, 0, edge]], 4, Math.PI / 4)
    surface(0)
  }
  pier(2.45, 2.49, true)
  pier(6.98, 2.49, false)
  pier(14.3, 2.75, false)
  pier(20.45, 2.75, true)
  vault(2.45, 4.53, 2.49, true)
  vault(14.3, 6.15, 2.75, false)
  // A suspended swallowtail under the arch. The fabric lifts at the split hem.
  const [ax, ay] = point(17.375, -1.74)
  at(ax, ay)
  surface(1)
  for (let j = 0; j < 8; j++) {
    const fold = (u, t, color) => {
      const v = (u - 4) * .252
      const top = 5.03 - .5 * Math.abs(v), hem = 1.91 - .74 * Math.abs(v)
      return [...point(17.375 + v, -1.74 + .21 * Math.sin(2.41 * u) + t * .29, top + (hem - top) * t,
        color, .95 + .17 * Math.cos(2.41 * u)), t * .87]
    }
    const band = (a, b, color, shade, endA = a, endB = b) => face(
      fold(j, a, color), fold(j + 1, endA, color), fold(j + 1, endB, shade), fold(j, b, shade))
    band(0, .06, glint, bronze)
    if (j >= 1 && j <= 6) {
      const a = .26 + Math.abs(j - 4) * .055, b = .26 + Math.abs(j - 3) * .055
      band(.06, a, team.cloth, team.cloth, .06, b)
      band(a, a + .045, glint, gold, b, b + .045)
      band(a + .045, 1 - a - .045, team.shadow, team.cloth, b + .045, 1 - b - .045)
      band(1 - a - .045, 1 - a, gold, bronze, 1 - b - .045, 1 - b)
      band(1 - a, .89, team.cloth, team.shadow, 1 - b, .89)
    } else band(.06, .89, team.cloth, team.shadow)
    band(.89, .94, gold, bronze)
    band(.94, 1, team.cloth, team.shadow)
  }
  surface(0)
  const [x, y] = point(across ? 6.98 : 14.3, -1.74)
  pennant(batch, x, y, dir, team)
}

// Lead-capped slate, pointed windows and a ridge finial for the watchtowers.
function steeple({ surface, lathe, face }, x, y, team) {
  surface(1)
  lathe(x, y, 0, [
    [2.34, 1.22, dark], [2.68, 1.04, stone], [2.86, 1.08, edge],
    [2.92, .92, dark], [3.89, .9, 0xa1a396], [4.03, 1.07, dark],
    [4.24, 1.19, edge], [4.29, 1.29, bronze], [4.39, 1.28, gold],
  ], 8, Math.PI / 8)
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8, dx = Math.cos(a), dy = Math.sin(a)
    const point = (r, t, h, color) => [x + dx * r - dy * t, y + dy * r + dx * t, h, color]
    face(point(.87, -.2, 3.02, team.shadow), point(.87, .2, 3.02, team.shadow),
      point(.86, .2, 3.57, 0x14252e), point(.86, -.2, 3.57, 0x14252e))
    face(point(.86, -.2, 3.57, dark), point(.86, .2, 3.57, dark), point(.86, 0, 3.84, 0x17242a))
    const l = point(1.21, -.49, 4.38, 0x345259), r = point(1.21, .49, 4.38, 0x26384e)
    const p = point(.68, -.275, 4.86, i % 2 ? team.cloth : 0x51778a)
    const q = point(.68, .275, 4.86, i % 2 ? team.shadow : 0x29485e)
    const top = point(.055, 0, 6.26, 0x909788)
    face(l, r, q, p)
    face(p, q, top)
    const ridge = point(.7, .29, 4.89, i % 2 ? gold : edge)
    face(point(.69, .14, 4.88, bronze), ridge, top)
    face(point(1.21, .23, 4.4, bronze), r, ridge, point(.69, .14, 4.88, bronze))
  }
  lathe(x, y, 6.16, [[0, .17, dark], [.19, .22, gold], [.34, .14, bronze], [.78, 0, glint]], 6)
}

// The low edging follows the seven painted treads down to the grass.
function stairRails({ at, surface, lathe }, cx, cy, side, team, shadows) {
  for (const { angle, offset, width, start } of gates) {
    const dx = Math.cos(angle) * side, dy = Math.sin(angle) * side
    for (const k of [-1, 1]) {
      const v = offset + k * (width + .23)
      for (let i = 0; i < stairs.rows; i++) {
        const d = start + (i + .5) * stairs.depth
        const x = cx + dx * d - dy * v, y = cy + dy * d + dx * v
        const h = .38 - .04 * i
        at(x, y)
        surface(i % 3 ? 1 : 6)
        lathe(x, y, 0, [
          [-.08, .389, dark], [h - .07, .385, stone], [h, .34, i % 3 ? edge : 0x949d87],
        ], 4, angle + Math.PI / 4)
        if (i === 0 || i === stairs.rows - 1) {
          lathe(x, y, h, [[-.04, .41, dark], [.04, .39, gold], [.09, .3, bronze],
            [.1, .23, team.shadow], [.17, 0, team.cloth]], 4, angle)
        }
        shadows.push([x + .1, y + .15, .72, .54])
      }
    }
  }
  surface(0)
}

// Build the four curtains along the high court directly on its collision discs.
// Gaps between discs are playable gates and never receive connecting masonry.
function ramparts(map, batch, fires, shadows, team, index) {
  const { at, face, lathe, surface } = batch
  const { x: cx, y: cy } = map.courts[index]
  const side = cx < cy ? 1 : -1
  stairRails(batch, cx, cy, side, team, shadows)
  const walls = map.walls.map(w => ({
    ...w, distance: Math.hypot(w.x - cx, w.y - cy),
    angle: Math.atan2(side * (w.y - cy), side * (w.x - cx)),
  })).filter(w => w.distance > 15 && w.distance <= 26 && w.angle >= -Math.PI / 2 && w.angle <= 0).sort((a, b) => a.angle - b.angle)
  function joins(a, b) {
    return b && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r
  }
  function curtain(a, b, level) {
    const d = Math.hypot(a.x - b.x, a.y - b.y)
    const dx = (b.x - a.x) / d, dy = (b.y - a.y) / d
    const w = Math.min(a.r, b.r) * .56
    const p = (t, s, h, color) => [a.x + dx * t - dy * s, a.y + dy * t + dx * s, h + level, color]
    const rows = [[-.12, w, dark], [.62, w, stone], [.8, w + .08, edge], [.89, w - .07, dark],
      [1.58, w - .23, stone], [1.7, w, dark], [1.83, w, edge], [1.98, w - .13, 0x828a82]]
    surface(1)
    for (const k of [-1, 1]) {
      let last
      for (const [h, width, tint] of rows) {
        const ring = [p(0, width * k, h, tint), p(d, width * k, h, tint)]
        if (last) face(last[0], last[1], ring[1], ring[0])
        last = ring
      }
      const blocks = Math.round(d / 1.33)
      for (let i = 0; i < blocks; i++) {
        const [x, y] = p(d * (i + .5) / blocks, (w - .4) * k, 0)
        const worn = Math.sin(x * 47 + y * 13)
        const h = .61 + .086 * worn - (worn < -.83 ? .25 : 0)
        surface(worn < 0 ? 6 : 1)
        lathe(x, y, 1.93 + level, [[0, .53, dark], [h - .12, .45, stone], [h, .38, worn < -.6 ? 0x819761 : edge]], 4, Math.atan2(dy, dx) + Math.PI / 4)
      }
      surface(1)
    }
    const cap = (t, k) => p(t, k * (w - .13), 1.98, stone)
    face(cap(0, 1), cap(d, 1), cap(d, -1), cap(0, -1))
    surface(0)
  }

  for (let i = 0; i < walls.length; i++) {
    const wall = walls[i], { x, y, r } = wall
    at(x, y)
    const next = joins(wall, walls[i + 1])
    // Small shifts in height keep overlapping courses at bends from flickering.
    const level = (i % 3) * .012
    if (next) curtain(wall, walls[i + 1], level)
    const end = !next || !joins(wall, walls[i - 1])
    shadows.push([x + .82, y + .9, r * 1.41, .9])
    surface(6)
    lathe(x, y, level, [
      [-.33, r, dark], [.49, r * .96, stone], [.62, r * .96, edge],
      [.75, r * .91, dark], [1.06, r * .84, 0x77817b], [1.17, r * .77, 0x6a766a],
    ], 8, Math.PI / 8)
    if (end && wall.distance > 20.5) {
      surface(1)
      lathe(x, y, 0, [
        [.85, 1.99, dark], [1.24, 1.82, stone], [1.32, 1.85, bronze], [1.4, 1.88, gold],
        [1.46, 1.76, dark], [2.03, 1.68, stone], [2.15, 1.89, dark], [2.32, 1.99, edge],
        [2.4, 1.91, 0x9da19c], [2.4, 1.45, dark], [2.41, 1.26, team.cloth], [2.42, 1.02, team.shadow],
      ], 8, Math.PI / 8)
      for (let j = 0; j < 8; j++) {
        if (!next && j === 2) continue
        const a = j * TAU / 8, dx = Math.cos(a), dy = Math.sin(a)
        lathe(x + 1.55 * dx, y + 1.55 * dy, 2.36, [
          [0, .59, dark], [.51, .52, stone], [.68, .44, j % 2 ? edge : gold],
        ], 4, a + Math.PI / 4)
      }
      if (next) {
        const dir = side
        lathe(x - dir * .63, y - .88, 2.38, [[0, .43, dark], [.44, .3, bronze], [.55, .22, gold]], 6)
        pennant(batch, x - dir * .63, y - .88, dir, team)
        brazier(batch, fires, x, y + .28, 3.12)
      } else {
        steeple(batch, x, y - .26, team)
        brazier(batch, fires, x, y + 1.29, 3.13)
      }
    } else if (end) {
      // Lower return pier where the high wall steps down to the perimeter.
      lathe(x, y, 0, [
        [.88, 2.16, dark], [1.51, 1.94, stone], [1.7, 2.09, dark],
        [1.99, 2.14, stone], [2.13, 1.99, edge], [2.13, 1.65, stone],
        [2.08, 1.56, dark], [2.09, 1.13, 0x778379],
      ], 8, Math.PI / 8)
      surface(1)
      lathe(x, y, 2.08, [
        [0, 1.05, dark], [.08, .93, gold], [.08, .75, team.shadow],
        [.14, .4, team.cloth], [.25, 0, team.lit],
      ], 4)
      const adjacent = walls[next ? i + 1 : i - 1]
      const angle = Math.atan2(y - adjacent.y, x - adjacent.x)
      for (let j = -2; j <= 2; j++) {
        const a = angle + j * Math.PI / 4
        lathe(x + 1.59 * Math.cos(a), y + 1.59 * Math.sin(a), 2.07, [
          [0, .56, dark], [.27, .47, stone], [.39, .4, j % 2 ? edge : 0x91a375],
        ], 4, a + Math.PI / 4)
      }
    } else {
      // An octagonal buttress closes the outside of every bend.
      const w = r * .74
      lathe(x, y, level, [
        [.98, w, dark], [1.38, w - .17, stone], [1.5, w - .16, edge],
        [1.57, w - .23, dark], [1.75, w - .03, stone], [1.87, w, edge],
        [1.95, w - .12, 0x93a07f],
      ], 8, Math.PI / 8)
    }
    surface(0)
  }
}

// A common edge-local frame keeps masonry aligned around both corners.
// d is the distance along a rampart from its base corner. v points inwards.
export function pavilions(map, batch, { fires, lights }, shadows, rand) {
  const { at, face, surface } = batch
  const size = map.size
  for (let side = 0; side < 4; side++) {
    function point(d, v, z, color, k = 1) {
      switch (side) {
        case 0: return [size - d, v, z, color, k]
        case 1: return [size - v, d, z, color, k]
        case 2: return [d, size - v, z, color, k]
        case 3: return [v, size - d, z, color, k]
      }
    }
    const allied = (side < 2) === (map.spawns[0].x > map.spawns[0].y)
    const team = teams[allied ? 0 : 1]
    const brightness = [.75, .96, .93, .69][side]
    const lamps = [7.5, 11.5, 18.5, 52, 86, 129]
    function lit(d, v, z, color) {
      let nearest = 4
      for (const lamp of lamps) nearest = Math.min(nearest, Math.abs(lamp - d))
      const glow = Math.max(0, 1 - (nearest * nearest + (v - 1.13) ** 2) / 5.4) ** 2
      return point(d, v, z, (Math.min(255, (color >> 16) + 92 * glow) << 16) +
        (Math.min(255, (color >> 8 & 255) + 36 * glow) << 8) + (color & 255))
    }
    function block(d, z, w, length, height, tint, center = 1) {
      const top = z + height
      const bevel = Math.min(.11 + rand() * .07, height * .4)
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
      const cap = corners.map(([a, b]) => lit(d + a * (length - bevel), center + b * (w - bevel), top, tint))
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        const key = [1.7 - brightness, .75, brightness, .97][i]
        const p = (k, z, color) => point(d + corners[k][0] * length, center + corners[k][1] * w, z, color, key)
        const a = p(i, top - bevel, stone), b = p(j, top - bevel, stone)
        face(p(i, z, dark), p(j, z, dark), b, a)
        face(a, b, [...cap[j].slice(0, 3), edge, key], [...cap[i].slice(0, 3), edge, key])
      }
      face(...cap)
    }

    function ivy(d, v, h, count) {
      surface(2)
      for (let i = 0; i < count; i++) {
        const side = i % 2 ? 1 : -1
        const x = d + .09 * Math.sin(i * 1.1), z = h - .108 * i
        const y = v + Math.min(.27, .106 * i)
        const l = (.22 + rand() * .23) * (1 - .5 * i / count)
        const color = rand() < .4 ? 0x99aa55 : 0x63945b
        face(point(x, y, z - .14, 0x183d35), point(x + side * l * .29, y + .08, z + .09, 0x568444),
          point(x + side * l, y + .12, z, color), point(x + side * l * .61, y + .08, z - .19, 0x39664a))
      }
    }

    // A short stepped sill runs underneath the intact arcade.
    function sill(d) {
      const [x, y] = point(d, .91)
      at(x, y)
      surface(1)
      block(d, .64, .64, .86, .55, 0x7f8e8c, .02)
      block(d, .83, .73, .72, .59, 0x8f9d85)
      block(d, 1.37, .76, .8, .24, edge)
      batch.lathe(x, y, 1.6, [
        [0, .69, dark], [.09, .61, gold], [.1, .49, team.shadow],
        [.16, .31, team.cloth], [.26, 0, team.lit],
      ], 4)
      for (const k of [-1, 1]) {
        ivy(d + .45 * k, 1.58, 1.65, 11)
        ivy(d + .33 * k, 1.54, 1.56, 7)
      }
      shadows.push([x + .71, y + .59, 1.65, .53])
      surface(0)
    }

    for (let i = 0; i < size; i += 2) {
      const d = i + 1, [x, y] = point(d, 1)
      at(x, y)
      const home = d < 24
      const h = home ? .83 + rand() * .08 : .37 + rand() * .42
      const moss = rand() < (home ? .2 : .55)
      if (home) {
        surface(6)
        block(d, -3, 1.7, .995, 3.33 + .11 * rand(), 0x556454, -1.33)
        block(d, -2.8, .62, .989, 3.48 + .15 * rand(), 0x71816c, -2.68)
      }
      surface(moss ? 6 : 1)
      block(d, -.33, .83, .992, h + .33, moss ? 0x71885d : 0x88918f)
      const merlon = (i / 2) % 2 && Math.abs(d - 15) > 2.5 && (home || rand() < .51)
      if (merlon) {
        const width = home ? .64 + rand() * .19 : .51 + rand() * .31
        const rise = home ? .24 + rand() * .42 : .43
        block(d, h - .03, .65, width, rise, moss ? 0x758962 : stone)
        block(d, h + rise - .07, .72, width + .05, .22, moss ? 0x718553 : 0xa4a696)
        if (moss || home) {
          for (const offset of [-.32, .07, .39]) {
            ivy(d + offset, 1.59, h + rise + .15, 5 + Math.floor(rand() * 9))
          }
        }
      } else if (moss) {
        for (const offset of [-.32, .07, .39]) ivy(d + offset, 1.59, h + .06, 6)
      }
      shadows.push([x + .61, y + .48, 1.89, .58])
      surface(0)
    }
    sill(21.5)
    const [sx, sy] = point(15, .2)
    plinth(batch, sx, sy, team)
    shadows.push([sx + 1.7, sy + 1.59, 3.32, 1])
    arcade(batch, point, rand, team, side < 2 ? 1 : -1, side % 2 === 0)
    if (side % 2 === 0) {
      const [x, y] = point(.25, .25)
      shop(batch, x, y, side === 2 ? 1 : -1, team, lights)
    }
    for (const d of [2.45, 14.3, 20.45]) {
      const [x, y] = point(d, -1.74)
      at(x, y)
      for (const k of [-1, 1]) ivy(d + .41, -1.74 + .55 * k, d < 3 ? 2.73 : 2.98, 11)
    }
    for (const d of lamps) {
      const [x, y] = point(d, side === 2 && d > 20 ? .7 : 1.13)
      brazier(batch, fires, x, y, d < 20 ? 2.08 : 1.59)
      shadows.push([x + 1, y + .84, 1.54, .79])
    }
  }
  teams.forEach((team, i) => ramparts(map, batch, fires, shadows, team, i))
}

