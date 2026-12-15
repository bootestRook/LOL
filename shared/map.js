// World units are metres on the ground plane. All lane paths run from blue to red.
const size = 150
const margin = 2
const point = ([x, y]) => ({ x, y })
const disc = ([x, y, r]) => ({ x, y, r })
const opposite = (p) => ({ ...p, x: size - p.x, y: size - p.y })
const paired = (items) => [...items, ...items.map(opposite)]
const cores = paired([{ x: 18.5, y: size - 18.5 }])
const baseTowers = cores.flatMap(({ x, y }, team) => {
  const d = team ? -1 : 1
  return [
    { team, x: x + 2 * d, y: y - 9.25 * d },
    { team, x: x + 9.25 * d, y: y - 2 * d },
  ]
})

// Roads and buildings share the gate axes. Troops make a separate detour
// around the two structures in each gate without bending the paving.
const transpose = ({ x, y }) => ({ x: y, y: x })
const west = [
  cores[0],
  ...[
    [15, 127.7], [13.25, 123.5], [12.5, 114],
    [12.5, 105.75], [12.375, 97.5], [12.813, 81.25], [12.5, 70], [12.375, 57.5],
    [12.813, 46.25], [12.875, 36.25], [13.375, 27.5], [14.75, 21.875],
  ].map(point),
]
const mid = x => ({ x, y: size - x })
const centre = [51.8, 62, 75, 88, 98.2].map(mid)
const gate = [mid(36), mid(41.5)]
function routes(edge, middleGate) {
  const top = [...edge, point([17.5, 17.5]), ...edge.map(transpose).reverse()]
  const diagonal = [cores[0], ...middleGate, ...centre, ...middleGate.map(opposite).reverse(), cores[1]]
  return [top, diagonal, top.map(opposite).reverse()]
}
const lanes = routes(west, gate)
const wavePaths = routes(
  west.map(p => p === west[3] || p === west[4] ? { x: p.x + 2.5, y: p.y } : p),
  gate.map(p => ({ x: p.x + 1.8, y: p.y + 1.8 })),
)
const sideTowers = [...[west[9], west[6]].map(({ x, y }) => ({ x: x - 2.35, y })), west[4]]
const midTowers = [...[centre[1], centre[0]].map(({ x, y }) => ({ x: x - 1.65, y: y - 1.65 })), gate[1]]
const blueTowers = [sideTowers, midTowers, sideTowers.map(transpose).map(opposite)]
const inhibitors = [west[3], gate[0], opposite(transpose(west[3]))].flatMap(
  (p, lane) => [{ team: 0, lane, ...p }, { team: 1, lane: 2 - lane, ...opposite(p) }],
)
const towers = blueTowers.flatMap((row, lane) =>
  row.flatMap((p, i) => [
    { team: 0, lane, tier: i + 1, ...p },
    { team: 1, lane, tier: i + 1, ...opposite(blueTowers[2 - lane][i]) },
  ]),
)

const northRiver = [
  [21.25, 21.25], [24.375, 25.625], [28.75, 30], [33.5, 36.875], [36.75, 45.625],
  [40, 50], [47, 58], [51.25, 60.875], [59.375, 62], [63.75, 63.75], [68.75, 68.75],
].map(point)
const river = [...northRiver, { x: size / 2, y: size / 2 }, ...northRiver.map(opposite).reverse()]
const camps = [
  ...paired([
    { kind: 'blue', x: 38.75, y: 75 },
    { kind: 'red', x: 73.75, y: 38.75 },
    { kind: 'small', x: 88.75, y: 41.75 },
    { kind: 'small', x: 59.375, y: 24.375 },
    { kind: 'small', x: 27.5, y: 101.25 },
    { kind: 'small', x: 23.75, y: 56.875 },
  ]),
  { kind: 'titan', x: 47, y: 41 },
  { kind: 'dragon', x: 103, y: 109 },
]

