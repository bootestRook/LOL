import * as T from 'three'
import { starLimit } from '../shared/data.js'
import { marionetteGeometry } from './models/marionette.js'

const tau = Math.PI * 2
const sides = [-1, 1]
const gold = 0xebae62, salt = 0xffe6ac, bronze = 0x905020, ink = 0x231629
const jade = 0x22ecad, teal = 0x016461, ruby = 0xff2537, wine = 0x880a21
const silver = 0xebf8ff, ice = 0x8edaff, cobalt = 0x3e61cf
const bright = (c, gain = 2) => new T.Color(c).multiplyScalar(gain)

// Bake the reflected sky, horizon and softboxes once. Small gold mouldings
// stay readable from either team's side of the map, even in shadow.
function texture(sample) {
  const n = 128, data = new Uint8ClampedArray(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const x = 2 * (i % n + .5) / n - 1
    const y = 2 * (Math.floor(i / n) + .5) / n - 1
    data.set(sample(x, y, Math.hypot(x, y)).map(v => v * 255), 4 * i)
  }
  const map = new T.DataTexture(new Uint8Array(data.buffer), n, n)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

const gaussian = x => Math.exp(-x * x)
const metal = new T.MeshMatcapMaterial({
  vertexColors: true,
  color: bright(0xffffff, 2.55),
  matcap: texture((x, y, r) => {
    const sky = .184 + .109 * y + .16 * gaussian((y + .57) * 5) - .097 * gaussian((y + .25 + x * .081) * 15)
    const glint = gaussian((x + .34) * 6) * gaussian((y - .43) * 7)
    const rim = .6 * gaussian((r - .93) * 19)
    const band = .51 * gaussian((x + y * .36 - .59) * 17) + .25 * gaussian((x - y * .4 + .6) * 26)
    const fill = .22 * gaussian((y - .423 - x * .13) * 5) + .29 * gaussian((y + .61 + .1 * x) * 25)
    const v = sky + glint + rim + band + fill
    return [v, v + rim * .11, v + rim * .53 + band * .29, 1]
  }),
})
const flare = texture((x, y, r) => {
  const star = gaussian(x * 40) + gaussian(y * 40)
  const a = .7 * gaussian(r * 3.5) + star * gaussian(r * 2.8) + .16 * gaussian(r * 1.8)
  return [1, 1, 1, a]
})

// Ornament drawings use XY for the silhouette and Z for the relief.
// Merge each rigid part as we draw it so every filigree shares one call.
function sculpture() {
  const positions = [], colours = [], indices = []
  const colour = new T.Color()
  function point(x, y, z, hue) {
    positions.push(x, y, z)
    colour.set(hue)
    colours.push(colour.r, colour.g, colour.b)
    return positions.length / 3 - 1
  }

  // Sweep a tapered elliptical section along a curve. Each control point
  // specifies x, y, half-width, optional colour, z and half-depth.
  function sweep(hue, path, z = 0, depth = 1, count = 8, steps = 1, yaw = 0) {
    const start = positions.length
    const points = path.map(([x, y, , , h = z]) => new T.Vector3(x, y, h))
    const rings = steps === 1 ? points : new T.CatmullRomCurve3(points).getPoints(steps * (path.length - 1))
    let prev = -1, prevTip = false
    for (let i = 0; i < rings.length; i++) {
      const [,, r, tint = hue,, d = r * depth] = path[Math.floor(i / steps)]
      const [,, r1, tint1 = hue,, d1 = r1 * depth] = path[Math.ceil(i / steps)]
      const f = (i % steps) / steps
      const width = T.MathUtils.lerp(r, r1, f), deep = T.MathUtils.lerp(d, d1, f)
      const paint = new T.Color(tint).lerp(new T.Color(tint1), f)
      const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)]
      const n = new T.Vector3(b.y - a.y, a.x - b.x, 0).normalize()
      const t = new T.Vector3().subVectors(b, a).normalize()
      const back = new T.Vector3().crossVectors(t, n)
      const p = rings[i], next = positions.length / 3
      if (width === 0) point(p.x, p.y, p.z, paint)
      for (let j = 0; j < count; j++) {
        if (width) {
          const w = Math.cos(tau * j / count) * width
          const h = Math.sin(tau * j / count) * deep
          point(p.x + n.x * w + back.x * h, p.y + n.y * w + back.y * h, p.z + back.z * h, paint)
        }
        if (i) {
          const k = (j + 1) % count
          if (!prevTip) indices.push(prev + j, prev + k, width ? next + j : next)
          if (width) indices.push(prevTip ? prev : prev + k, next + k, next + j)
        }
      }
      if (width && (!i || i === rings.length - 1)) {
        for (let j = 1; j < count - 1; j++) {
          if (!i) indices.push(next, next + j + 1, next + j)
          else indices.push(next, next + j, next + j + 1)
        }
      }
      prevTip = !width
      prev = next
    }
    if (yaw) {
      const s = Math.sin(yaw), c = Math.cos(yaw)
      for (let i = start; i < positions.length; i += 3) {
        const x = positions[i], z = positions[i + 2]
        positions[i] = x * c + z * s
        positions[i + 2] = z * c - x * s
      }
    }
  }

  function oval(x, y, z, w, h, d, hue, tilt = 0, count = 10) {
    const rings = []
    const steps = Math.max(3, Math.min(10, Math.ceil(count * .48)))
    for (let i = 0; i <= steps; i++) {
      const a = Math.PI * i / steps, l = h * Math.cos(a)
      rings.push([x + l * Math.sin(tilt), y + l * Math.cos(tilt), i === steps ? 0 : w * Math.sin(a)])
    }
    sweep(hue, rings, z, d / w, count)
  }

  // Staggered crystal cuts with a different reflection on each plane.
  function facets(rings, palette) {
    function facet(a, b, c, id) {
      const paint = palette[id % palette.length]
      const start = point(...a, paint)
      point(...b, paint)
      point(...c, palette[(id + 1) % palette.length])
      indices.push(start, start + 1, start + 2)
    }
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1], b = rings[i]
      for (let j = 0; j < b.length; j++) {
        const k = (j + 1) % b.length, id = i * 5 + j * 3
        if (i > 1) facet(a[j], a[k], b[j], id)
        if (i < rings.length - 1) facet(a[k], b[k], b[j], id + 2)
      }
    }
  }

  function jewel(x, y, z, w, h, d, hue, shade, tilt = 0) {
    const rings = []
    for (let i = 0; i < 5; i++) {
      const size = [0, .7, 1, .64, 0][i]
      const ring = []
      for (let j = 0; j < 8; j++) {
        const a = (j + i * .5) * tau / 8
        const u = size * w * Math.cos(a), v = size * h * Math.sin(a)
        ring.push([x + u * Math.cos(tilt) + v * Math.sin(tilt), y + v * Math.cos(tilt) - u * Math.sin(tilt),
          z + d * (i - 2) / 2])
      }
      rings.push(ring)
    }
    facets(rings, [shade, hue, bright(hue, 2.5), silver, hue, shade, hue, bright(hue)])
  }

  // The underside of a fold gets its own normals and darker paper.
  function fold(a, b, c, hue, underside) {
    indices.push(point(...a, hue), point(...b, hue), point(...c, hue),
      point(...a, underside), point(...c, underside), point(...b, underside))
  }

  function finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colours, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    return g
  }
  return { sweep, oval, facets, jewel, fold, finish }
}

