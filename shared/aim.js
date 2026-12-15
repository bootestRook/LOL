import { blocked, map, move } from './map.js'

export const mobile = (u) => u.kind === 'hero' || u.kind === 'minion' || u.kind === 'monster'
export const structure = (u) => u.kind === 'tower' || u.kind === 'inhibitor' || u.kind === 'core'
export const distSq = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
export const inside = (u, p, radius) => distSq(u, p) <= (radius + u.r) ** 2
export function attackDistanceSq(h, u) {
  const body = distSq(h, u)
  return h.kite && (mobile(u) || structure(u)) ? Math.min(body, distSq(h.kite, u)) : body
}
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

// Each friendly lamp has a distinct nonnegative ID in snapshots. Negative
// spell target IDs keep lamps separate from ordinary units, including ID 0.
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
  if (skill.spell === 'smite' && u.kind === 'hero') return hero.jungleTreats >= 15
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
  const reach = retreat ? 9 : skill.mode === 'fan' ? skill.range : skill.range + skill.radius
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

// The reflection axis stays fixed after the first cast. Both movement and
// previews reflect displacements, so swapping sides never changes the axis.
export function kiteOrigin(h, end) {
  const angle = distSq(h, end) ? Math.atan2(end.y - h.y, end.x - h.x) : h.angle
  const x = Math.cos(angle), y = Math.sin(angle)
  return { kiteAxis: { x, y }, kite: { x: h.x - 1.1 * y, y: h.y + 1.1 * x } }
}

export function kiteEnd(h, end) {
  const { kite, kiteAxis: axis } = h
  const dx = end.x - h.x, dy = end.y - h.y
  const along = 2 * (dx * axis.x + dy * axis.y)
  return { x: kite.x + along * axis.x - dx, y: kite.y + along * axis.y - dy }
}

export function destination(hero, skill, dx, dy) {
  if (skill.swap) return hero.kite || hero
  if (skill.second && skill.blink) return hero.anchor
  // A fan's endpoint encodes its facing. Clipping the axis at a map edge
  // would shorten the playable side of the arc as well.
  if (skill.mode === 'fan') {
    const angle = dx || dy ? Math.atan2(dy, dx) : hero.angle
    return { x: hero.x + Math.cos(angle) * skill.range, y: hero.y + Math.sin(angle) * skill.range }
  }
  const d = Math.hypot(dx, dy)
  if (skill.mode === 'self' || d === 0) return { x: hero.x, y: hero.y }
  const length = skill.mode === 'circle' ? Math.min(d, skill.range) : skill.range
  const ux = dx / d,
    uy = dy / d
  if (skill.mode === 'dash') return move(hero, ux * length, uy * length, hero.r)
  if (skill.blink || skill.project) {
    const step = 0.12
    const landing = s => {
      const x = hero.x + ux * s,
        y = hero.y + uy * s
      return blocked(x, y, hero.r) ? null : { x, y }
    }
    const aimed = landing(length)
    if (aimed) return aimed
    // When 星遁 is aimed inside a wall, try the first free spot beyond it.
    if (skill.preferFarSide) {
      for (let s = length; s < skill.range;) {
        s = Math.min(s + step, skill.range)
        const far = landing(s)
        if (far) return far
      }
    }
    for (let s = length - step; s > 0; s -= step) {
      const near = landing(s)
      if (near) return near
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

// Use the same centre-to-centre ranges for equipment previews and resolution.
export const itemAims = {
  3107: { mode: 'circle', range: 5500 / 125, radius: 550 / 125, global: true },
  3109: { mode: 'circle', range: 1250 / 125, target: 'partner' },
  3146: { mode: 'circle', range: 700 / 125, target: 'enemy' },
  3152: { mode: 'dash', range: 275 / 125 },
  3222: { mode: 'circle', range: 650 / 125, target: 'friend' },
}

export function itemTarget(units, hero, id, point, visible) {
  const { range, target } = itemAims[id]
  let best, distance = Infinity
  for (const u of units) {
    if (u.kind !== 'hero' || !u.hp || u.untargetable || (u.team !== hero.team) !== (target === 'enemy')) continue
    if (target === 'partner' && u.id === hero.id) continue
    if (distSq(u, hero) > range ** 2 || (point && !inside(u, point, 1)) || !visible(u)) continue
    const d = distSq(u, point || hero)
    if (d >= distance) continue
    best = u
    distance = d
  }
  return best
}