// Overlapping discs describe both the cliff silhouette and its collision surface.
const walls = paired([
  // Ramparts form three straight exits and two smaller gates to the jungle.
  [22.5, 110.75, 2.5], [30.25, 110.25, 2.4], [32.5, 107.25, 2.5], [21.25, 107.5, 2.875],
  [42.75, 117.5, 2.5], [39.75, 119.75, 2.4], [39.25, 127.5, 2.5], [42.5, 129, 2.875],
  [1, 149, 2.6], [1, 135, 1.7], [15, 149, 1.7],
  // North bank. A double switchback links the wolf camp and the red spring.
  [98.438, 25.813, 3.125], [100, 30, 3.5], [97.5, 33.75, 3.375], [93.75, 36.25, 3],
  [86.25, 21.25, 3], [82.5, 22.5, 3.125],
  [67.5, 22.5, 3], [68.75, 26.25, 3.5], [71.25, 28.75, 3.625], [75, 30, 3.25],
  [79.375, 33.125, 3.125], [82.5, 37.5, 3.25], [82.5, 40, 2.625],
  [46.25, 21.25, 3.125], [50, 22.5, 3],
  [32.75, 22, 3.125], [35.5, 25, 3.375], [38.25, 26.25, 3],
  // The river-facing den is open on the southwest, with a trail behind it.
  [39.75, 37.5, 2.35], [42.75, 34, 2.5], [46.5, 32.25, 2.8], [50.5, 32.5, 2.9],
  [54, 35, 3], [56, 38.75, 3], [56.125, 42.5, 3], [54.5, 46.25, 3],
  [51.25, 49.25, 3], [47.75, 50.25, 2.55],
  // A hooked mid-river promontory faces a split ridge on the far bank.
  [88.75, 48.75, 2.75], [85, 50, 3.25], [81.25, 51.25, 3], [78.125, 55.75, 3.313],
  [70, 53.75, 3], [72.5, 57.5, 3.25], [76.25, 60, 3.125],
  [60, 72.5, 3.125], [58.75, 76.25, 3.125], [57.5, 78.75, 2.875],
  [47.5, 78.75, 2.75], [46.25, 82.5, 3.375], [47.5, 86.25, 3.5], [47.5, 90, 2.625],
  // West bank. The western fork skirts the ridge or drops into the blue grove.
  [21.75, 33.75, 3], [22.5, 37.5, 3.25], [23.75, 41.25, 3.375], [26.25, 45.625, 3.25],
  // Taper the ridge by the boar camp, keeping its river edge continuous.
  [29.375, 50.125, 3], [32.125, 54.125, 2.125], [33.125, 57.5, 2.125],
  [22.5, 63.75, 3.125], [26.25, 65, 3.25], [30, 68.75, 3.5],
  [30, 73.75, 3.375], [28.75, 77.5, 3.125], [30, 81.25, 3],
  [41.25, 62.5, 3.125], [43.75, 66.25, 3.375], [47.5, 68.75, 3.125], [51.25, 68.75, 2.625],
  [21.25, 90, 3.125], [21.375, 93.75, 3], [21.25, 96.25, 2.625],
  [38.125, 89.375, 3.125], [38.75, 94.375, 3.375], [36.25, 98.75, 3.5],
  // Outer ridges leave side pockets and a blind bypass around the lane bend.
  [2.5, 2.5, 4.688], [2.5, 8.125, 3.125], [8.125, 2.5, 3.125],
  [9.75, 13.125, 1.938], [11.25, 11.25, 2.313], [13.125, 9.75, 1.938],
  [2.5, 45, 3.125], [2.5, 50, 3.5], [2.5, 55, 3.25],
  [2.5, 71.25, 3.125], [2.5, 77.5, 4], [2.5, 83.75, 4.125], [2.5, 88.75, 3.5],
  [2.5, 103.75, 3.375], [2.5, 108.75, 3.75], [2.5, 113.75, 3.75], [2.5, 118.75, 3.5],
  [40, 2.5, 3], [45, 2.5, 3.5], [50, 2.5, 3.875], [56.25, 2.5, 4],
  [73.75, 2.5, 3.375], [78.75, 2.5, 3.125], [83.75, 2.5, 3.375], [88.75, 2.5, 3.5],
  [105, 2.5, 3.625], [110, 2.5, 3.75], [115, 2.5, 3.75], [120, 2.5, 3.375],
].map(disc))