function wrappedGrip({ sweep }, hue) {
  sweep(hue, [[0, -.22, .04], [0, 0, .037, ink], [0, .22, .04]], 0, 1, 12)
  for (const s of sides) {
    const braid = []
    for (let i = 0; i <= 32; i++) {
      const a = i * tau / 10
      braid.push([s * .039 * Math.cos(a), .011 * i - .176, .005, i % 2 ? gold : bronze, .039 * Math.sin(a)])
    }
    sweep(gold, braid, 0, 1, 5)
  }
}

function sword() {
  const body = sculpture(), { sweep, oval, jewel } = body
  wrappedGrip(body, teal)
  sweep(silver, [[0, .19, .056, 0x2d5271], [0, .35, .092, 0xbbd1da], [0, .84, .08],
    [0, 1.21, .064, 0xabe7e8], [0, 1.34, .047, silver], [0, 1.46, 0, bright(silver)]], 0, .34, 8)
  for (const s of sides) {
    sweep(silver, [[s * .04, .22, 0], [s * .081, .35, .013, silver],
      [s * .066, .91, .012, bright(silver)], [s * .05, 1.22, .014, silver],
      [s * .035, 1.34, .012, bright(jade)], [0, 1.46, 0]], 0, .95, 4)
    sweep(gold, [[s * .02, .154, .046, bronze], [s * .09, .185, .045],
      [s * .164, .18, .033, salt], [s * .204, .146, .024], [s * .198, .114, .013, bronze],
      [s * .175, .116, 0, salt]], 0, .96, 8, 3)
    sweep(gold, [[s * .048, .19, .044, bronze], [s * .132, .225, .026, gold],
      [s * .195, .214, .016, salt], [s * .232, .266, 0]], 0, .96, 8, 3)
    sweep(gold, [[0, -.142, .046], [s * .042, -.199, .035, bronze],
      [s * .057, -.257, .026, salt], [0, -.314, .018, gold]], 0, 1.2, 8, 3)
    const face = s * .028
    sweep(0x355064, [[0, .32, .03, teal], [0, .46, .024], [0, .78, .014, 0x83acc6, s * .025],
      [0, 1.32, 0, silver, s * .016]], face, .31, 4)
    sweep(jade, [[0, .37, 0], [0, .47, .011, bright(jade)], [0, .61, .004, teal],
      [0, 1.14, 0, jade, s * .022]], s * .035, .35, 4)
    for (const h of sides) {
      sweep(gold, [[h * .055, .198, 0], [h * .06, .281, .02],
        [h * .023, .338, .015, salt], [h * .038, .397, .009], [0, .486, 0, salt]],
        s * .031, .91, 6, 3)
      sweep(gold, [[h * .104, .256, 0], [h * .08, .31, .012, salt],
        [h * .077, .37, .009], [h * .045, .399, 0]], s * .021, .84, 6, 3)
      sweep(salt, [[h * .031, .127, 0], [h * .096, .167, .011],
        [h * .143, .163, .006], [h * .178, .148, 0]], s * .033, .89, 6, 3)
      sweep(gold, [[h * .042, .184, 0], [h * .103, .207, .012], [h * .129, .166, .009],
        [h * .111, .151, .009, salt], [h * .092, .163, .006], [h * .099, .185, 0]], s * .043, 1, 5, 3)
      sweep(gold, [[h * .027, -.144, 0], [h * .057, -.199, .011], [h * .036, -.269, .009, salt],
        [0, -.309, 0]], s * .042, 1, 6, 2)
      sweep(0x8ebcd6, [[h * .016, .428, 0], [h * .049, .503, .006, silver, s * .018],
        [h * .026, .59, .005, 0x729eb6, s * .027], [h * .039, .701, .005, silver, s * .024],
        [h * .017, .782, .005, 0x729eb6, s * .028], [h * .023, .894, .003, silver, s * .026],
        [0, 1.019, 0]], s * .027, .6, 5, 3)
    }
    oval(0, .213, s * .037, .081, .099, .035, bronze)
    oval(0, .213, s * .058, .071, .088, .024, salt)
    jewel(0, .213, s * .079, .055, .069, .035, jade, teal)
    jewel(0, -.237, s * .034, .039, .055, .038, jade, teal)
  }
  const silk = sculpture()
  silk.sweep(bronze, [[0, 0, .01], [0, -.131, .011, gold]])
  silk.oval(0, -.075, 0, .027, .039, .027, jade)
  silk.oval(0, -.127, 0, .03, .025, .03, gold)
  for (let i = 0; i < 7; i++) {
    const x = .048 * Math.cos(tau * i / 7), z = .048 * Math.sin(tau * i / 7)
    silk.sweep(teal, [[0, -.128, .014], [x * .44, -.19, .02, 0x32d6bd, z * .4],
      [x * .8 + .027, -.273, .023, 0x0ea498, z * .79],
      [x + .056, -.355 - i * .009, 0, teal, z]], 0, .96, 5, 2)
  }
  return [body.finish().rotateX(Math.PI / 2), silk.finish()]
}

