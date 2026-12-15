import { heroes, cooldown, starLimit } from '../shared/data.js'
import { contact, distSq, inside, mobile } from '../shared/aim.js'

const hero = heroes[7]
const [step, reach, flurry, ring] = hero.skills
const remaining = (n, dt) => n > dt + 1e-7 ? n - dt : 0
const enemy = (h, u) => u.hp > 0 && u.team !== h.team && !u.untargetable && mobile(u)

export function starPower(h) {
  return h.stars === starLimit ? 11 + h.level : 0
}

export function gainStar(h) {
  if (h.stars < starLimit) {
    h.stars++
    h.atk += starPower(h)
  }
  h.starTime = h.stars === starLimit ? 5 : 3
}

// Only a confirmed hero-skill hit grants a star. An empowered attack
// already goes through the normal on-hit passive and is counted there.
function strike(sim, h, target, damage) {
  sim.damage(h, target, damage)
  gainStar(h)
}

function spendStars(h) {
  h.atk -= starPower(h)
  h.starTime = h.stars = 0
}

function closeStep(h) {
  // A buffered second dash must not become a new opener after expiry.
  h._input.casts.delete(0)
  h.anchor = null
  h.returning = false
  h.recast[0] = 0
  h.cd[0] = cooldown(h, 0)
}

export function resetStars(h) {
  if (h.anchor) closeStep(h)
  h.recast = [0, 0, 0, 0]
  h.anchor = h.field = null
  h.returning = false
  h.stars = h.starTime = h.empower = h.untargetable = 0
  h.range = hero.range
}

function dash(sim, h, origin, end, rank) {
  if (h.returning) return closeStep(h)
  if (h.anchor) h.returning = true
  else h.anchor = origin
  h.recast[0] = step.window
  h.cd[0] = 0
  const amount = 55 + 20 * (rank - 1) + 0.65 * (h.atk - h.baseAtk)
  for (const u of sim.units) {
    if (!enemy(h, u) || contact(u, origin, end, step.radius) === Infinity) continue
    strike(sim, h, u, amount)
    sim.stun(u, 0.5)
  }
}

// A failed or cancelled swing keeps the charge. Consume it only on release.
export function consumeStarAttack(h, target) {
  h.empower = 0
  h.range = hero.range
  return mobile(target) ? 20 + 15 * (h.ranks[1] - 1) + 0.3 * (h.atk - h.baseAtk) : 0
}

function vanish(sim, h, duration) {
  h.root = h._slow = h._slowTime = h.tideSlow = 0
  h.untargetable = duration
  for (const s of sim.structures) {
    if (s._focus === h.id) s._focus = null
    if (s.target === h.id) s.target = s._last = null
  }
}

function touchRim(sim, h) {
  const f = h.field
  for (const u of sim.units) {
    if (!enemy(h, u) || f.hit.has(u.id)) continue
    if (Math.abs(Math.sqrt(distSq(u, f)) - ring.radius) > u.r + 0.18) continue
    f.hit.add(u.id)
    if (u.kind === 'hero') u.buffs.fracture = 3
    strike(sim, h, u, f.damage)
    sim.slow(u, 0.9, 1)
  }
}

function drawRing(sim, h, origin, rank) {
  vanish(sim, h, ring.recovery)
  const bonus = h.atk - h.baseAtk
  h.field = {
    ...origin, time: 3, hit: new Set(),
    damage: 70 + 20 * (rank - 1) + 0.45 * bonus,
    guard: Math.round(95 + 20 * (rank - 1) + 0.045 * (h.maxHp - h.baseHp)),
  }
  for (const u of sim.units) {
    if (enemy(h, u) && inside(u, origin, ring.radius)) strike(sim, h, u, 45 + 15 * (rank - 1) + 0.35 * bonus)
  }
  touchRim(sim, h)
}

export function blockStarHit(h, strike) {
  const f = h.field
  if (!f?.guard || distSq(h, f) > ring.radius ** 2) return 0
  const blocked = Math.min(f.guard, strike)
  f.guard = 0
  return blocked
}

function fiveCuts(sim, h, origin, end, rank) {
  const amount = 40 + 25 * (rank - 1) + 0.38 * (h.atk - h.baseAtk)
  spendStars(h)
  vanish(sim, h, flurry.recovery)
  const dx = Math.cos(h.angle), dy = Math.sin(h.angle)
  const length = Math.sqrt(distSq(origin, end))
  // Fix the direction, but sample the victims anew on every cut. Creeps
  // never reduce the damage dealt to a lone champion.
  const life = h._life
  function cut() {
    if (h._life !== life) return
    const targets = sim.units.filter(u => {
      if (!enemy(h, u)) return false
      const x = u.x - origin.x, y = u.y - origin.y
      const along = x * dx + y * dy
      return along >= -u.r && along <= length + u.r && Math.abs(x * dy - y * dx) <= flurry.radius + u.r
    })
    const count = targets.filter(u => u.kind === 'hero').length
    const scale = count < 2 ? 1 : count === 2 ? 0.85 : 0.7
    for (const u of targets) strike(sim, h, u, amount * scale)
  }
  cut()
  for (let i = 1; i < 5; i++) sim.after(i * 0.2, cut)
}

export function castStars(sim, h, index, origin, end, rank) {
  if (index === 0) return dash(sim, h, origin, end, rank)
  if (index === 2) return fiveCuts(sim, h, origin, end, rank)
  if (index === 3) return drawRing(sim, h, origin, rank)
  h.attackCd = 0
  h.empower = 3
  h.range = reach.radius
}

export function tickStars(sim, h, dt) {
  h.untargetable = remaining(h.untargetable, dt)
  if (h.anchor) {
    h.recast[0] = remaining(h.recast[0], dt)
    if (!h.recast[0]) closeStep(h)
  }
  if (h.stars) {
    h.starTime = remaining(h.starTime, dt)
    if (!h.starTime) spendStars(h)
  }
  if (h.empower) {
    h.empower = remaining(h.empower, dt)
    if (!h.empower) h.range = hero.range
  }
  if (h.field) {
    h.field.time = remaining(h.field.time, dt)
    if (h.field.time) touchRim(sim, h)
    else h.field = null
  }
}