// Rendering and concealment use the same capsule, from (x − dx, y − dy)
// to (x + dx, y + dy). Each strip has one shared line-of-sight ID.
const brush = paired([
  // Outer lane pockets and the river crossing.
  [65, 5.625, 2.125, 2.938, 0.188],
  [31.5, 5.813, 2.188, 3.875, -0.313],
  [20.938, 7.813, 2.313, -2.063, 1.188],
  [6.938, 25, 2.4, -0.813, 3.875],
  [6, 63.25, 2.25, -0.188, 3.313],
  [25.625, 25.875, 2.225, -1.787, 2.1],
  // Secluded routes through the red grove.
  [74, 20.75, 2.475, 1.063, 2.375],
  [90.5, 28.5, 2.25, -1, 2.75],
  [97.75, 41.25, 2.1, -2.75, 1.375],
  [68.375, 41.25, 2.125, -0.25, 3.125],
  // The den, the mid crossing and the west bank.
  [41.875, 52.625, 1.938, 2, 1.938],
  [61, 57.375, 2.125, 2.313, -1.625],
  [68.75, 67.5, 2.375, -2.938, 2.938],
  [52.125, 74.563, 1.95, 1.313, -0.25],
  [18, 42, 2, 0.688, 3],
  [23.125, 74.5, 2.438, -0.5, 3],
  [37.125, 83.625, 2.138, 2.625, -0.15],
].map(([x, y, r, dx, dy]) => ({ x, y, r, dx, dy })))

// Each painted trail has a walkable centreline, including the two paths
// behind the little rock islands at the outer bends.
const trails = [
  [[12.5, 31.25], [7.25, 21.25], [6.25, 13.75], [7.688, 7.688], [13.75, 6.25], [21.25, 7.25], [31.25, 12.5]],
  [[115, 13.75], [102.5, 16.875], [95, 19.25], [91.25, 26.25], [88.75, 32.5], [88.75, 41.75], [83.75, 45], [78.125, 44.375], [73.75, 38.75]],
  [[91.25, 26.25], [85, 28.375], [76.25, 25.375], [72.5, 17.5], [65, 16.875], [59.375, 24.375], [52.5, 26.563], [45, 28], [37.5, 33.25], [33.75, 37.5]],
  [[73.75, 38.75], [70, 37.5], [66.25, 33.75], [63.125, 30], [59.375, 24.375], [58.75, 13.75]],
  [[103.75, 43.75], [95, 42.5], [88.75, 41.75]],
  [[88.75, 41.75], [93.625, 45], [94.375, 51.25], [90, 56.25], [84.625, 57.5], [81.25, 63.75]],
  [[78.125, 44.375], [70, 46.875], [65, 51.25], [58.75, 58.25], [55, 61.25]],
  [[27.5, 101.25], [31.25, 93.75], [30, 87.5], [33.75, 85], [38, 81.25], [38.75, 75], [37.5, 67.5], [34.5, 62.5], [26.25, 60], [23.75, 56.875], [20, 48.75], [12.5, 47.5]],
  [[33.75, 85.75], [25, 86.25], [18.75, 82.5], [12.5, 80]],
  [[46.25, 57.5], [52.5, 62.5], [57.5, 65], [52.5, 75]],
  [[38.75, 75], [47.5, 73.75], [52.5, 75], [52.5, 82.5], [55, 90], [53.75, 96.25]],
  [[33.75, 85], [41.375, 83.625], [43, 89.75], [44.125, 99.25], [36.75, 105.25], [27.5, 101.25], [21.25, 103.375], [12.5, 102.5]],
].map(line => line.map(point))