const feather = new T.Vector3(-.066, .107, -.18)
const drawSpan = .47
function phoenix() {
  const body = sculpture(), { sweep, oval, jewel } = body
  wrappedGrip(body, wine)
  const string = sculpture(), arrow = sculpture()
  const flame = bright(0xff9729)
  for (const s of sides) {
    // Gilding frames the inset red lacquer. Stagger the two flights of
    // feathers so the wing profile also reads from above the lane.
    const curve = [[0, .125, .034, bronze], [.021, .222, .065, gold], [.049, .356, .078, salt],
      [.021, .51, .053, gold], [-.104, .694, .029, bronze], [-.18, .835, .021, salt],
      [-.154, .949, 0, gold]]
    const wing = curve.map(([x, y, r, c]) => [x, y * s, r, c])
    sweep(gold, wing, 0, .73, 10, 3)
    sweep(bronze, [[-.019, s * .17, .024], [-.073, s * .211, .017, gold],
      [-.103, s * .308, 0, salt]], 0, 1, 6, 3)
    for (const f of sides) {
      sweep(wine, wing.map(([x, y, r], i) => [x, y, r * .74, i % 2 ? wine : ruby, f * .58 * r]),
        0, .48, 8, 3)
      sweep(gold, [[-.044, s * .218, 0], [.036, s * .357, .016, salt],
        [.036, s * .466, .014, gold], [-.036, s * .584, .009, salt], [-.122, s * .736, 0]],
        f * .056, .94, 6, 2)
      oval(.022, s * .263, f * .066, .053, .101, .024, gold, .45 * s)
      jewel(.022, s * .263, f * .084, .04, .075, .023, ruby, wine, .45 * s)
      sweep(salt, [[.018, s * .212, 0], [.065, s * .262, .009],
        [.105, s * .28, .011, gold], [.126, s * .314, 0]], f * .078, 1, 6, 2)
      sweep(gold, [[-.022, s * .179, 0], [.026, s * .224, .01, salt],
        [.068, s * .25, .009], [.076, s * .323, .01, salt], [.036, s * .382, 0]], f * .089, 1, 5, 3)
      sweep(gold, [[.092, s * .35, 0], [.146, s * .417, .011, salt], [.116, s * .469, .009],
        [.079, s * .448, .007], [.096, s * .417, 0, salt]], f * .059, 1, 5, 3)
    }
    for (let i = 0; i < 6; i++) {
      const x = .084 - i * .029, y = .309 + i * .044
      const z = (i % 2 ? -.03 : .03)
      const plume = [[x + .004, y * s, 0, wine, 0], [x + .028, (y + .094) * s, .049, bronze, z],
        [x + .054, (y + .215) * s, .038, gold, z], [x + .02, (y + .337) * s, .021, salt, z * 1.33],
        [x + .028, (.765 + i * .026) * s, 0, flame, z * 1.5]]
      sweep(gold, plume, z, .6, 6, 2)
      sweep(salt, plume.map(([x, y, r, , h]) => [x, y, r * .24, salt, h * 1.6]), z, 1, 5, 2)
    }
    sweep(wine, [[.037, s * .238, .024, bronze], [.135, s * .347, .043, ruby],
      [.185, s * .481, .033], [.239, s * .571, 0, ruby]], 0, 1, 8, 3)
    sweep(gold, [[.052, s * .213, .017], [.174, s * .352, .019, salt],
      [.211, s * .466, .012, gold], [.248, s * .572, 0, salt]], 0, 1.2, 6, 3)
    string.sweep(salt, [[feather.z, s * .838, .007], [feather.z, feather.y, .009, flame, -feather.x]], 0, 1, 5)
    arrow.sweep(flame, [[.759, 0, .022], [.854, s * .033, .026, salt],
      [.948, s * .031, .016, flame], [1.04, 0, 0, salt]], 0, .76, 5, 2)
    arrow.sweep(ruby, [[-.058, s * .037, 0], [.076, s * .021, .018], [.204, 0, 0, flame]], 0, .95, 5)
  }
  arrow.sweep(bright(salt), [[0, 0, .017, bright(ruby)], [.84, 0, .014], [1.04, 0, 0]], 0, 1, 6)
  const pull = string.finish().rotateY(-Math.PI / 2)
  const drawn = pull.getAttribute('position').clone()
  for (let i = 0; i < drawn.count; i++) {
    if (Math.abs(drawn.getY(i) - feather.y) < .02) drawn.setZ(i, drawn.getZ(i) - drawSpan)
  }
  pull.morphAttributes.position = [drawn]
  return [body.finish().rotateY(-Math.PI / 2), pull, arrow.finish().rotateY(-Math.PI / 2)]
}

function moon() {
  const body = sculpture(), orbit = sculpture()
  const stars = [cobalt, 0xc8bcff, bright(ice), silver, 0x779bff, bright(silver), ice]
  const rings = []
  for (let i = 0; i <= 20; i++) {
    const angle = (i - 10) * .237
    const r = .089 * Math.sin(Math.PI * i / 20), ring = []
    for (let j = 0; j < 9; j++) {
      const b = (j + i * .5) * tau / 9
      const w = r * Math.cos(b)
      ring.push([-.026 - (.256 + w) * Math.cos(angle), (.302 + w) * Math.sin(angle), r * Math.sin(b) * .84])
    }
    rings.push(ring)
  }
  body.facets(rings, stars)
  for (const s of sides) {
    const ring = []
    for (let j = 0; j <= 48; j++) {
      const a = (j + 2 * s) * tau / 48
      const x = Math.cos(a) * .401, z = Math.sin(a) * .289
      const y = x * s * .35 + Math.sin(a) * .116
      ring.push([x, y, .0025 + .0021 * Math.sin(j * Math.PI / 48), stars[j % 5], z])
      if (j === 10 || j === 30) {
        orbit.jewel(x, y, z, .034, .077, .027, ice, cobalt, s * .45)
      } else if (j % 4 === 2) {
        const r = j % 3 ? .008 : .015
        orbit.oval(x, y, z, r, r, r, bright(silver), 0, 5)
      }
    }
    orbit.sweep(ice, ring, 0, 1, 4)
    body.jewel(.207, s * .189, 0, .02, .041, .021, silver, cobalt, s * .78)
  }
  // Mottled luminous sphere inside the cut glass.
  const globe = new T.SphereGeometry(.106, 24, 18)
  const points = globe.getAttribute('position'), colours = []
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i)
    const phase = Math.cos(194 * x + 36 * z) * .11 + Math.sin(62 * y + 22 * x) * .29
    const t = .53 + phase + Math.cos(102 * z - 56 * x) * .24
    const colour = new T.Color(0x818aff).lerp(new T.Color(0xe9fbff), t)
    colours.push(colour.r, colour.g, colour.b)
  }
  globe.setAttribute('color', new T.Float32BufferAttribute(colours, 3))
  return [body.finish(), orbit.finish(), globe]
}

