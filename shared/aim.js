import { blocked, map, move } from './map.js'

export const mobile = (u) => u.kind === 'hero' || u.kind === 'minion' || u.kind === 'monster'
export const structure = (u) => u.kind === 'tower' || u.kind === 'inhibitor' || u.kind === 'core'
export const distSq = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
export const inside = (u, p, radius) => distSq(u, p) <= (radius + u.r) ** 2
export const canAttack = (hero, u) => !u.untargetable && (u.team !== hero.team || (u.kind === 'keg' && u.owner === hero.id))

// Distance along a swept disc at first contact, used both for piercing and single hits.
export function contact(u, start, end, radius) {
  const dx = end.x - start.x,
    dy = end.y - start.y
  const length = Math.hypot(dx, dy)
  if (!length) return inside(u, start, radius) ? 0 : Infinity
  const along = ((u.x - start.x) * dx + (u.y - start.y) * dy) / length
  const gapSq = (radius + u.r) ** 2 - (distSq(start, u) - along ** 2)
  if (gapSq < 0) return Infinity
  const span = Math.sqrt(gapSq)
  return along + span < 0 || along - span > length ? Infinity : Math.max(0, along - span)
}

// Ward IDs in snapshots are their owners' seat numbers. Negative IDs keep
// their spell targets distinct from normal units, including seat zero.
export function allyWard(hero, ward = hero?.ward) {
  return ward ? { ...ward, id: -1 - ward.id, kind: 'ward', team: hero.team, r: 0, hp: 1 } : null
}

export function canTargetSpell(hero, skill, u) {
  if (!u || u.hp <= 0 || u.locked || u.untargetable) return false
  if (skill.target === 'ally') {
    return u.team === hero.team && (u.kind === 'hero' || u.kind === 'minion' || u.kind === 'ward')
  }
  if (!canAttack(hero, u)) return false
  if (skill.target === 'shot') return u.kind === 'keg' || mobile(u)
  if (skill.target === 'hero') return u.kind === 'hero'
  return skill.target === 'creep' && (u.kind === 'monster' || u.kind === 'minion')
}

// Explicit aim may pick a lantern under a champion. A tap never detonates
// an unselected lantern while another valid unit is nearby.
export function spellTarget(units, hero, skill, visible, point, wards = []) {
  if (skill.target === 'ally' && !point) return hero
  let best, score = Infinity
  if (skill.target === 'ally') {
    for (const ward of wards) {
      const value = distSq(point, ward)
      if (value <= skill.radius ** 2 && value < score) {
        best = allyWard(hero, ward)
        score = value
      }
    }
  }
  for (const u of units) {
    if (!canTargetSpell(hero, skill, u)) continue
    // Only an explicit pick may start a walk. A tap searches within cast range.
    if (point ? !inside(u, point, skill.radius) : !inside(u, hero, skill.range)) continue
    if (!visible(u)) continue
    if (!point && u.id === hero.target) return u
    const value = point
      ? distSq(point, u) - (u.kind === 'keg' ? 0.12 : 0)
      : (u.kind === 'keg' ? 2000 : u.kind === 'minion' ? 1000 : 0) + distSq(hero, u) + 24 * u.hp / u.maxHp
    if (value < score) {
      score = value
      best = u
    }
  }
  return best
}

// Smart aim never acquires a hidden unit. An explicitly aimed area can still hit one.
export function smartAim(units, hero, index, skill, visible) {
  if (skill.target) {
    const u = spellTarget(units, hero, skill, visible)
    return u ? { x: u.x - hero.x, y: u.y - hero.y } : { x: 0, y: 0 }
  }
  if (skill.spell === 'flash') {
    return { x: Math.cos(hero.angle) * skill.range, y: Math.sin(hero.angle) * skill.range }
  }
  if (hero.type === 4 && (index === 1 || index === 3)) {
    const ally = weakestAlly(units, hero, skill.range)
    if (index === 3 || ally.hp < ally.maxHp) return { x: ally.x - hero.x, y: ally.y - hero.y }
  }
  const retreat = hero.type === 1 && index === 1
  // The five cuts have a flat end. Their half-width adds no forward reach.
  const reach = retreat ? 9 : hero.type === 7 && index === 2 ? skill.range : skill.range + skill.radius
  let best,
    score = Infinity
  for (const u of units) {
    if (u.hp <= 0 || u.team === hero.team || u.untargetable || !mobile(u)) continue
    if (!inside(u, hero, reach) || !visible(u)) continue
    if (u.id === hero.target) {
      best = u
      break
    }
    const priority = u.kind === 'hero' ? 0 : u.kind === 'minion' ? 1 : 2
    const value = priority * 1000 + distSq(hero, u) + (24 * u.hp) / u.maxHp
    if (value < score) {
      score = value
      best = u
    }
  }
  const sign = retreat ? -1 : 1
  return best
    ? { x: (best.x - hero.x) * sign, y: (best.y - hero.y) * sign }
    : { x: Math.cos(hero.angle) * skill.range * sign, y: Math.sin(hero.angle) * skill.range * sign }
}

export function destination(hero, skill, dx, dy) {
  if (skill.second && skill.blink) return hero.anchor
  const d = Math.hypot(dx, dy)
  if (skill.mode === 'self' || d === 0) return { x: hero.x, y: hero.y }
  const length = skill.mode === 'circle' ? Math.min(d, skill.range) : skill.range
  const ux = dx / d,
    uy = dy / d
  if (skill.mode === 'dash') return move(hero, ux * length, uy * length, hero.r)
  if (skill.blink) {
    // A leap can cross a cliff, but its landing point must be walkable.
    for (let s = length; s > 0; s -= 0.12) {
      const x = hero.x + ux * s,
        y = hero.y + uy * s
      if (!blocked(x, y, hero.r)) return { x, y }
    }
    return { x: hero.x, y: hero.y }
  }
  // Intersect the aim ray with the map edge without rotating the spell toward a corner.
  const edgeX = ux > 0 ? map.size - hero.x : hero.x
  const edgeY = uy > 0 ? map.size - hero.y : hero.y
  const clipped = Math.min(length, ux ? edgeX / Math.abs(ux) : Infinity, uy ? edgeY / Math.abs(uy) : Infinity)
  return { x: hero.x + ux * clipped, y: hero.y + uy * clipped }
}

export function kickLanding(hero, target) {
  const dx = target.x - hero.x, dy = target.y - hero.y
  const kick = { mode: 'line', range: 800 / 125, blink: true }
  return dx || dy
    ? destination(target, kick, dx, dy)
    : destination(target, kick, Math.cos(hero.angle), Math.sin(hero.angle))
}

export function weakestAlly(units, hero, radius, includeSelf = true) {
  let best = includeSelf ? hero : null
  for (const u of units) {
    if (u.id === hero.id || u.team !== hero.team || u.kind !== 'hero' || u.hp <= 0) continue
    if (!inside(u, hero, radius)) continue
    if (!best || u.hp / u.maxHp < best.hp / best.maxHp) best = u
  }
  return best
}