export const map = {
  size,
  spawns: paired([{ x: 5.5, y: size - 5.5 }]),
  fountainRadius: 8.5,
  courts: paired([{ x: 20, y: size - 20 }]),
  cores,
  baseTowers,
  inhibitors,
  lanes,
  wavePaths,
  laneWidths: [10.8, 12.4, 10.8],
  trails: [...trails, ...trails.map(line => line.map(opposite))],
  riverWidth: 13.6,
  towers,
  camps,
  walls,
  brush,
  river,
}

const inside = (x, y, r) =>
  x >= margin + r && y >= margin + r && x <= size - margin - r && y <= size - margin - r
// Tangent segments remain walkable after repeated fractional movement steps.
const contactEpsilon = 1e-9

export function brushAt(x, y) {
  for (let i = 0; i < brush.length; i++) {
    const p = brush[i]
    const u = x - p.x, v = y - p.y
    if (Math.abs(u) > p.r + Math.abs(p.dx) || Math.abs(v) > p.r + Math.abs(p.dy)) continue
    const t = Math.max(-1, Math.min(1, (u * p.dx + v * p.dy) / (p.dx ** 2 + p.dy ** 2)))
    if ((u - t * p.dx) ** 2 + (v - t * p.dy) ** 2 <= p.r ** 2) return i
  }
  return -1
}

export function blocked(x, y, r = 0.6) {
  if (!inside(x, y, r)) return true
  for (const wall of walls) {
    if ((x - wall.x) ** 2 + (y - wall.y) ** 2 < (r + wall.r) ** 2 - contactEpsilon) return true
  }
  return false
}

export function clearLine(a, b, r = 0.6) {
  if (!inside(a.x, a.y, r) || !inside(b.x, b.y, r)) return false
  const dx = b.x - a.x,
    dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy || 1
  for (const wall of walls) {
    const x = wall.x - a.x,
      y = wall.y - a.y
    const t = Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSq))
    if ((x - t * dx) ** 2 + (y - t * dy) ** 2 < (wall.r + r) ** 2 - contactEpsilon) return false
  }
  return true
}

// Sweep the entire displacement (including dashes), then slide along the contact.
export function move(pos, dx, dy, r = 0.6) {
  let { x, y } = pos
  const min = margin + r,
    max = size - margin - r
  for (let pass = 0; pass < 3; pass++) {
    dx = Math.min(max - x, Math.max(min - x, dx))
    dy = Math.min(max - y, Math.max(min - y, dy))
    const lengthSq = dx * dx + dy * dy
    if (lengthSq < 1e-12) break
    let time = 1,
      contact = null
    for (const wall of walls) {
      const u = wall.x - x,
        v = wall.y - y
      const dot = dx * u + dy * v
      if (dot <= 0) continue
      const cross = dx * v - dy * u
      const disc = lengthSq * (wall.r + r) ** 2 - cross * cross
      if (disc <= lengthSq * contactEpsilon) continue
      const t = (dot - Math.sqrt(disc)) / lengthSq
      if (t < time) {
        time = Math.max(0, t)
        contact = wall
      }
    }
    if (!contact) return { x: Math.max(min, x + dx), y: Math.max(min, y + dy) }
    time = Math.max(0, time - 1e-6 / Math.sqrt(lengthSq))
    x += dx * time
    y += dy * time
    const nx = x - contact.x,
      ny = y - contact.y
    const normal = (dx * nx + dy * ny) / (nx * nx + ny * ny)
    dx = (dx - normal * nx) * (1 - time)
    dy = (dy - normal * ny) * (1 - time)
  }
  return { x, y }
}