function guardian() {
  const body = sculpture(), { sweep, oval, jewel } = body
  const brass = 0xbe732e, umber = 0x653314, coal = 0x35232a, ember = bright(0xff7804, 3)
  sweep(umber, [[0, -.149, .04], [0, .149, .04]])
  for (const s of sides) oval(0, s * .145, .055, .06, .052, .087, bronze)
  // A dark, stepped bronze medallion under the lion's head.
  oval(0, 0, .138, .358, .44, .053, brass, 0, 24)
  oval(0, 0, .148, .341, .414, .074, coal, 0, 24)
  for (let j = 0; j < 12; j++) {
    const a = j * tau / 12, x = Math.cos(a), y = Math.sin(a)
    sweep(bronze, [[.123 * x, .139 * y, 0, brass, .076],
      [.202 * x, .241 * y, .023, bronze, .092], [.279 * x, .339 * y, .012, brass, .112],
      [.329 * x, .395 * y, 0, salt, .124]], 0, .75, 6)
    oval(.296 * x, .358 * y, .112, .014, .014, .014, gold, 0, 6)
  }
  oval(0, .069, .211, .198, .221, .095, brass, 0, 16)
  oval(0, -.103, .235, .158, .119, .071, ink)
  sweep(bronze, [[0, -.182, .111], [0, -.262, .157, brass], [0, -.409, .118, umber],
    [0, -.489, .072, gold], [0, -.593, 0, salt]], .195, .35, 8, 2)
  jewel(0, -.344, .259, .069, .106, .043, ember, wine)
  for (const s of sides) {
    // S-shaped locks of the mane run up the shield rim. Tapered gold ribs
    // are raised independently so light rolls over each edge.
    for (let j = 0; j < 6; j++) {
      const y = .165 - j * .1, x = .174 + .092 * Math.sin(j * .64)
      const lock = [[x * .52, y, .012, umber], [x, y + .037, .064, brass],
        [x + .054, y + .048, .076, gold], [x + .123, y + .102, .039, bronze],
        [x + .112 + .018 * (j % 2), y + .269 - j * .022, 0, salt]]
      sweep(brass, lock.map(([x, y, r, c]) => [s * x, y, r, c]), .191, .8, 8, 3)
      sweep(gold, lock.map(([x, y, r]) => [s * x, y, r * .15, gold, .19 + r * .8]), 0, 1, 5, 3)
    }
    sweep(gold, [[s * .06, .146, .052, umber], [s * .092, .275, .074, brass],
      [s * .183, .364, .046, gold], [s * .199, .48, 0, salt]], .208, 1, 8, 3)
    sweep(gold, [[s * .046, -.063, .024, bronze], [s * .17, -.089, .046, brass],
      [s * .24, -.023, .037], [s * .219, .038, .019, salt], [s * .186, .015, 0]], .276, .94, 7, 3)
    sweep(gold, [[s * .068, -.203, .014], [s * .198, -.177, .057, bronze], [s * .252, -.127, .033],
      [s * .3, -.145, 0, salt]], .25, .84, 8, 3)
    oval(s * .105, .073, .279, .087, .058, .039, umber, s * -.34)
    oval(s * .097, .07, .307, .065, .036, .023, ink, s * -.34)
    oval(s * .097, .07, .325, .048, .018, .009, ember, s * -.34)
    oval(s * .089, .07, .332, .012, .015, .006, bright(salt))
    sweep(gold, [[0, .082, .032, bronze], [.056 * s, .099, .034, gold],
      [.129 * s, .143, .047, brass], [.206 * s, .155, .022, salt],
      [.247 * s, .2, 0, gold]], .314, .86, 8, 3)
    sweep(gold, [[s * .013, .061, 0], [s * .066, .185, .034, brass],
      [s * .108, .232, .028], [s * .128, .312, 0]], .285, .95, 6, 3)
    sweep(brass, [[s * .119, .155, 0], [s * .214, .16, .023, salt],
      [s * .263, .114, .034, gold], [s * .245, .057, .025], [s * .192, .073, .019],
      [s * .215, .109, 0, salt]], .277, 1, 6, 3)
    sweep(gold, [[s * .105, -.182, 0], [s * .174, -.23, .039, brass],
      [s * .145, -.297, .032, gold], [s * .097, -.39, .019, bronze],
      [s * .151, -.479, 0, salt]], .237, 1, 6, 3)
    sweep(salt, [[s * .037, -.202, 0], [s * .04, -.252, .013, gold],
      [s * .084, -.336, .011, salt], [0, -.503, 0, gold]], .255, 1, 5, 3)
    oval(s * .061, -.033, .317, .08, .056, .052, gold)
    sweep(gold, [[s * .026, -.037, .024, brass], [s * .109, -.017, .031, gold],
      [s * .171, -.038, .022], [s * .164, -.094, 0, salt]], .334, .89, 8, 3)
    sweep(salt, [[s * .084, -.057, .022, gold], [s * .089, -.109, .016],
      [s * .075, -.158, 0, silver]], .326, 1, 7)
    sweep(gold, [[s * .116, -.101, 0], [s * .085, -.174, .026],
      [0, -.202, .04, brass]], .279, 1.2, 7, 3)
    oval(s * .027, .003, .363, .023, .014, .011, coal, s * -.38)
  }
  sweep(brass, [[0, .108, .034], [0, .241, .079, gold], [0, .362, .1, bronze],
    [0, .446, .073, gold], [0, .57, 0, salt]], .232, .75, 8)
  jewel(0, .322, .287, .054, .104, .039, ember, wine)
  oval(0, .012, .345, .067, .036, .031, bronze)
  oval(0, -.184, .314, .081, .041, .036, gold)
  return [body.finish()]
}

