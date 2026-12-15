import { contact, distSq, inside, structure } from '../shared/aim.js'
import { map } from '../shared/map.js'

// Centre to target edge: own radius + 110/550/300/170 units at 125 units per metre.
export const troops = {
  melee: { interval: 0.8, range: 1.28, r: 0.4, bonus: 0.02, towerRank: 1 },
  ranged: { interval: 1.5, range: 4.8, r: 0.4, bonus: 0.035, towerRank: 2, projectileSpeed: 650 / 125 },
  cannon: { interval: 1, range: 2.9, r: 0.5, bonus: 0.05, towerRank: 0, projectileSpeed: 1200 / 125 },
  super: { interval: 1 / 0.85, range: 2, r: 0.64, bonus: 0, towerRank: 0 },
}

export function towerHit(tower, minion) {
  const fraction = minion.type === 'cannon' ? [0.14, 0.11, 0.08, 0.08][tower.tier - 1]
    : minion.type === 'melee' ? 0.45 : minion.type === 'ranged' ? 0.7 : 0.07
  return minion.maxHp * fraction
}

// 125 game units per metre. The ranged unit can acquire anything it can hit.
const acquire = 500 / 125
const helpRadius = 1000 / 125
export const baseSiegeRadius = 11.5
const scanPeriod = 0.25
const inReach = (u, v) => v.tier === 4
  ? distSq(u, v) <= baseSiegeRadius ** 2
  : inside(v, u, Math.max(acquire, u.range))

export function ghosted(u, now) {
  return u._wave === 1 && now - u._spawnedAt < (u.lane === 1 ? 18 : 28)
}

// Keep fights along this road. A ward in the jungle must not let a hero
// drag the wave around a wall and into another lane.
function onRoad(u, hero) {
  if (inside(hero, u, u.range)) return true
  const path = map.lanes[u.lane]
  for (let i = 1; i < path.length; i++) {
    if (contact(hero, path[i - 1], path[i], 6) !== Infinity) return true
  }
  return false
}

export function protectChampion(sim, ally, attacker) {
  if (attacker.untargetable || !sim.visible(ally.team, attacker)) return
  for (const u of sim.units) {
    if (u.kind !== 'minion' || u.team !== ally.team || !u.hp) continue
    if (distSq(u, ally) > helpRadius ** 2 || !inReach(u, attacker)) continue
    const current = sim.byId.get(u.target)
    if (current?.hp && !current.locked && structure(current) && inside(current, u, u.range)) continue
    // Multiple champions can draw aggro on the same frame. Keep their
    // deadlines independent so the order of damage events cannot decide it.
    u._help ??= new Map()
    u._help.set(attacker.id, sim.time + 2)
    u._opening = null
    u._scanAt = sim.time
  }
}

function priority(sim, u, v) {
  if (v.kind === 'hero') return u._help?.has(v.id) ? 0 : 5
  const victim = sim.byId.get(v.target)
  const defending = victim?.hp && victim.team === u.team
  if (structure(v)) return defending && victim.kind === 'minion' ? 3 : 4
  if (defending && victim.kind === 'hero') return 1
  if (defending && victim.kind === 'minion') return 2
  return 4
}

function canFollow(sim, u, v) {
  return v?.hp && !v.locked && !v.untargetable && distSq(u, v) <= (v.tier === 4 ? baseSiegeRadius : helpRadius) ** 2 &&
    sim.visible(u.team, v) && (v.kind !== 'hero' || onRoad(u, v))
}

// Once the lines meet, pair each melee and caster with one of the three
// opposing frontliners. A dead partner or a champion intervention ends this.
function openingTarget(sim, u, nearest) {
  const partner = sim.units.find(v => v.team !== u.team && v.lane === u.lane &&
    v._wave === 1 && v.type === 'melee' && v._slot === u._slot % 3)
  return canFollow(sim, u, partner) ? partner : nearest
}

export function minionTarget(sim, u) {
  let current = sim.byId.get(u.target)
  if (current && !canFollow(sim, u, current)) current = null
  if (current && sim.time >= u._chaseUntil && !inside(current, u, u.range)) {
    u._ignored = current.id
    u._ignoreUntil = sim.time + 2
    current = null
  }
  if (u._help?.size) {
    for (const [id, until] of u._help) {
      if (sim.time >= until || !canFollow(sim, u, sim.byId.get(id))) {
        u._help.delete(id)
        u._scanAt = sim.time
      }
    }
  }
  if (current && current.id === u._opening) return current
  if (current && u._releaseAt && !u._help?.size) return current
  if ((current || u.target == null) && sim.time < u._scanAt) return current
  u._scanAt = sim.time + scanPeriod

  const opening = u._wave === 1 && u._opening === undefined
  let best = current
  let rank = best ? priority(sim, u, best) : Infinity
  let distance = best ? distSq(u, best) : Infinity
  for (const v of sim.units) {
    if (v.team !== 1 - u.team || !v.hp || v.dummy || v.locked || v.untargetable || v.kind === 'keg' || v === current) continue
    if (v.id === u._ignored && sim.time < u._ignoreUntil) continue
    if (!inReach(u, v) || !sim.visible(u.team, v)) continue
    if (v.kind === 'hero' && ((opening && !inside(v, u, 1)) || !onRoad(u, v))) continue
    const next = priority(sim, u, v)
    if (next > rank || (next === rank && best === current && next !== 0)) continue
    const d = distSq(u, v)
    if (next === rank && d >= distance) continue
    best = v
    rank = next
    distance = d
  }
  if (opening && best) {
    if (best.kind === 'minion') best = openingTarget(sim, u, best)
    u._opening = best.kind === 'minion' ? best.id : null
  }
  return best
}

// The attack period includes windup. Once launched, a bolt follows just
// this life of its target, even if the shooter dies or loses vision.
export function minionAttack(sim, u, target) {
  u.angle = Math.atan2(target.y - u.y, target.x - u.x)
  if (!u._releaseAt) {
    if (u.attackCd > 0) return
    u._releaseAt = sim.time + (u.type === 'ranged' ? 0.3 : 0.2)
    u.attackCd = u.interval
    return
  }
  if (sim.time + 1e-7 < u._releaseAt) return
  u._releaseAt = 0
  u._chaseUntil = sim.time + 4
  const { projectileSpeed: speed, bonus } = troops[u.type]
  const flight = speed ? Math.max(1, Math.ceil(Math.sqrt(distSq(u, target)) / speed * 20)) / 20 : 0
  sim.emitAttack(u, target, flight)
  const life = target._life
  function hit() {
    if (!target.hp || target._life !== life || target.untargetable) return
    let damage = u.atk
    if (target.kind === 'minion') {
      damage += target.hp * bonus
    } else if (u.type === 'super' && (target.kind === 'inhibitor' || target.kind === 'core')) {
      // The final push can send two supers down each of three roads.
      damage *= 0.25
    } else {
      damage *= u.type === 'cannon' && target.kind === 'tower' ? 0.84 : 0.6
    }
    sim.damage(u, target, damage)
  }
  if (flight) sim.after(flight, hit)
  else hit()
}
