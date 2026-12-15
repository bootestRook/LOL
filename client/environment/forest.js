import { path } from './gardenPaths.js'
import { valley } from './valley.js'

const TAU = Math.PI * 2
const coolFirs = [
  [0x0d2630, 0x286054, 0x76a665],
  [0x102431, 0x23505a, 0x4d9481],
  [0x102735, 0x1b4d45, 0x57a770],
  [0x152733, 0x31585a, 0x6b999e],
]
const warmFirs = [
  [0x112b2e, 0x245540, 0x74a352],
  [0x142627, 0x385946, 0xa3ad54],
  [0x0e222b, 0x1d4f48, 0x61a16a],
  [0x142b2f, 0x2e5950, 0x7d9341],
]
const stones = [
  [0x1e323c, 0x485455, 0x767c69, 0xabb288],
  [0x192e3a, 0x37474b, 0x556655, 0x87997a],
  [0x20313b, 0x454e56, 0x687171, 0x9caba0],
]
const pitRocks = {
  dragon: [0x211c29, 0x412f34, 0x684b42, 0xb2805a],
  titan: [0x151525, 0x30324e, 0x565878, 0x8f85a4],
}
const gems = {
  dragon: [0x803034, 0xe95b26, 0xffd26f],
  titan: [0x522586, 0x9362ff, 0xefabff],
  blue: [0x155596, 0x32b5e5, 0xfbfff9],
  red: [0x8e2b20, 0xd43d29, 0xffb057],
}