function lotus() {
  const body = sculpture(), { sweep, oval, jewel } = body
  const mint = 0x8fd997, laurel = 0x3a8a60, rose = 0xff7293, pearl = 0xfff4df
  sweep(laurel, [[0, -.785, 0, salt], [0, -.644, .045, gold],
    [0, -.527, .031, bronze], [0, .326, .032], [0, .513, .045, gold],
    [-.038, .665, .038], [0, .824, .025, gold]], 0, 1, 10, 2)
  for (const s of sides) {
    const vine = []
    for (let i = 0; i <= 64; i++) {
      const a = i * tau / 23, y = i * .018 - .641
      vine.push([s * .032 * Math.cos(a), y, .011, i % 3 ? gold : salt, s * .032 * Math.sin(a)])
    }
    sweep(gold, vine, 0, 1, 5)
    sweep(gold, [[0, .449, .024], [s * .064, .535, .021, bronze], [s * .157, .58, .022],
      [s * .199, .681, .014, salt], [s * .155, .703, .011], [s * .137, .672, 0]], 0, 1, 6, 3)
    sweep(laurel, [[-.018, .282, 0], [.037 * s, .398, .047],
      [.112 * s, .47, .043, mint], [.147 * s, .554, 0, salt]], .027, .46, 8, 3)
    sweep(gold, [[0, .327, .007], [.034 * s, .398, .009, salt],
      [.112 * s, .47, .006], [.147 * s, .554, 0, salt]], .046, 1, 5, 2)
    sweep(gold, [[0, .765, .03], [s * .095, .798, .016, salt], [s * .179, .748, .016],
      [s * .263, .824, 0, gold]], -.021, 1, 6, 4)
    sweep(gold, [[s * .027, .726, 0, gold, -.036], [s * .137, .813, .013, gold, -.198],
      [s * .244, .953, .009, salt, -.187], [s * .213, 1.093, .014, gold, -.153],
      [s * .082, 1.18, 0, salt, -.101]], 0, 1, 6, 5)
    jewel(s * .202, 1.112, -.146, .023, .044, .019, gold, bronze, -s * .64)
  }
  function blossom(x, y, z, r) {
    for (let i = 0; i < 5; i++) {
      const a = tau * i / 5 + .236
      oval(x + Math.sin(a) * r, y + Math.cos(a) * r, z, r * .69, r, r * .46, 0xff9db9, a, 7)
    }
    oval(x, y, z + r * .37, r * .65, r * .65, r * .41, salt)
  }
  blossom(-.082, .648, .04, .041)
  blossom(.047, .382, .053, .028)
  blossom(-.038, -.507, .033, .025)
  oval(0, .78, 0, .084, .064, .084, gold)
  jewel(0, -.58, .02, .042, .084, .041, jade, laurel)

  // A real cup of petals. Give each row a different opening angle so
  // its edge shows both overhead and at eye level in the portrait view.
  for (let row = 0; row < 4; row++) {
    const n = [6, 8, 7, 6][row]
    const c = [gold, rose, 0xff86a0, 0xffb4bd][row]
    const r = [.201, .283, .214, .149][row]
    const h = [.086, .155, .204, .238][row]
    for (let i = 0; i < n; i++) {
      const a = tau * (i + row * .43) / n
      const petal = []
      for (let j = 0; j <= 10; j++) {
        const u = j / 10, v = u ** 1.79
        const w = j === 10 ? 0 : r * .42 * Math.sin(Math.PI * u) ** .64
        const z = r * (.77 * Math.sin(u * 1.41) + .24 * u ** 4)
        const tint = new T.Color(row ? pearl : bronze).lerp(new T.Color(c), v ** .52)
        const height = .805 + v * h * (1 + .1 * Math.sin(a * 3)) + .018 * row
        petal.push([0, height, w, tint, z, w * .178])
      }
      sweep(c, petal, 0, 1, 8, 1, a)
    }
  }
  oval(0, .934, 0, .084, .08, .084, salt)
  for (let i = 0; i < 12; i++) {
    const a = i * tau / 12, h = 1.075 + .034 * Math.sin(a * 5)
    const x = Math.sin(a) * .074, z = Math.cos(a) * .074
    sweep(gold, [[x * .44, .934, .006, gold, z * .44], [x, h, .006, salt, z]], 0, 1, 5)
    oval(x, h, z, .013, .021, .013, gold, 0, 6)
  }
  const pendant = sculpture()
  pendant.oval(0, 0, 0, .084, .085, .084, 0x55ec8d, 0, 16)
  pendant.oval(-.039, .037, .054, .012, .019, .012, silver, .47, 7)
  pendant.oval(0, .099, 0, .024, .02, .024, gold)
  return [body.finish(), pendant.finish()]
}

function sundial() {
  const body = sculpture(), wheel = sculpture(), fire = sculpture()
  const plum = 0x502456, amber = 0xff8925, ember = 0xff4c13
  wrappedGrip(body, plum)
  body.oval(0, -.219, 0, .071, .082, .071, gold)
  body.jewel(0, -.263, 0, .057, .094, .056, amber, wine)

  // Gilded crescent with a dark enamel channel. The inlaid flame lights
  // up on both faces when the next basic attack can apply the burn.
  body.sweep(gold, [[0, .157, .05, bronze], [.064, .529, .103], [.082, .803, .136, salt],
    [.041, 1.045, .122, gold], [-.09, 1.274, .083, amber], [-.31, 1.47, 0, salt]], 0, .38, 8, 4)
  for (const s of sides) {
    body.sweep(plum, [[.005, .29, .047], [.033, .537, .061], [.036, .8, .085, ink, s * .036],
      [0, 1.044, .072, plum, s * .032], [-.128, 1.275, .046, wine, s * .017],
      [-.31, 1.47, 0, amber, 0]], s * .026, .24, 8, 4)
    body.sweep(gold, [[0, .303, 0], [.092, .556, .012, salt], [.119, .813, .015, gold, s * .049],
      [.066, 1.062, .009, salt], [-.133, 1.346, 0, amber, s * .025]], s * .038, .77, 6, 4)
    body.sweep(amber, [[0, .34, 0], [.011, .566, .008, amber, s * .042],
      [.062, .754, .008, gold, s * .056], [.018, .914, .008, salt, s * .057],
      [.028, .985, .006, gold, s * .054], [.049, .938, 0, amber, s * .056]], s * .046, .76, 6, 3)
    body.sweep(bronze, [[0, .149, .038], [s * .101, .205, .033, gold],
      [s * .168, .225, .022, salt], [s * .227, .185, 0, amber]], 0, .96, 8, 3)
    body.oval(0, .323, s * .036, .095, .095, .045, gold, 0, 16)
    body.jewel(0, .323, s * .072, .078, .078, .042, amber, wine)
    fire.jewel(0, .323, s * .092, .053, .053, .032, salt, amber)
    fire.sweep(ember, [[0, .35, 0], [.022, .56, .038], [.012, .766, .026, amber, s * .057],
      [.048, .913, .038, bright(amber), s * .056], [-.015, 1.081, .019, amber],
      [-.155, 1.302, 0, salt, s * .029]], s * .046, .3, 6, 4)
  }
  fire.sweep(amber, [[.13, .405, 0, ember], [.172, .577, .018], [.213, .805, .028, bright(amber)],
    [.147, 1.105, .037, salt], [-.032, 1.341, .025, bright(amber)], [-.31, 1.47, 0, ember]], 0, .88, 8, 4)

  // The solar wheel spins about the gem, independently of the wrist.
  const rim = []
  for (let i = 0; i <= 48; i++) {
    const a = i * tau / 48, x = Math.cos(a), y = Math.sin(a)
    rim.push([.145 * x, .145 * y, .018, i % 6 ? gold : salt])
    if (i < 48 && i % 6 === 0) {
      wheel.sweep(gold, [[.074 * x, .074 * y, .014, bronze], [.141 * x, .141 * y, .03, amber],
        [.188 * x - .012 * y, .188 * y + .012 * x, .017, salt],
        [.213 * x - .048 * y, .213 * y + .048 * x, 0, amber]], 0, .78, 6, 3)
    }
  }
  wheel.sweep(gold, rim, 0, 1.35, 8)
  return [body, wheel, fire].map(part => part.finish().rotateX(Math.PI / 2))
}

