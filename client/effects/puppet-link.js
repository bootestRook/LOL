import { Color } from 'three'
import { heroes } from '../../shared/data.js'

const vermilion = new Color(0xef3226)
const { tether } = heroes[9].skills[0]
const bind = heroes[9].puppetSkills[1].recast

export function drawPuppetLink(b, puppet, time, snapshot) {
  const { x, y, binding, owner } = puppet
  // The snare remains visible if the owner slips into cover.
  if (binding > 0) {
    const edge = puppet.team === b.team ? b.gold : b.teamColors[1]
    const fade = Math.min(1, binding * 8)
    b.tell.ring('boundary', x, y, .16, bind.radius, edge, .92 * fade)
    b.ink.ring('disc', x, y, .14, bind.radius, vermilion, .25 * fade)
  }
  // The owner may be off screen but must have a visible position in this
  // team's snapshot. Never draw a thread pointing into an unseen brush.
  const body = b.units.find(u => u.id === owner) ?? snapshot.find(u => u.id === owner)
  if (!body?.hp || body.hidden || body.untargetable) return
  const dx = x - body.x, dy = y - body.y
  const distance = Math.hypot(dx, dy)
  if (distance < .85) return
  const tension = Math.min(1, distance / tether)
  const start = 1.24 + (body.lift || 0), end = 1.53 + (puppet.lift || 0)
  const slack = Math.min(.62, distance * .12) * (1 - tension)
  const height = f => start + (end - start) * f - 4 * slack * f * (1 - f)
  let ax = body.x, ay = body.y, ah = start
  for (let i = 1; i <= 8; i++) {
    const f = i / 8
    const bx = body.x + dx * f, by = body.y + dy * f, bh = height(f)
    b.ink.line('silk', ax, ay, ah, bx, by, bh, .085, vermilion, .86)
    b.light.line('silk', ax, ay, ah, bx, by, bh, .033, b.gold, .9 - .58 * tension)
    ax = bx
    ay = by
    ah = bh
  }
  const p = (time * .72 + .5) % 1
  const bright = Math.sin(Math.PI * p)
  b.light.sprite('star', body.x + dx * p, body.y + dy * p, height(p), .42, b.gold, bright)
}
