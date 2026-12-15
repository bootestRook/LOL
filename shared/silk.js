import { heroes } from './data.js'
import { destination, distSq } from './aim.js'

export const silkRadius = 0.35

// A far swap pulls only the puppet, stopping short of a wall if necessary.
export function dollEnd(body, puppet, slot) {
  const range = heroes[9].puppetSkills[3].swapRange
  if (slot === 0 || puppet.binding || distSq(body, puppet) <= range ** 2) return { x: body.x, y: body.y }
  const point = destination(body, { mode: 'line', project: true, range }, puppet.x - body.x, puppet.y - body.y)
  return { ...point, pull: true }
}

// While the puppet holds the snare, W brings the body in on the near side.
export function dollPull(body, puppet) {
  return destination(puppet, { mode: 'line', project: true, range: 1.25 }, body.x - puppet.x, body.y - puppet.y)
}

// Damage, cast preview and paper trails use the same four rays or crossed threads.
export function silkLines(origin, end, index) {
  const angle = Math.atan2(end.y - origin.y, end.x - origin.x)
  if (index === 3) {
    const reach = Math.hypot(end.x - origin.x, end.y - origin.y)
    return [-18, -6, 6, 18].map(deg => {
      const a = angle + deg * Math.PI / 180
      return [origin, { x: origin.x + reach * Math.cos(a), y: origin.y + reach * Math.sin(a) }]
    })
  }
  const offset = (p, d) => ({ x: p.x - d * Math.sin(angle), y: p.y + d * Math.cos(angle) })
  return [-1.3, 1.3].map(d => [offset(origin, d), offset(end, -d)])
}
