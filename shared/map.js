// World units are metres on the ground plane. All lane paths run from blue to red.
const size = 120
const margin = 2
const point = ([x, y]) => ({ x, y })
const disc = ([x, y, r]) => ({ x, y, r })
const opposite = (p) => ({ ...p, x: size - p.x, y: size - p.y })
const paired = (items) => [...items, ...items.map(opposite)]
const cores = paired([{ x: 16, y: 104 }])

// Each side of the river gets its own set of lane bends and jungle approaches.
// Rotating those two distinct banks keeps the routes fair for the other team.
const highRoad = [
  cores[0],
  ...[
    [10.5, 96], [9, 89], [9, 79], [10, 68], [10, 57], [9, 49], [9, 40],
    [10, 32], [9, 24], [10.5, 18], [14, 14], [19, 11], [25, 9.5], [33, 9],
    [41, 10], [50, 10], [61, 8.5], [69, 9], [79, 10], [89, 9], [96, 10.5],
  ].map(point),
  cores[1],
]
const diagonal = [16, 26, 36, 47, 60, 73, 84, 94, 104].map((x) => ({ x, y: size - x }))
const lanes = [highRoad, diagonal, highRoad.map(opposite).reverse()]
const towers = lanes.flatMap((lane, i) => {
  const indices = i === 1 ? [3, 2, 1] : [7, 4, 2]
  return indices.flatMap((index, tier) => [
    { team: 0, lane: i, tier: tier + 1, ...lane[index] },
    { team: 1, lane: i, tier: tier + 1, ...lane[lane.length - 1 - index] },
  ])
})

const northRiver = [
  [17, 17], [19.25, 19.5], [21.5, 24], [24, 31],
  [27.5, 37], [31, 41], [37, 45.5], [44, 48.5], [51, 52], [55, 55],
].map(point)
const river = [...northRiver, { x: 60, y: 60 }, ...northRiver.map(opposite).reverse()]
const camps = [
  ...paired([
    { kind: 'blue', x: 31, y: 60 },
    { kind: 'red', x: 60, y: 31 },
    { kind: 'small', x: 73, y: 21 },
    { kind: 'small', x: 47, y: 19 },
    { kind: 'small', x: 23, y: 75 },
    { kind: 'small', x: 20, y: 44 },
  ]),
  { kind: 'titan', x: 42, y: 34 },
  { kind: 'dragon', x: 78, y: 86 },
]