function starblade() {
  const body = sculpture(), dial = sculpture(), radiance = sculpture()
  const violet = 0x8345ff, amethyst = 0x4d249f, lilac = 0xe4caff, midnight = 0x291754
  const nova = bright(0xfff4cd)
  wrappedGrip(body, amethyst)

  // Two suspended prisms, with a four-pointed star in the break between them.
  const crystal = (rows) => body.facets(rows.map(([y, w, d]) => [
    [w, y, 0], [.6 * w, y, -.5 * d], [0, y, -d], [-.6 * w, y, -.5 * d],
    [-w, y, 0], [-.6 * w, y, .5 * d], [0, y, d], [.6 * w, y, .5 * d],
  ]), [midnight, amethyst, violet, 0xae8aff, lilac, 0xaa78ff, violet, amethyst])
  crystal([[.24, 0, 0], [.43, .111, .049], [.71, .085, .042], [.82, .076, .034], [.951, 0, 0]])
  crystal([[1.039, 0, 0], [1.174, .068, .032], [1.314, .049, .027], [1.52, 0, 0]])
  body.jewel(0, .995, 0, .033, .081, .03, salt, gold)
  body.jewel(0, .995, 0, .018, .065, .018, nova, gold, Math.PI / 2)
  body.oval(0, -.194, 0, .062, .031, .062, gold)
  body.jewel(0, -.259, 0, .052, .099, .052, violet, midnight)
  for (const s of sides) {
    body.sweep(silver, [[s * .061, .344, 0], [s * .111, .43, .013, lilac],
      [s * .085, .71, .012], [s * .076, .82, .011, lilac], [0, .951, 0, violet]], 0, .81, 5)
    body.sweep(lilac, [[0, 1.039, 0], [s * .068, 1.174, .012, silver],
      [s * .049, 1.314, .01], [0, 1.52, 0, bright(silver)]], 0, .81, 5)
    // Winged gold mounts curl back towards the floating crystal.
    body.sweep(gold, [[s * .013, .17, .04, bronze], [s * .108, .219, .045],
      [s * .203, .23, .031, salt], [s * .287, .351, 0, gold]], 0, .89, 8, 3)
    body.sweep(midnight, [[s * .082, .245, .044], [s * .148, .296, .04, amethyst],
      [s * .159, .431, .028, violet], [s * .116, .565, 0, lilac]], 0, .83, 6, 3)
    body.sweep(gold, [[s * .093, .188, .016, bronze], [s * .19, .275, .026, salt],
      [s * .178, .423, .016], [s * .116, .565, 0, salt]], 0, 1.13, 7, 3)
    body.oval(0, .283, s * .04, .099, .11, .036, bronze)
    body.jewel(0, .283, s * .076, .071, .091, .032, violet, midnight)
    for (const h of sides) {
      body.sweep(gold, [[0, .316, .018, bronze], [h * .078, .418, .013, salt],
        [h * .037, .506, .009, gold], [0, .676, 0, salt]], s * .046, .69, 5, 2)
      body.sweep(salt, [[h * .047, .191, 0], [h * .14, .214, .012, gold],
        [h * .213, .243, .008, salt], [h * .27, .327, 0]], s * .035, .84, 5, 2)
    }
    // 引星 lights both edges, leaving a clear view of the suspended star.
    radiance.sweep(violet, [[s * .157, .395, 0], [s * .141, .584, .022, lilac],
      [s * .113, .856, .016], [s * .085, .995, .021, nova], [s * .112, 1.15, .012, lilac],
      [s * .085, 1.34, .022], [0, 1.52, 0, silver]], 0, .92, 6, 3)
  }
  // The rotating gilded dial stands proud of both faces.
  for (const s of sides) {
    const rim = []
    for (let i = 0; i <= 32; i++) {
      const a = i * tau / 32, x = Math.sin(a), y = Math.cos(a)
      rim.push([x * .085, y * .085, .009, i % 4 ? gold : salt])
      if (i < 32 && i % 8 === 0) {
        dial.sweep(salt, [[x * .043, y * .043, 0], [x * .085, y * .085, .025, gold],
          [x * .15, y * .15, 0, nova]], s * .09, .56, 5)
      }
    }
    dial.sweep(gold, rim, s * .09, 1, 5)
  }
  return [body, dial, radiance].map(part => part.finish().rotateX(Math.PI / 2))
}