export function forest(map, batch, shadows, rand) {
  const { at, face, lathe, surface } = batch
  const pick = choices => choices[Math.floor(rand() * choices.length)]
  const shade = (x, y, r, a) => shadows.push([x, y, r, a])
  const fires = [], lights = []

  // A spray is made of independent evergreen boughs with lit shoot tips.
  function pine(x, y, z, height, outside = false) {
    const cool = Math.abs(x - map.size / 2) > Math.abs(y - map.size / 2)
    const colors = pick(cool ? coolFirs : warmFirs)
    const radius = height * (.225 + .117 * rand())
    const angle = rand() * TAU
    const tiers = outside ? 4 : 5
    const trunk = height * .049
    const top = z + height
    surface(5)
    lathe(x, y, z, [[-.38, trunk * 2.2, 0x1b2120], [height * .22, trunk, 0x4c4032], [height * .96, trunk * .24, 0x7f6946]], 5)
    surface(2)
    lathe(x, y, z, [
      [height * .24, radius * .3, colors[0]], [height * .38, radius * .67, colors[0]],
      [height * .67, radius * .42, colors[1]], [height * .99, .01, colors[2]],
    ], 6, angle, .31)
    surface(3)
    for (let tier = 0; tier < tiers; tier++) {
      const t = tier / (tiers - 1), branches = tier === tiers - 1 ? 5 : 7
      const base = top - height * (.59 - .606 * t)
      const width = radius * (1.39 - t * 1.092)
      for (let i = 0; i < branches; i++) {
        const a = angle + i * TAU / branches + tier * 2.4 + rand() * .24
        const dx = Math.cos(a), dy = Math.sin(a)
        const length = width * (.86 + rand() * .41)
        const tip = base - height * (.14 + rand() * .104 - t * .071)
        const light = (.82 + t * .37 - .185 * (dx + dy)) * (.9 + rand() * .18)
        const dark = t < .52 ? colors[0] : colors[1]
        const bright = t < .19 ? colors[1] : colors[2]
        const stem = .28 * width, w = length * .73
        face([x - dy * stem, y + dx * stem, base, dark, light, .1, 0, 0],
          [x + dy * stem, y - dx * stem, base, dark, light, .1, 1, 0],
          [x + dx * length + dy * w, y + dy * length - dx * w, tip, bright, light * 1.38, .35, 1, 1],
          [x + dx * length - dy * w, y + dy * length + dx * w, tip, bright, light * 1.38, .35, 0, 1])
      }
    }
    surface(0)
    if (!outside) {
      shadows.push([x + radius * .39, y + radius * .37, radius * 1.63, .9, true])
      shade(x + height * .38, y + height * .36, radius * 1.87, .48)
    }
    if (!outside || x > -5 && y > -5 && x < map.size && y < map.size) {
      shadows.push([x + z * .54, y + z * .49, height, outside ? .57 : .68, false, 'fir'])
    }
  }

  // Chiselled outcrops share the physics discs. The stepped fissures and cap
  // change height from facet to facet, breaking up otherwise continuous ridges.
  function crag(x, y, z, r, h, colors, moss) {
    const sides = r > 1.1 ? 7 : 5
    const start = rand() * TAU
    const shelf = .53 + .15 * Math.sin(.69*x + y * 1.62)
    const ox = (rand() - .5) * r * .45, oy = (rand() - .5) * r * .45
    const rim = []
    const top = moss ? pick([0x456740, 0x668443, 0x516c4b]) : colors[2]
    for (let i = 0; i < sides; i++) {
      const a = start + (i + rand() * .48) * TAU / sides
      const dx = Math.cos(a), dy = Math.sin(a)
      const size = r * (.89 + rand() * .19), fall = h * (.61 + rand() * .56)
      rim.push({ dx, dy, size, fall })
    }
    for (let i = 0; i < sides; i++) {
      const u = rim[i], v = rim[(i + 1) % sides]
      const k = .882 - (u.dx + u.dy) * .19 + rand() * .1
      function point(p, scale, t, c, light = k) {
        return [x + ox * t + p.dx * p.size * scale, y + oy * t + p.dy * p.size * scale, z + p.fall * t, c, light]
      }
      surface(1)
      const a = point(u, 1, -.03, colors[0]), b = point(v, 1, -.03, colors[0])
      const c = point(v, .88, shelf, colors[1]), d = point(u, .88, shelf, colors[1])
      face(a, b, c, d)
      let f = c, g = d
      if (sides > 5) {
        f = point(v, .821, shelf + .085, colors[2])
        g = point(u, .821, shelf + .085, colors[2])
        face(c, d, g, f)
        const seam = i % 3 ? colors[0] : colors[2]
        const crack = point(v, .821, shelf + .085, seam)
        const cleft = point(u, .821, shelf + .085, seam)
        f = point(v, .82, shelf + .19, colors[1])
        g = point(u, .82, shelf + .19, colors[1])
        face(crack, cleft, g, f)
      }
      const lip = i % 3 && k > .9 ? colors[3] : colors[2]
      const tip = point(u, .674, 1, lip), end = point(v, .674, 1, lip)
      face(g, f, end, tip)
      if (moss) surface(6)
      const cap = point(u, .55, 1.08, top, .95), next = point(v, .55, 1.08, top, .95)
      face(tip, end, next, cap)
      face(cap, next, [x + ox, y + oy, z + h, top, 1.08])
    }
    surface(0)
  }

  function leaves(x, y, z, r, tall = false) {
    const blades = tall ? 6 : 5
    const tip = tall ? pick([0xa6c64e, 0xcfce6a, 0x83bb48, 0x79b960]) : pick([0x97b652, 0x8dc16b, 0x6ca268])
    const dark = tall ? 0x1c4935 : 0x213e31
    for (let i = 0; i < blades; i++) {
      const angle = rand() * TAU
      const dx = Math.cos(angle), dy = Math.sin(angle), width = r * (.052 + .096 * rand())
      const h = r * (.44 + rand() * .62)
      const d = r * (.22 + rand() * (tall ? .172 : .77))
      const a = [x - dy * width, y + dx * width, z, dark]
      const b = [x + dy * width, y - dx * width, z, dark]
      const c = [x + dx * d, y + dy * d, z + h, tip, .81 + rand() * .29, tall ? .9 : .36]
      if (tall && i < 3) {
        const side = [x - dy * width + .29 * d * dx, y + dx * width + .29 * d * dy, z + h * .65, 0x539640, 1, .41]
        face(a, b, c, side)
      } else face(a, b, c)
    }
  }
  function bloom(x, y, z, r, tint) {
    for (let i = 0; i < 5; i++) {
      const a = i * TAU / 5
      face([x, y, z, 0xffd276], [x + Math.cos(a) * r, y + Math.sin(a) * r, z + r * .44, tint],
        [x + Math.cos(a + .99) * r, y + Math.sin(a + .99) * r, z + r * .76, tint])
    }
  }
  function bramble(x, y, z, size) {
    const color = pick([0x3c612e, 0x386232, 0x255550])
    surface(2)
    lathe(x, y, z, [[-.81 * size, size * .77, 0x192f31], [.08 * size, size * .83, color], [.27 * size, size * .49, 0x678646]], 6, rand() * TAU, .59)
    surface(0)
    for (let i = 0; i < 5; i++) {
      const a = i * 1.25
      const dx = Math.cos(a), dy = Math.sin(a)
      const d = size * .94, w = size * .67
      const h = z + size * .34
      surface(3)
      face([x - dy*w*.4, y + dx*w*.4,h,color,1,.08,0,0],
        [x + dy*w*.4,y - dx*w*.4,h,color,1,.08,1,0],
        [x + d*dx + dy*w,y + d*dy - dx*w,z + .06,0xa4c85c,1,.27,1,1],
        [x + d*dx - dy*w,y + d*dy + dx*w,z + .06,0xa4c85c,1,.27,0,1])
      surface(0)
      leaves(x + dx * .36 * size, y + dy * .36 * size, z + size * .13, size * .67)
    }
    shadows.push([x + size * .28, y + size * .23, size * 1.73, .85, true])
  }
  function root(x, y, h, r, angle) {
    surface(5)
    const dx = Math.cos(angle), dy = Math.sin(angle)
    const course = [[.08,h+.05], [.54,h*.91], [.73,h*.71], [.92,h*.21], [1.04,.03]]
    const width = .106 + rand() * .125
    let prior
    for (const [d, height] of course) {
      const off = (rand() - .5) * .29, w = width * (1.15 - .74 * d)
      const u = x + dx * r * d + dy * off, v = y + dy * r * d - dx * off
      const cross = [[u - dy * w, v + dx * w, height - .061, 0x221c1d],
        [u, v, height + w, 0x695235], [u + dy * w, v - dx * w, height - .061, 0x301d17]]
      if (prior) {
        face(prior[0], prior[1], cross[1], cross[0])
        face(prior[1], prior[2], cross[2], cross[1])
      }
      prior = cross
    }
    surface(0)
  }
  function shards(x, y, z, type, s) {
    const colors = gems[type]
    for (let i = 0; i < 5; i++) {
      const a = rand() * TAU, d = .31 + rand() * .32
      const dx = Math.cos(a) * d, dy = Math.sin(a) * d
      const height = (i === 0 ? 1.86 : .61 + rand() * .89) * s
      const radius = (.173 + rand() * .24) * s
      lathe(x + dx, y + dy, z, [
        [-.72, radius, colors[0]], [.68 * height, radius * .91, colors[1], dx * .86, dy * .86],
        [height, 0, colors[2], dx * 1.26, dy * 1.26],
      ], 5, a)
    }
    lights.push([x, y, z + .79 * s, colors[1], 2.73 * s])
  }
  // Join the crowns of touching colliders into continuous ridges. The
  // intersection chord bounds the narrowest cross-section at each saddle.
  function saddle(a, b) {
    const distance = Math.hypot(a.x - b.x, a.y - b.y)
    if (distance >= a.r + b.r || distance < Math.max(a.r,b.r) * .89) return
    const crossing = (a.r * a.r - b.r * b.r + distance * distance) / (2 * distance)
    const half = Math.sqrt(Math.max(0, a.r * a.r - crossing * crossing))
    if (half < .17) return
    const nx = (b.x - a.x) / distance, ny = (b.y - a.y) / distance
    const x = a.x + nx * crossing, y = a.y + ny * crossing
    at(x,y)
    const rock = a.rock
    const cap = a.pit ? rock[2] : 0x536d43
    let prior
    for (const d of [0, crossing * .56, crossing, crossing + (distance - crossing) * .58, distance]) {
      const u = a.x + nx*d, v = a.y + ny*d
      const right = distance - d
      const r = Math.sqrt(Math.max(a.r * a.r - d*d,b.r * b.r - right*right))
      const elevation = (a.h + (b.h - a.h) * d / distance) * (.89 + .24 * rand())
      const section = []
      for (const [s,h,c] of [[-.92,-.04,rock[0]], [-.89,.44,rock[1]],[-.82,.84,rock[2]],[-.73,.93,cap],
        [0,1,cap],[.62,.91,cap],[.85,.84,rock[2]],[.91,.49,rock[1]],[.94,-.04,rock[0]]]) {
        const w = r * s * (.91 + rand() * .1)
        section.push([u - ny * w, v + nx * w, elevation * h, c, .89 + rand() * .17])
      }
      if (prior) {
        for (let i = 1; i < section.length; i++) {
          surface(!a.pit && (i === 4 || i === 5) ? 6 : 1)
          face(prior[i-1], prior[i], section[i], section[i-1])
        }
      }
      prior = section
    }
    surface(0)
    if (a.pit) {
      crag(x, y, .19, half * .91, (a.h + b.h) * (.32 + rand() * .33), rock, false)
    } else {
      bramble(x, y, (a.h + b.h) * .48, Math.min(half,1.03))
      if (rand() < .65) pine(x, y, (a.h + b.h) * .39, 1.83 + rand() * 1.76)
    }
  }

  const ridges = []
  const epic = map.camps.filter(c => pitRocks[c.kind])
  const nearPit = (x, y, r) => epic.find(p => Math.hypot(p.x - x, p.y - y) < r)
  for (const { x, y, r } of map.walls) {
    at(x, y)
    const outer = Math.min(x, y, map.size - x, map.size - y) < 8
    const pit = nearPit(x, y, 9.5)
    shade(x, y, r * 1.52, .91)
    shade(x + 1.12, y + .93, r * 1.59, .64)
    if (outer && map.spawns.some(p => Math.hypot(x - p.x, y - p.y) < 12)) {
      const h = .75 + rand() * .21
      crag(x, y, 0, r * .97, h, stones[1], true)
      for (let i = 0; i < 8; i++) {
        const u = x + Math.cos(.79 * i) * r * .69, v = y + Math.sin(.79 * i) * r * .69
        if (i % 2) crag(u, v, 0, r * .29, h * 1.06, stones[2], true)
        else bramble(u, v, h * .71, .64 + rand() * .49)
      }
      if (r > 3.5) pine(x, y, h * .83, 2.81)
      continue
    }
    if (map.spawns.some(p => {
      const sign = p.x < p.y ? 1 : -1
      return Math.hypot(x - p.x - sign * 2.1, y - p.y + sign * 2.1) <= 26
    })) {
      crag(x,y,0,r,.67,stones[2],true)
      bramble(x + .41 * r, y - .22 * r,.27,.8)
      continue
    }
    const h = pit ? 1.71 + rand() * 1.16 : (outer ? 1.42 : 1.03) + rand() * .81
    const rock = pit ? pitRocks[pit.kind] : pick(stones)
    ridges.push({ x, y, r, h, rock, pit })
    const mossy = !pit && rand() < .84
    crag(x, y, 0, r, h, rock, mossy)
    const initialAngle = rand() * TAU
    for (let j = 0; j < 4; j++) {
      const a = initialAngle + j * 1.571 + rand() * .55, dx = Math.cos(a), dy = Math.sin(a)
      const s = r * (.24 + rand() * .23)
      const cx = x + dx * (r - s * .88), cy = y + dy * (r - s * .88)
      crag(cx, cy, -.07, s, h * (.41 + rand() * .63), rock, mossy && j % 3 === 0)
      leaves(cx + dx * s * .97, cy + dy * s * .97, 0, .28 + rand() * .27)
      if (!pit && j % 2 === 0) bramble(x + dx * r * .69, y + dy * r * .69, h * .84, .39 + rand() * .55)
    }
    if (pit) {
      const a = Math.atan2(pit.y - y,pit.x - x)
      const dx = Math.cos(a), dy = Math.sin(a)
      if (rand() < .53) shards(x + dx * .67, y + dy * .67, h * .91, pit.kind, .8 + rand() * .65)
      if (pit.kind === 'dragon') {
        const height = .67 + rand() * .76
        lathe(x + dx * .64, y + dy * .64, h * .73, [[-.79,.75,0x2d2228], [.11,.73,0x6a4940],
          [.89 * height, .42, 0x9a714d, .19 * dx, .19 * dy], [1.4 * height,.22,0xd5b577,.63 * dx,.63 * dy],
          [1.63 * height,0,0xffdd99,1.31*dx,1.31*dy]],6,a)
      } else crag(x - dx * .36, y - dy * .36, h * .51, 1.12, 1.14 + rand() * 1.64, rock, false)
      shade(x + dx * .8, y + dy * .8, r * 1.31, .87)
      continue
    }
    const buff = map.camps.find(p => gems[p.kind] && Math.hypot(p.x - x, p.y - y) < 5.9)
    if (buff && rand() < .64) shards(x, y, h * .88, buff.kind, .81)
    else if (rand() < .85 || outer) {
      const height = y > map.size - 6 ? 3.32 + rand() * 1.14 : outer ? 4.32 + rand() * 2.41 : 3.29 + rand() * 1.72
      pine(x, y, h * .83, height)
      pine(x + r * .43, y - r * .32, h * .73, height * .66)
      if (rand() < .55) pine(x - r * .41, y + r * .12, h * .76, height * .73)
      for (let i = 0; i < 3; i++) root(x, y, h, r, initialAngle + i * 2)
    } else bramble(x, y, h, 1.11)
  }

  for (let i = 1; i < ridges.length; i++) {
    for (let j = 0; j < i; j++) saddle(ridges[i], ridges[j])
  }

  // Distribute individual tufts uniformly across the two rounded ends and
  // intervening strip, keeping the edge aligned to the concealment volume.
  for (const { x, y, r, dx, dy } of map.brush) {
    at(x, y)
    const length = Math.hypot(dx,dy), angle = Math.atan2(dy,dx)
    const nx = Math.cos(angle), ny = Math.sin(angle)
    const sections = Math.max(1,Math.ceil(2 * length / r))
    for (let i = 0; i <= sections; i++) {
      const t = i / sections * 2 - 1
      shade(x + dx*t + .21,y + dy*t + .23, r * 1.54, .83)
    }
    surface(2)
    const outline = []
    for (const side of [-1,1]) {
      for (let j = 0; j <= 9; j++) {
        const a = angle + (side > 0 ? -.5 : .5) * Math.PI + j * Math.PI / 9
        outline.push([x + side*dx + r * Math.cos(a) * .92, y + side*dy + r * Math.sin(a) * .92,.018,0x345536])
      }
    }
    for (let j = 0; j < outline.length; j++) {
      face([x,y,.073,0x254831], outline[j], outline[(j+1)%outline.length])
    }
    surface(0)
    const endArea = Math.PI * r * r
    const area = endArea + 4 * r * length
    for (let i = 0; i < 7 * area; i++) {
      let u, v
      if (rand() * area < endArea) {
        const a = rand() * TAU, d = Math.sqrt(rand()) * (r - .16)
        u = d * Math.cos(a)
        v = d * Math.sin(a)
        u += Math.sign(u) * length
      } else {
        u = (rand() * 2 - 1) * length
        v = (rand() * 2 - 1) * (r - .16)
      }
      const px = x + nx * u - ny * v, py = y + ny * u + nx * v
      const h = 1.44 + rand() * .23 + .116 * Math.sin(u * 1.62 + x) - Math.abs(v) / r * .31
      leaves(px, py, -.03, h, true)
      if (i % 13 === 0) {
        face([px, py, 0, 0x325532], [px + .08, py, 0, 0x697f47], [px, py, h + .09, 0xeab275, 1, .83])
        lathe(px, py, h, [[0, .061, 0xae7134, 0, 0, .76], [.26, .021, 0xffd477, .11, 0, .98]], 3)
      }
    }
  }

  for (const points of map.lanes) {
    const road = path(points)
    for (let d = 19; d < road.length - 19; d += .32) {
      const [x, y] = road.at(d, (rand() < .5 ? -1 : 1) * (3.15 + rand() * 2.09))
      if (Math.abs(x - y) < 10) continue
      at(x, y)
      const height = .21 + rand() * .24
      leaves(x, y, -.02, height)
      if (rand() < .19) {
        const tint = pick([0x94c8ff, 0xc1a3ff, 0xe9db8a, 0xffeee0])
        for (let j = 0; j < 4; j++) bloom(x + rand() * .54, y + rand() * .54, height * .59, .11 + rand() * .068, tint)
      } else if (rand() < .34) {
        const radius = .12 + rand() * .19
        lathe(x, y, 0, [[-.04, radius, 0x28352e], [radius * .57, radius * .74, 0x989d87]], 5, rand(), .45)
      }
    }
  }

  const river = path(map.river)
  for (let d = 2; d < river.length - 2; d += .35) {
    const sign = rand() < .5 ? 1 : -1
    const edge = Math.min(d, river.length - d, Math.abs(d - river.length * .5) - 4.85)
    if (edge < 1.72) continue
    const marsh = Math.max(0, 1 - Math.abs(edge - 2.9) / 8.5)
    const [x, y] = river.at(d, sign * (3.85 + rand() * 1.5 + marsh * 1.47))
    if (nearPit(x, y, 6.3)) continue
    at(x, y)
    leaves(x, y, 0, rand() * .58 + .29)
    if (rand() < .45) {
      for (let i = 0; i < 3; i++) {
        const radius = .089 + rand() * .34
        const u = x + rand() * 1.1, v = y + rand() * 1.1
        lathe(u, v, 0, [[-.06, radius, 0x1b4554], [radius * .34, radius * .67, 0x728d82]], 6, rand() * 4, .38)
        shade(u, v, radius * 1.71, .61)
      }
    }
  }

  valley(map, batch, rand, pine, crag, bramble, stones)
  // Grow small veins of the camp's element into the closest cliff face.
  for (const camp of map.camps) {
    if (camp.kind !== 'blue' && camp.kind !== 'red') continue
    const distance = p => Math.hypot(camp.x - p.x, camp.y - p.y)
    const rock = ridges.reduce((a,b) => distance(a) < distance(b) ? a : b)
    const offset = rock.r * .61 / distance(rock)
    const x = rock.x + (camp.x - rock.x) * offset, y = rock.y + (camp.y - rock.y) * offset
    at(x,y)
    shards(x,y,rock.h * .77,camp.kind,.86)
  }
  return { fires, lights }
}