// Navigation is built only when a straight route fails. Static links are reused
// between decisions. Connecting the exact endpoints keeps wall-adjacent units mobile.
const step = 1.5
const stride = size / step + 1
const count = stride * stride
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
// Offline matches share this module. Keep the client's rounded-position
// clearance and the simulation's exact hero radius warm at the same time.
const graphs = new Map()

function buildGraph(r) {
  const nodes = new Array(count)
  for (let i = 0; i < count; i++) {
    const x = (i % stride) * step,
      y = Math.floor(i / stride) * step
    if (blocked(x, y, r)) continue
    const node = (nodes[i] = { x, y, links: [] })
    for (const j of [i - 1, i - stride, i - stride - 1, i - stride + 1]) {
      const other = nodes[j]
      if (!other || !clearLine(node, other, r)) continue
      const cost = distance(node, other)
      node.links.push({ to: j, cost })
      other.links.push({ to: i, cost })
    }
  }
  // Queries run synchronously. Reuse search buffers across bot ticks.
  return {
    nodes,
    cost: new Float64Array(count),
    score: new Float64Array(count),
    previous: new Int16Array(count),
  }
}

function nearest(nodes, p, r, obstructed) {
  const cx = Math.round(Math.max(0, Math.min(size, p.x)) / step)
  const cy = Math.round(Math.max(0, Math.min(size, p.y)) / step)
  let best = -1,
    bestDistance = Infinity
  for (let radius = 1; radius < stride; radius *= 2) {
    for (let y = Math.max(0, cy - radius); y <= Math.min(stride - 1, cy + radius); y++) {
      for (let x = Math.max(0, cx - radius); x <= Math.min(stride - 1, cx + radius); x++) {
        const i = y * stride + x
        const node = nodes[i]
        if (!node) continue
        const d = (node.x - p.x) ** 2 + (node.y - p.y) ** 2
        if (d >= bestDistance || (!obstructed && !clearLine(node, p, r))) continue
        best = i
        bestDistance = d
      }
    }
    if (best !== -1) break
  }
  return best
}

// A* on eight-way links. Return world waypoints, dropping redundant grid turns.
export function pathfind(a, b, r = 0.6) {
  if (clearLine(a, b, r)) return a.x === b.x && a.y === b.y ? [] : [{ x: b.x, y: b.y }]
  if (blocked(a.x, a.y, r)) return []
  if (!graphs.has(r)) graphs.set(r, buildGraph(r))
  const { nodes, cost, score, previous } = graphs.get(r)
  const obstructed = blocked(b.x, b.y, r)
  const start = nearest(nodes, a, r, false),
    end = nearest(nodes, b, r, obstructed)
  if (start < 0 || end < 0) return []
  const goal = nodes[end]
  const open = [start]
  cost.fill(Infinity)
  cost[start] = 0
  previous[start] = -1
  while (open.length) {
    let best = 0
    for (let i = 1; i < open.length; i++) {
      if (score[open[i]] < score[open[best]]) best = i
    }
    const current = open[best]
    open[best] = open[open.length - 1]
    open.pop()
    if (current === end) {
      const route = obstructed ? [] : [b]
      for (let i = end; i !== -1; i = previous[i]) route.push(nodes[i])
      let from = a
      const path = []
      for (let i = route.length - 1; i >= 0; ) {
        while (i > 0 && clearLine(from, route[i - 1], r)) i--
        const { x, y } = route[i--]
        if (x !== from.x || y !== from.y) path.push({ x, y })
        from = { x, y }
      }
      return path
    }
    for (const { to, cost: length } of nodes[current].links) {
      const candidate = cost[current] + length
      if (candidate >= cost[to]) continue
      if (cost[to] === Infinity) open.push(to)
      cost[to] = candidate
      score[to] = candidate + distance(nodes[to], goal)
      previous[to] = current
    }
  }
  return []
}