// A lacquered kite reel. The spool spins on the handle axle while the
// thread and the folded swallow bank together about the unwinding point.
function kiteReel() {
  const handle = sculpture(), spool = sculpture(), kite = sculpture()
  const lacquer = 0x063e3a, vermilion = 0xeb4e1b, ivory = 0xfff6d9, mint = 0x73ffdd
  handle.sweep(lacquer, [[0, -.22, .032, bronze], [0, -.176, .044, gold],
    [0, -.15, .039], [0, .081, .036], [0, .134, .043, gold], [0, .287, .031, bronze]])
  handle.jewel(0, -.222, 0, .033, .062, .031, vermilion, gold)
  for (const s of sides) {
    handle.sweep(gold, [[s * .025, -.189, .009], [s * .026, -.112, .006, salt],
      [s * .022, .137, .009]], .028, 1, 5)
  }

  function rim(radius, z, width, tint) {
    const ring = []
    for (let j = 0; j <= 28; j++) {
      const a = j * tau / 28
      ring.push([radius * Math.cos(a), radius * Math.sin(a), width])
    }
    spool.sweep(tint, ring, z, 1, 5)
  }
  for (let i = -2; i <= 2; i++) rim(.163, i * .024, .015, i % 2 ? salt : ivory)
  for (const s of sides) {
    spool.oval(0, 0, s * .059, .191, .191, .025, lacquer, 0, 18)
    rim(.188, s * .063, .012, gold)
    rim(.078, s * .087, .011, gold)
    spool.oval(0, 0, s * .085, .052, .052, .029, gold)
    spool.jewel(0, 0, s * .111, .022, .032, .018, mint, teal)
    // Raised cloud scrolls on the two cheeks of the reel.
    const scroll = [[.005, .187, 0], [.112, .126, .013], [.098, .082, .017],
      [.057, .103, .01], [.02, .111, .013], [.018, .142, .011], [.045, .139, 0]]
    for (let i = 0; i < 4; i++) {
      const a = i * tau / 4
      spool.sweep(gold, scroll.map(([x, y, r]) => [x * Math.cos(a) - y * Math.sin(a),
        x * Math.sin(a) + y * Math.cos(a), r]), s * .08, .78, 5, 2)
    }
  }

  kite.sweep(ivory, [[0, 0, .005], [-.082, .157, .004], [-.228, .314, .004, mint, .023],
    [-.39, .442, .005, salt, .08]], 0, 1, 5, 4)
  // Sharp ridgelines along the centre fold and the banked wings.
  const breast = [-.39, .442, .08], back = [-.408, .49, .066], tail = [-.29, .431, .026]
  kite.fold([-.536, .521, .111], breast, back, salt, ivory)
  kite.fold(back, breast, tail, ivory, gold)
  kite.oval(-.465, .485, .098, .007, .007, .012, bronze, 0, 6)
  for (const s of sides) {
    const elbow = [-.373, .483 + s * .119, .081 + s * .099]
    const tip = [-.214, .45 + s * .207, .067 + s * .188]
    const crease = [-.319, .47 + s * .084, .091 + s * .073]
    const joint = s > 0 ? back : breast
    kite.fold(joint, elbow, crease, ivory, salt)
    kite.fold(crease, elbow, tip, 0xffc774, ivory)
    kite.fold(joint, crease, tail, gold, 0xffcd88)
    kite.sweep(gold, [[joint[0], joint[1], .007, salt, joint[2]],
      [elbow[0], elbow[1], .006, ivory, elbow[2]], [tip[0], tip[1], 0, mint, tip[2]]], 0, 1, 4)
    kite.sweep(salt, [[-.348, .46, .026, ivory, .055], [-.254, .423 + s * .029, .018, gold, .019 + s * .025],
      [-.116, .376 + s * .049, 0, ivory, -.04 + s * .051]], 0, .3, 4)
  }
  return [handle.finish(), spool.finish(), kite.finish()]
}

// Hand-held geometry, flare colour and size. 沧律 wears independent cuffs.
const relics = [
  [sword, jade, .3],
  [phoenix, 0xff8541, .37],
  [moon, 0x9faeff, .84],
  [guardian, 0xff9c2b, .46],
  [lotus, 0xff9f41, .66],
  [sundial, 0xff7526, .72],
  null,
  [starblade, 0xe1adff, .39],
  [kiteReel, 0x75ffdf, .33],
]
const cache = []
const luminous = new T.MeshBasicMaterial({ vertexColors: true })
const coveredMetal = Object.assign(metal.clone(), { transparent: true, opacity: .54 })
const coveredGlow = Object.assign(luminous.clone(), { transparent: true, opacity: .54 })

// A pair of currents follows the forearms. Each spent charge puts out
// one current, leaving the physical gold cuffs on the character mesh.
function wristCurrent() {
  const crest = sculpture()
  for (const sign of sides) {
    const path = []
    for (let i = 0; i <= 22; i++) {
      const f = i / 22, angle = f * 2.84
      const r = .129 + .012 * Math.cos(angle * 3.3)
      const x = sign * r * Math.cos(angle), y = sign * r * Math.sin(angle)
      const z = .042 * Math.sin(angle * 2)
      const colour = i > 17 ? 0xffebad : i > 11 ? 0x97fff6 : 0x20c4df
      path.push([x, y, .013 * Math.sin(Math.PI * f * f), colour, z])
      if (i % 6 === 2) crest.oval(x * 1.21, y * 1.21, z, .008, .008, .008, silver, 0, 5)
    }
    crest.sweep(silver, path, 0, .69, 6)
  }
  return crest.finish()
}

function tideCuffs() {
  const root = new T.Group()
  const geometry = cache[6] ??= wristCurrent()
  const cuffs = sides.map(() => new T.Mesh(geometry, luminous))
  const normal = new T.Vector3(0, 0, 1), direction = new T.Vector3()
  root.add(...cuffs)
  function update(t, dt, { unit, inBrush, attack }, limbs) {
    const charges = unit ? unit.flurry : 2
    for (let i = 0; i < 2; i++) {
      const cuff = cuffs[i]
      cuff.visible = charges > i
      if (!cuff.visible) continue
      const { arm, sign } = limbs[i]
      cuff.material = inBrush ? coveredGlow : luminous
      cuff.position.lerpVectors(arm.end.position, arm.lower.position, .33)
      direction.subVectors(arm.end.position, arm.lower.position).normalize()
      cuff.quaternion.setFromUnitVectors(normal, direction)
      cuff.rotateZ(sign * (3.2 * t + attack * tau))
      cuff.scale.setScalar(1 + .24 * Math.sin(Math.PI * attack))
    }
  }
  return { root, update, dispose() { root.clear() } }
}

const miniatureScale = .46, miniatureDrop = 1.245
let stringGeometry

function puppetStrings() {
  // Anchor the five lines to the wooden shoulders, wrists and topknot
  // in the little figure's bind pose.
  const strings = sculpture()
  function tie(x, y, z, finger) {
    strings.sweep(salt, [[finger, 0, .004], [x * miniatureScale, y * miniatureScale - miniatureDrop,
      .004, 0xff9538, z * miniatureScale]], 0, 1, 5)
  }
  for (const s of sides) {
    tie(.27 * s, 1.898, -.04, .017 * s)
    tie(.55 * s, 1.29, .085, .043 * s)
  }
  tie(0, 2.384, -.138, 0)
  return strings.finish()
}