// Overlapping discs describe both the cliff silhouette and its collision surface.
const walls = paired([
  // Ramparts form three straight exits and two smaller gates to the jungle.
  [18, 89, 2.5], [21, 89, 2.5], [23, 88, 2.2], [17, 86.5, 2.3],
  [32, 97, 2.3], [31, 100, 2.6], [32, 103, 2.5], [35, 104, 2.2],
  [2, 116, 5], [2, 110, 3], [5, 118, 4], [10, 118, 3],
  // North bank. A double switchback links the wolf camp and the red spring.
  [78.75, 20.65, 2.5], [80, 24, 2.8], [78, 27, 2.7], [75, 29, 2.4],
  [69, 17, 2.4], [66, 18, 2.5],
  [54, 18, 2.4], [55, 21, 2.8], [57, 23, 2.9], [60, 24, 2.6],
  [63.5, 26.5, 2.5], [66, 30, 2.6], [66, 32, 2.1],
  [37, 17, 2.5], [40, 18, 2.4],
  [25, 17, 2.5], [27, 20, 2.8], [30, 22, 2.6],
  // The river-facing den is open on the southwest, with a trail behind it.
  [34, 34, 2.6], [35, 30, 2.8], [38, 27, 2.7], [42, 26, 2.6],
  [46, 27, 2.7], [49, 30, 2.8], [50, 34, 2.7], [49, 38, 2.6],
  [46, 41, 2.5], [42, 42, 2.7],
  // A hooked mid-river promontory faces a split ridge on the far bank.
  [71, 39, 2.2], [68, 40, 2.6], [65, 41, 2.4], [62.5, 44.6, 2.65],
  [56, 43, 2.4], [58, 46, 2.6], [61, 48, 2.5],
  [48, 58, 2.5], [47, 61, 2.5], [46, 63, 2.3],
  [38, 63, 2.2], [37, 66, 2.7], [38, 69, 2.8], [38, 72, 2.1],
  // West bank. The western fork skirts the ridge or drops into the blue grove.
  [17, 27, 2.4], [18, 30, 2.6], [19, 33, 2.7], [22, 36, 2.6],
  [25, 39, 2.6], [26, 43, 2.6], [26, 46, 2.2],
  [18, 51, 2.5], [21, 52, 2.6], [24, 55, 2.8],
  [24, 59, 2.7], [23, 62, 2.5], [24, 65, 2.4],
  [33, 50, 2.5], [35, 53, 2.7], [38, 55, 2.5], [41, 55, 2.1],
  [17, 72, 2.5], [16, 75, 2.4], [17, 77, 2.1], [20.5, 79.5, 2.3],
  [29, 72, 2.5], [30, 76, 2.7], [28, 79, 2.8], [24.5, 80, 2.4],
  // Outer ridges leave side pockets and a blind bypass around the lane bend.
  [2, 2, 5], [3, 7, 3.5], [7, 3, 3.5],
  [2, 36, 2.5], [2, 40, 2.8], [2, 44, 2.6],
  [2, 57, 2.5], [2, 62, 3.2], [2, 67, 3.3], [2, 71, 2.8],
  [2, 83, 2.7], [2, 87, 3], [2, 91, 3], [2, 95, 2.8],
  [32, 2, 2.4], [36, 2, 2.8], [40, 2, 3.1], [45, 2, 3.2],
  [59, 2, 2.7], [63, 2, 2.5], [67, 2, 2.7], [71, 2, 2.8],
  [84, 2, 2.9], [88, 2, 3], [92, 2, 3], [96, 2, 2.7],
].map(disc))

// Rendering and concealment use the same capsule, from (x − dx, y − dy)
// to (x + dx, y + dy). Each strip has one shared line-of-sight ID.
const brush = paired([
  // Outer lane pockets and the river crossing.
  [52, 4.5, 1.7, 2.35, 0.15],
  [25.2, 4.65, 1.75, 3.1, -0.25],
  [13.8, 7.4, 1.95, -1.45, 1.1],
  [5.3, 21.4, 1.92, -0.65, 3.1],
  [4.8, 50.6, 1.8, -0.15, 2.65],
  [20, 20.3, 1.78, -0.65, 2.25],
  // Secluded routes through the red grove.
  [59.2, 16.6, 1.98, 0.85, 1.9],
  [70.65, 28.5, 1.62, 0.1, 2.2],
  [78.2, 33, 1.68, -2.2, 1.1],
  [54.7, 33, 1.7, -0.2, 2.5],
  // The den, the mid crossing and the west bank.
  [34.9, 39.9, 1.58, 1.4, 1.4],
  [49.4, 46.45, 1.7, 2, 1.15],
  [55, 54, 1.9, -2.35, 2.35],
  [41.7, 59.65, 1.56, 1.05, -0.2],
  [14.4, 33.6, 1.6, 0.55, 2.4],
  [18.5, 59.6, 1.95, -0.4, 2.4],
  [29.7, 67.45, 1.71, 2.1, 0.12],
].map(([x, y, r, dx, dy]) => ({ x, y, r, dx, dy })))

export const map = {
  size,
  spawns: paired([{ x: 10, y: 110 }]),
  cores,
  lanes,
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
let graph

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
    r,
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
  if (graph?.r !== r) graph = buildGraph(r)
  const { nodes, cost, score, previous } = graph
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