function stringDoll() {
  const root = new T.Group()
  const { geometry } = cache[9] ??= marionetteGeometry(sculpture)
  const figure = new T.Mesh(geometry, metal)
  figure.scale.setScalar(miniatureScale)
  figure.position.y = -miniatureDrop
  const strings = new T.Mesh(stringGeometry ??= puppetStrings(), luminous)
  root.add(figure, strings)
  function update(t, dt, { attack, inBrush, unit, skill, deployed }) {
    root.visible = !deployed && !unit?.backlash
    const cast = skill === 0 ? Math.sin(Math.PI * attack) : 0
    root.rotateZ(.07 * Math.sin(t * 3.4))
    root.rotateX(.051 * Math.sin(t * 3.9))
    root.scale.setScalar(.84 + .21 * cast)
    figure.material = inBrush ? coveredMetal : metal
    strings.material = inBrush ? coveredGlow : luminous
  }
  return { root, update, dispose() { root.clear() } }
}

export function puppetGeometry(skeleton) {
  return (cache[9] ??= marionetteGeometry(sculpture)).bind(skeleton)
}

export function createRelic(type) {
  if (type === 6) return tideCuffs()
  if (type === 9) return stringDoll()
  const root = new T.Group()
  const [build, color, size] = relics[type]
  const geometries = cache[type] ??= build()
  // Part 0 stays in the grip, part 1 can swing, morph or orbit.
  // An optional third mesh is self-lit.
  const parts = geometries.map((g, i) => new T.Mesh(g, i === 2 ? luminous : metal))
  const [body, detail, spark] = parts
  root.add(...parts)
  const light = new T.Sprite(new T.SpriteMaterial({
    map: flare, color,
    transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    opacity: type === 4 ? .62 : 1,
  }))
  root.add(light)
  if (type === 0) {
    detail.position.z = -.312
    light.position.z = 1.084
  } else if (type === 1) {
    light.position.set(0, .263, .022)
    spark.visible = false
  } else if (type === 3) light.position.set(0, .311, .315)
  else if (type === 4) {
    detail.position.set(.186, .512, .057)
    light.position.y = 1.036
  } else if (type === 5) {
    for (const part of parts) part.rotation.set(0, 0, -.47, 'ZXY')
    detail.position.z = .323
    light.position.set(.112, -.057, .89)
  } else if (type === 7) {
    detail.position.z = .283
    light.position.z = .995
  } else if (type === 8) {
    detail.position.set(0, .302, .073)
    spark.position.set(-.16, .333, .073)
    spark.add(light)
    light.position.set(-.39, .445, .083)
  }
  light.scale.setScalar(size)
  let trail = 0, covered = false
  const opacity = light.material.opacity

  function update(t, dt, { attack, moving, draw = 0, inBrush = false, unit, skill }) {
    if (covered !== inBrush) {
      covered = inBrush
      for (const part of parts) {
        if (part === spark) part.material = covered ? coveredGlow : luminous
        else part.material = covered ? coveredMetal : metal
      }
      light.material.opacity = covered ? opacity * .4 : opacity
    }
    const pulse = Math.sin(attack * Math.PI)
    const glow = 1 + .09 * Math.sin(t * 3) + pulse * .95
    light.scale.setScalar(size * glow)
    if (type === 0) {
      // Let the silk fall under the pommel even as the wrist rolls over.
      trail = T.MathUtils.damp(trail, moving ? .72 : 0, 9, dt)
      detail.quaternion.copy(root.quaternion).invert()
      detail.rotateX(trail + .27 + .17 * Math.sin(t * 6) + .41 * pulse)
      detail.rotateZ(.16 * Math.sin(t * 4) - pulse * .76)
      light.position.z = .55 + .61 * (.5 + .5 * Math.cos(t * 3.2)) + pulse * .21
    } else if (type === 1) {
      detail.morphTargetInfluences[0] = draw
      spark.visible = draw > .015
      spark.position.copy(feather)
      spark.position.z -= drawSpan * draw
      if (spark.visible) light.position.set(feather.x, feather.y, spark.position.z + .933)
      else light.position.set(0, .263, .022)
    } else if (type === 2) {
      body.rotation.set(-.28 + .1 * Math.sin(t * 2), .18 * Math.cos(t * 2), .16 * Math.sin(t * 1.7))
      detail.rotation.y = t * 1.5 + pulse * 1.6
      detail.rotation.x = .27 * Math.cos(t * 1.32)
      detail.scale.setScalar(1 + pulse * .23)
      spark.rotation.y = t * .24
      spark.scale.setScalar(1 + .14 * pulse)
    } else if (type === 4) {
      detail.position.y = .521 + .013 * Math.sin(t * 4)
      detail.rotation.y = t * 1.5
    } else if (type === 5) {
      // Carry the last glint to the tip as the hit spends the burn.
      // The enamel itself goes dark on the authoritative contact frame.
      spark.visible = !unit?.burnCd
      trail = spark.visible ? 1 : Math.max(0, trail - 12 * dt)
      const charge = skill === -1 || skill === 2 ? pulse : 0
      light.visible = trail > 0
      light.position.z = .86 + .31 * charge
      light.scale.setScalar(size * (1 + .09 * Math.sin(t * 3) + 1.35 * charge) * trail)
      detail.rotation.y += dt * (spark.visible ? 1.53 + charge * 9 : .29)
    } else if (type === 7) {
      const charge = unit ? unit.stars / starLimit : 1
      detail.rotation.y += dt * (.37 + .76 * charge + 4 * pulse)
      spark.visible = unit ? unit.empower > 0 || unit.stars === starLimit : skill === 1
      light.scale.multiplyScalar(.73 + .68 * charge + (spark.visible ? .62 : 0))
    } else if (type === 8) {
      detail.rotation.z += dt * (.72 + pulse * 9)
      spark.rotation.set(.19 * Math.sin(t * 5) + .21 * pulse, .24 * Math.cos(t * 3),
        .085 * Math.sin(t * 3.5) - .24 * pulse)
    }
  }
  return {
    root, update, nock: type === 1 ? spark.position : null,
    dispose() {
      // Only the per-instance flare material is private to this actor.
      light.material.dispose()
      root.clear()
    },
  }
}
