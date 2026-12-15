import { map, blocked, clearLine, pathfind } from '../shared/map.js'
import { contact, destination, kickLanding, structure } from '../shared/aim.js'
import { heroes, skillFor, manaCost, kegLink, upgradeCost, starLimit, starCutInterval } from '../shared/data.js'
import { smiteDamage } from './items/quests.js'
import { resistMultiplier } from './resistance.js'
import { nextPurchase } from '../shared/shop.js'
import { ward } from '../shared/vision.js'
import { dollPull, silkLines, silkRadius } from '../shared/silk.js'
import { kickDamage } from './kick.js'
import { shotDamage } from './lanterns.js'

const physicalHit = (hero, unit, amount) =>
  Math.round(amount * (hero.buffs.exhaust ? 0.65 : 1) * resistMultiplier(unit, hero))

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const health = (unit) => unit.hp / unit.maxHp
const baseDefense = (u) => u.kind === 'core' || u.tier === 4
const epic = (kind) => kind === 'dragon' || kind === 'titan'
const idle = { x: 0, y: 0, attack: false }
const canCast = (hero, i) => !hero.cd[i] && (i >= 4 || (hero.ranks[i] && hero.mana >= manaCost(hero, i)))
// Easy / normal / hell decide every 400 / 200 / 100 ms with the same stats and vision.
export const decisionFrames = [8, 4, 2]
const easy = 0, hell = 2
const watchPoints = map.brush.filter(
  (p) => map.river.some((r) => distance(p, r) < 14) ||
    map.camps.some((c) => epic(c.kind) && distance(c, p) < ward.radius),
)

function best(list, cost) {
  let result,
    lowest = Infinity
  for (const entry of list) {
    const n = cost(entry)
    if (n < lowest) {
      lowest = n
      result = entry
    }
  }
  return result
}

function toward(from, to, length) {
  const scale = length / (distance(from, to) || 1)
  return { x: from.x + (to.x - from.x) * scale, y: from.y + (to.y - from.y) * scale }
}

// Team knowledge persists through deaths. Never query a hidden enemy or hidden camp to pick a goal.
const scouting = new WeakMap()
function intel(sim, team) {
  if (!scouting.has(sim))
    scouting.set(
      sim,
      [0, 1].map(() => ({
        camps: map.camps.map((p) => ({ ...p, ready: sim.camps[p.kind].spawn })),
      })),
    )
  return scouting.get(sim)[team]
}

export function signalBots(sim, team, kind, x, y) {
  intel(sim, team).ping = { kind, x, y, until: sim.time + (kind === 'retreat' ? 3 : 8) }
}

function scout(sim, hero, monsters) {
  const info = intel(sim, hero.team)
  for (const camp of info.camps) {
    // Epic timers are global on the minimap. Other camps have to be scouted.
    if (epic(camp.kind)) camp.ready = sim.epicAt[camp.kind]
    else if (monsters.some((m) => distance(m.home, camp) < 1)) camp.ready = sim.time
    else if (camp.ready <= sim.time && distance(hero, camp) < 8) {
      camp.ready = sim.time + sim.camps[camp.kind].respawn
    }
  }
  return info
}

// Follow the road around its bend. Stop outside a tower until the friendly wave catches up.
function advance(hero, lane, tower, friends) {
  const road = hero.team ? map.wavePaths[lane].slice().reverse() : map.wavePaths[lane]
  const end = road.indexOf(best(road, (p) => distance(p, tower)))
  const segment = road.slice(0, end + 1)
  const i = segment.indexOf(best(segment, (p) => distance(p, hero)))
  if (i + 1 < end && distance(hero, tower) > 22) return road[i + 1]
  // An unarmed core still has a solid footprint. Wait for the wave outside it.
  const rally = toward(tower, road[end - 1], Math.max(tower.range, tower.r) + 2.6 + (hero.lane === 4 ? 1.8 : 0))
  if (!tower.locked || friends.some((u) => u.kind === 'minion' && u.lane === lane && distance(u, tower) < 24))
    return rally
  // Wait in cover for reinforcements instead of standing in full view of the next wave.
  const cover = best(
    map.brush.filter((p) => distance(p, tower) > tower.range + 4),
    (p) => distance(p, rally),
  )
  return cover && distance(cover, rally) <= map.laneWidths[lane] / 2 ? cover : rally
}

function assignment(sim, hero, friends, buildings, enemies, info) {
  const { team, lane: role } = hero
  const home = map.cores[team]
  const defenders = buildings.filter((u) => u.team === team)
  const danger = best(
    defenders.filter((u) => enemies.some((e) => distance(u, e) < 11)),
    (u) => distance(home, u),
  )
  // Reinforce a threatened inhibitor from the same distance as its high-ground tower.
  if (danger && (baseDefense(danger) || distance(danger, hero) < 19 * (danger.tier ?? 3))) return danger

  const ping = info.ping
  if (ping?.until > sim.time && ping.kind !== 'retreat' && distance(ping, hero) < 47) return ping

  // Early lane XP is reduced for junglers. Farm camps until the ultimate
  // unlocks instead of abandoning them to start an epic alone.
  const roleLane = [0, 1, 1, 2, 2][role]
  const farmJungle = role === 1 && hero.level < 6
  const available = info.camps.filter((p) => p.ready <= sim.time)
  // A jungler needs help for the titan. A low-health boss can still be stolen.
  const needsAlly = p => heroes[hero.type].role === '刺客' || (role === 1 && p.kind === 'titan')
  const boss = best(
    available.filter((p) => epic(p.kind) &&
      (!needsAlly(p) || friends.some(u => u !== hero && u.kind === 'hero' && distance(u, p) < 12)) &&
      (role === 1 || (p.kind === 'titan' ? [0, 2] : [3, 4]).includes(role))),
    (p) => (p.kind === 'titan' ? 0 : 1),
  )
  if (boss && !farmJungle && health(hero) > 0.47 && (!danger || danger.tier === 1)) {
    // A solo-lane artisan can support the pit with R while farming silver.
    const farming = hero.type === 5 && role !== 1 && !hero.upgrades.some(Boolean)
    const laneWave = role !== 1 && friends.some(u => u.kind === 'minion' && u.lane === roleLane)
    if (distance(hero, boss) < (farming ? 18 : laneWave ? 22 : Infinity)) return boss
  }

  if (farmJungle || (role === 1 && !hero.jungleDone)) {
    const camp = best(
      available.filter((p) => !epic(p.kind) && distance(p, home) < distance(p, map.cores[1 - team])),
      (p) => distance(hero, p) + (p.kind === 'small' ? 8 : 0),
    )
    if (camp && (farmJungle || distance(hero, camp) < 27)) return camp
  }

  const enemy = buildings.filter((u) => u.team !== team)
  // Each lane ends with its own inhibitor after the three towers.
  // All three breaches lead to the same pair of guards and the unarmed core.
  const base = best(enemy.filter(u => u.tier === 4), u => distance(hero, u)) ||
    enemy.find(u => u.kind === 'core')
  const fronts = map.lanes.map(
    (_, lane) =>
      best(
        enemy.filter((u) => u.lane === lane),
        (u) => u.tier ?? 4,
      ) || base,
  )
  // Stay on the assigned road until the ultimate is available.
  let lane = roleLane
  if (role === 1 || hero.level >= 6) {
    // Prefer advancing waves and breaches. Include distance so the team won't rotate as one every tick.
    lane = best([0, 1, 2], (i) => {
      const tower = fronts[i]
      const wave = friends.filter((m) => m.kind === 'minion' && m.lane === i)
      const lead = best(wave, (m) => distance(m, tower))
      return (
        (lead ? Math.min(50, distance(lead, tower)) : 55) +
        0.32 * distance(hero, tower) +
        health(tower) * 6 -
        12 * (tower.tier ?? 4) -
        (i === roleLane ? 7 : 0)
      )
    })
  }
  const front = fronts[lane]
  // During a long gap in allied waves, clear a nearby camp rather than dive the turret.
  if (front.locked && distance(hero, front) < 21 &&
      !friends.some(u => u.kind === 'minion' && u.lane === lane && distance(u, front) < 33)) {
    const camp = best(available.filter(p => !epic(p.kind) && distance(p, hero) < 17), p => distance(hero, p))
    if (camp) return camp
  }
  return advance(hero, lane, front, friends)
}

// Static walls belong to the map pathfinder. Towers can disappear during play, so steer around
// their bases only on the next short leg of the route.
function walk(hero, goal, buildings) {
  if (distance(hero, goal) < 0.35) return { x: 0, y: 0 }
  let step = clearLine(hero, goal, hero.r) ? goal : pathfind(hero, goal, hero.r)[0]
  if (!step) return { x: 0, y: 0 }
  for (const tower of buildings) {
    const d = distance(hero, tower)
    const r = tower.r + hero.r + 0.25
    if (d > r + 3 || distance(step, tower) < r) continue
    const v = toward(hero, step, 1)
    const dx = v.x - hero.x,
      dy = v.y - hero.y
    const tx = tower.x - hero.x,
      ty = tower.y - hero.y
    const side = ty * dx - tx * dy
    if (tx * dx + ty * dy <= 0 || Math.abs(side) > r) continue
    const offset = (side >= 0 ? 1 : -1) * (r + 0.4)
    step = { x: tower.x + dy * offset, y: tower.y - dx * offset }
    break
  }
  const rate = Math.max(distance(hero, step), decisionFrames[hero.difficulty] * 0.05 * hero.speed)
  return { x: (step.x - hero.x) / rate, y: (step.y - hero.y) / rate }
}

// Lead delayed strikes using positions observed on consecutive decisions. An enemy changing
// direction, blinking, or slipping into a bush can still evade them.
function aim(sim, hero, target, delay) {
  const last = hero._brain.lastSeen
  if (hero.difficulty === easy || !last || last.id !== target.id || target.stun) return target
  const dt = sim.time - last.time
  if (dt <= 0 || dt > 0.3 || distance(last, target) > dt * target.speed * 1.35) return target
  const point = toward(target, last, -distance(last, target) * delay / dt)
  return blocked(point.x, point.y, target.r) ? target : point
}

// Keep an anchor close enough to prime by hand. A fresh second lantern can
// carry a blast past Q range without waiting for its own health to decay.
function lanternOrder(sim, hero, target, enemies, kegs) {
  if (hero._castLock || hero._swing) return
  const [q, e, ult] = heroes[hero.type].skills
  const cast = (skill, p) => ({ cast: { skill, x: p.x - hero.x, y: p.y - hero.y } })
  if (canCast(hero, 2)) {
    const foes = enemies.filter(u => u.kind === 'hero' && !u.untargetable)
    const fight = best(foes, u => {
      const group = foes.filter(v => distance(u, v) <= ult.radius).length
      const engaged = sim.heroes.some(h => h.team === hero.team && h.hp && distance(h, u) < 7)
      return group > 1 || engaged || health(u) < 0.25 ? health(u) - group : Infinity
    })
    if (fight) return cast(2, aim(sim, hero, fight, 0.45))
  }

  const shoot = canCast(hero, 0)
  const place = hero.charges && canCast(hero, 1)
  const local = u => distance(hero, u)
  const canHit = u => !hero.attackCd && local(u) <= hero.range + u.r
  const own = kegs.filter(u => u.owner === hero.id && !u.lit)
  const nearby = own.filter(u => local(u) <= q.range + u.r)
  const detonate = best(nearby.filter(u => u.hp === 1 && (shoot || canHit(u))), local)
  if (detonate && target && !structure(target)) {
    const reaches = own.some(k => distance(k, detonate) <= kegLink && distance(k, target) <= e.radius + target.r)
    if (reaches) return shoot ? cast(0, detonate) : { attack: true, target: detonate.id }
    if (place && local(target) <= e.range + e.radius && distance(detonate, target) < kegLink + e.radius) {
      const p = aim(sim, hero, target, 0.7)
      return cast(1, toward(detonate, p, Math.min(distance(detonate, p), kegLink - 0.3)))
    }
  }
  if (shoot) {
    const damage = shotDamage(hero) + (hero.spellblade && !(hero._bladeReady > sim.time) ? hero.baseAtk : 0)
    // A minion on its last sliver often dies during Q's windup and flight.
    const lastHit = best(enemies.filter(u => !u.untargetable && local(u) <= q.range + u.r &&
      u.hp + u.shield <= physicalHit(hero, u, damage)),
      u => u.kind === 'hero' ? 0 : damage - u.hp + 1)
    if (lastHit) return cast(0, lastHit)
  }
  if (!target || structure(target) || local(target) > e.range + e.radius) return
  if (place && !nearby.length) return cast(1, toward(hero, target, 1.7))
  const prime = nearby.find(k => k.hp === 3 && canHit(k))
  if (prime) return { attack: true, target: prime.id }
  if (shoot && !nearby.length && target.kind !== 'minion' && local(target) <= q.range + target.r)
    return cast(0, target)
}

function tideOrder(sim, hero, target, friends, threats, fleeing, movement, unsafe) {
  if (hero._castLock || hero._windup || hero._dash || hero._swing) return
  const [q, e, ult, w] = heroes[hero.type].skills
  const cast = (skill, p = hero) => ({ cast: { skill, x: p.x - hero.x, y: p.y - hero.y } })
  const d = target ? distance(hero, target) : Infinity
  const champion = target?.kind === 'hero'
  const jump = canCast(hero, 3) && !hero.recast[3] && !hero.root
  const canPlaceWard = hero.owner == null && hero.trinket === 'ward' && !hero.wardCd
  const kick = champion && canCast(hero, 2) && !target.airborne
  const close = kick && d <= ult.range + target.r
  const slow = champion && hero.recast[1] && target.tideMark === hero.id && canCast(hero, 1) &&
    d <= e.recast.radius + target.r
  if (fleeing) {
    if (d >= 9 && !unsafe(hero)) return
    if (jump && hero.difficulty !== easy && (movement.x || movement.y)) {
      const goal = toward(hero, { x: hero.x + movement.x, y: hero.y + movement.y }, Math.min(ward.range, w.range - 0.4))
      const wards = sim.heroes.filter(h => h.team === hero.team && h.ward).map(h => h.ward)
      const escape = best(friends.concat(wards), u =>
        distance(hero, u) <= w.range && distance(u, goal) < 3 && !unsafe(u) ? distance(u, goal) : Infinity)
      if (escape) return cast(3, escape)
      if (canPlaceWard && !blocked(goal.x, goal.y) && !unsafe(goal)) return { ...cast(3, goal), ward: goal }
    }
    if (close) return cast(2, target)
    if (jump) return cast(3)
    if (slow) return cast(1)
    return
  }
  if (!target || structure(target)) return

  const reach = hero.range + target.r
  const marked = hero.recast[0] && hero.qTarget === target.id
  const follow = marked && canCast(hero, 0) && d <= q.recast.range && !hero.root && !unsafe(target)
  if (kick) {
    // Never peel a healthy opponent away from the team without a follow-up.
    const landing = kickLanding(hero, target)
    const teammate = friends.some(u => u !== hero && u.kind === 'hero' && distance(u, landing) < 4)
    const collision = threats.some(u => u !== target && contact(u, target, landing, ult.kickRadius) < Infinity)
    const lethal = physicalHit(hero, target, kickDamage(hero)) >= target.hp + target.shield
    if (close && (lethal || teammate || collision || (follow && hero.recast[0] > 1.2 && !unsafe(landing))))
      return cast(2, target)

    // Jump behind the target only if a teammate can receive the kick.
    if (hero.difficulty === hell && jump && canPlaceWard && d < w.range) {
      const ally = friends.find(u => u !== hero && u.kind === 'hero' && distance(u, target) > 4 && distance(u, target) < 9)
      if (ally) {
        const point = toward(target, ally, -1.6)
        if (distance(hero, point) <= ward.range && !blocked(point.x, point.y) && !unsafe(point))
          return { ...cast(3, point), ward: point }
      }
    }
  }
  // Hold the second dash for the kick's landing or an escape. Never follow a
  // different unit that intercepted the wave, even when it is still visible.
  if (follow && target.airborne > 0.3) return
  if (follow && (d > reach || health(target) < 0.3 || hero.recast[0] < 0.5)) return cast(0)
  if (slow) return cast(1)
  if (d <= reach && hero.flurry) return
  if (!hero.recast[0] && canCast(hero, 0) && d <= q.range + target.r)
    return cast(0, aim(sim, hero, target, q.windup + d / q.projectileSpeed))
  if (jump && champion) {
    const hurt = best(friends.filter(u => u.kind === 'hero' && u !== hero && distance(hero, u) <= w.range && !unsafe(u)), health)
    if (hurt && health(hurt) < 0.5) return cast(3, hurt)
  }
  if (d <= reach && canCast(hero, 3) && (hero.recast[3] || target.kind !== 'minion')) return cast(3)
  if (follow && !target.airborne) return cast(0)
  if (!target.airborne && !hero.recast[1] && canCast(hero, 1) && d <= e.radius + target.r) return cast(1)
}

function ability(sim, hero, target, allies, fleeing, movement, unsafe) {
  const skills = heroes[hero.type].skills
  const [q, e, ult, w] = skills
  const ready = (i) => canCast(hero, i)
  const cast = (skill, point = hero) => ({ skill, x: point.x - hero.x, y: point.y - hero.y })
  const dashAway = (skill) => ({ skill, x: movement.x, y: movement.y })
  const d = target ? distance(hero, target) : Infinity
  const fight = target?.kind === 'hero' || epic(target?.type)
  if (hero.type === 5 && ready(3) && (health(hero) < 0.45 || (fleeing && hero._slow))) return cast(3)
  let flash
  for (let slot = 4; slot <= 5 && hero.owner == null; slot++) {
    if (!ready(slot)) continue
    const { spell, range, radius } = skillFor(hero, slot)
    if (spell === 'flash') flash = slot
    if (spell === 'heal') {
      const hurt = best(allies.filter(a => distance(hero, a) < radius), health)
      if (health(hero) < 0.31 || (health(hurt) < 0.36 && fight)) return cast(slot)
    }
    if (spell === 'barrier' && health(hero) < 0.38 && (fight || unsafe(hero))) return cast(slot)
    if (spell === 'ghost' && fleeing && d < 9) return cast(slot)
    if (spell === 'cleanse' && (hero.buffs.ignite || hero.buffs.exhaust)) return cast(slot)
    if (!target || d > range + target.r) continue
    if (spell === 'smite' && target.kind === 'monster' && target.hp <= smiteDamage(hero)) return cast(slot, target)
    if (target.kind !== 'hero') continue
    if (spell === 'ignite' && health(target) < 0.4 && !target.buffs.ignite) return cast(slot, target)
    if (spell === 'exhaust' && health(hero) < 0.65 && !target.buffs.exhaust) return cast(slot, target)
  }
  if (hero.type === 7) {
    if (hero._castLock || hero._swing) return
    const dash = !hero.root && ready(0)
    const circle = target && ready(3) && d <= w.radius + target.r
    if (fleeing) {
      // Save Flash if the return point leaves the tower or opens a gap.
      if (dash && hero.returning && !unsafe(hero.anchor) &&
          (unsafe(hero) || (target && distance(hero.anchor, target) > d + 1))) return cast(0)
      if (dash && !hero.returning && (d < 7 || unsafe(hero))) {
        const dest = toward(hero, { x: hero.x + movement.x, y: hero.y + movement.y }, q.range)
        if (!blocked(dest.x, dest.y, hero.r) && !unsafe(dest)) return cast(0, dest)
      }
      if (circle) return cast(3)
    } else {
      if (!target || structure(target)) return
      const finish = fight && ready(2) && d <= ult.range + target.r
      if (finish && hero.stars === starLimit) {
        if (circle && hero.starTime > 1 && hero.mana >= w.mana + ult.mana) return cast(3)
        return cast(2, aim(sim, hero, target, 2 * starCutInterval))
      }
      if (!fight && hero.mana < hero.maxMana * 0.35 && !hero.anchor) return
      // E reaches back across the ring, so W can land both hits on the rim.
      const reach = hero.range + target.r
      const lastHit = finish && hero.stars === starLimit - 1
      if (d <= reach && (hero.empower || (!hero.attackCd && (hero.anchor || lastHit)))) return
      if (dash && !hero.returning && d <= q.range + target.r) {
        const gap = fight && hero.anchor && ready(1) && ready(3) ? w.radius : hero.r + target.r
        const point = toward(hero, target, d + gap)
        const dest = destination(hero, q, point.x - hero.x, point.y - hero.y)
        if (!unsafe(dest) && contact(target, hero, dest, q.radius) < Infinity) return cast(0, dest)
      }
      if (ready(1) && d <= e.radius + target.r && (hero.attackCd || d > reach)) return cast(1)
      if (circle && fight && (!finish || hero.mana >= w.mana + ult.mana)) return cast(3)
      return
    }
  }
  if (hero.type === 8) {
    if (hero._castLock || hero._swing) return
    const dash = !hero.root && ready(0)
    const swap = !hero.root && hero.kite && hero.swaps && !hero.cd[1] &&
      !unsafe(hero.kite) && !blocked(hero.kite.x, hero.kite.y, hero.r)
    const gap = hero.kite && target ? distance(hero.kite, target) : Infinity
    const circle = target && ready(3) && Math.min(d, gap) <= w.radius + target.r
    if (fleeing) {
      if (d >= 7 && !unsafe(hero)) return
      if (swap && (unsafe(hero) || gap > d + 1)) return cast(1)
      if (dash) {
        const dest = destination(hero, q, movement.x * q.range, movement.y * q.range)
        if (distance(hero, dest) > 2 && !unsafe(dest)) return cast(0, dest)
      }
      if (circle) return cast(3)
      if (hero.root) return
    } else {
      if (!target || structure(target)) return
      const reach = hero.range + target.r
      if (target.kind === 'minion' && hero.mana < hero.maxMana * 0.35) return
      // Only chase with E if the other side brings the target back into melee.
      if (swap && d > reach && gap <= reach && d - gap > 1) return cast(1)
      if (!hero.attackCd && d <= reach && (hero.kiteEmpower || hero.kite)) return
      // Spend the empowered hit before refreshing it. Cross just far enough to
      // keep both bodies in range for the follow-up attack.
      if (dash && d <= q.range + target.r && (!hero.kiteEmpower || d > reach)) {
        const point = toward(hero, target, d + hero.r + target.r)
        const dest = destination(hero, q, point.x - hero.x, point.y - hero.y)
        if (!unsafe(dest) && contact(target, hero, dest, q.radius) < Infinity) return cast(0, dest)
      }
      // Centre the field on the victim, then weave again with W. Inside the
      // field R shares E's charges and obeys the same positioning decision.
      if (fight && !hero.kiteField && !hero.root && ready(2) && d <= ult.range + target.r) {
        const dest = destination(hero, ult, 2 * (target.x - hero.x), 2 * (target.y - hero.y))
        if (!unsafe(dest) && contact(target, hero, dest, ult.width) < Infinity) return cast(2, dest)
      }
      if (circle) return cast(3)
      return
    }
  }
  if (hero.type === 9) {
    if (hero._castLock || hero._swing || hero._windup) return
    // Both strands flare out again beyond the crossing. A centre aim there can miss entirely.
    const line = () => {
      if (!target || !ready(1) || d > e.range + target.r || unsafe(toward(hero, target, -e.retreat))) return
      const end = destination(hero, e, target.x - hero.x, target.y - hero.y)
      if (silkLines(hero, end, 1).some(([a, b]) => contact(target, a, b, silkRadius) < Infinity)) return cast(1, target)
    }
    if (fleeing) {
      if (d >= 7 && !unsafe(hero)) return
      if (ready(2)) {
        const end = destination(hero, ult, movement.x * ult.range, movement.y * ult.range)
        if (!unsafe(end) && distance(hero, end) > 2) return cast(2, end)
      }
      const peel = line()
      if (peel) return peel
    } else {
      if (!target || structure(target) || (!fight && hero.mana < hero.maxMana * 0.35)) return
      // Leave the puppet just beyond the victim so the return path can hit again.
      if (target.kind === 'hero' && !hero._puppet && ready(0) && d <= q.range + target.r) {
        const point = toward(hero, target, d + hero.r + target.r)
        const end = destination(hero, q, point.x - hero.x, point.y - hero.y)
        if (!unsafe(end) && contact(target, hero, end, q.radius) < Infinity) return cast(0, end)
      }
      if (ready(3) && d <= w.range) return cast(3, aim(sim, hero, target, w.windup))
      if (fight) return line()
      return
    }
  }
  if (flash && fleeing && (d < 7 || unsafe(hero))) {
    // Prefer a shield jump and save Flash if it already put us out of melee reach.
    if (hero.type === 6 && (hero._dash || hero._windup || (ready(3) && !hero.recast[3]) ||
        (hero.shield && d > 4 && !unsafe(hero)))) return
    const dest = toward(hero, { x: hero.x + movement.x, y: hero.y + movement.y }, skillFor(hero, flash).range)
    if (!blocked(dest.x, dest.y, hero.r) && !unsafe(dest)) return cast(flash, dest)
  }

  if (hero.type === 5 || hero.type === 6 || hero.type === 7 || hero.type === 8 || hero.type === 9) return
  if (hero.type === 4) {
    const ally = best(allies.filter(a => distance(hero, a) < e.range), health)
    if (ready(1) && health(ally) < 0.8) return cast(1, ally)
    if (ready(2) && ((fight && d < ult.radius) || (health(ally) < 0.54 && distance(hero, ally) < ult.radius)))
      return cast(2)
    if (ready(3) && (fleeing || (fight && health(ally) < 0.87))) return cast(3, ally)
  }
  if (fleeing && d < 10 && (hero.type === 0 || hero.type === 3) && ready(0)) return dashAway(0)
  if (hero.type === 1 && ready(1) && ((fleeing && d < 8) || (fight && d <= e.radius + 0.45))) return dashAway(1)
  if (hero.type === 2 && ready(3) && fight && (d < w.radius + 0.5 || (fleeing && d < 7))) return cast(3)
  if (hero.type === 3 && ready(1) && fight && d < 7) return cast(1)
  if (!target || structure(target)) return
  if (!fight && hero.mana < hero.maxMana * 0.35) return

  const reach = hero.range + target.r
  if (hero.difficulty !== easy && !fleeing && flash && target.kind === 'hero' && health(target) < 0.19 && health(hero) > 0.45 &&
      d > reach + 1.2 && d < reach + skillFor(hero, flash).range - 0.25) {
    const dest = toward(hero, target, d - reach + 0.25)
    if (!blocked(dest.x, dest.y, hero.r) && !unsafe(dest)) return cast(flash, dest)
  }

  if (hero.type === 0) {
    if (ready(2) && fight && d <= ult.range && (health(target) < 0.64 || fleeing))
      return cast(2, aim(sim, hero, target, 0.27))
    if (ready(1) && d <= e.radius + target.r) return cast(1)
    if (ready(3) && d <= w.range && (fight || target.kind === 'monster'))
      return cast(3, aim(sim, hero, target, 0.22))
  }
  if (hero.type === 0 || hero.type === 3) {
    if (hero.type === 3 && ready(3) && d <= w.radius && !target.stun) return cast(3)
    if (fleeing) return
    if (hero.type === 3 && ready(2) && fight && d <= ult.range + 1 && !unsafe(target)) return cast(2, target)
    if (ready(0) && d > 2 && d <= q.range + target.r && !unsafe(toward(hero, target, q.range)))
      return cast(0, target)
    return
  }
  if (hero.type === 2 && ready(1) && fight && d < e.range && !target.stun) return cast(1, target)
  if (hero.type !== 4 && ready(2) && fight && d <= ult.range)
    return cast(2, aim(sim, hero, target, 0.32))
  if (hero.type === 1 && ready(3) && fight && d <= w.range)
    return cast(3, aim(sim, hero, target, 0.5))
  if (ready(0) && d <= q.range + target.r)
    return cast(0, aim(sim, hero, target, hero.type === 2 ? 0.3 : 0.15))
}

// Only rank visible targets. A finish or a teammate's focus takes priority
// only when we can attack from here, so it never encourages a tower dive.
function targetCost(hero, unit, allies) {
  if (unit.untargetable) return Infinity
  const d = distance(hero, unit)
  if (hero.difficulty === easy) return d
  const champion = unit.kind === 'hero'
  if (hero.difficulty === hell && d <= hero.range + unit.r) {
    if (unit.hp + unit.shield <= physicalHit(hero, unit, hero.atk)) return health(unit) - 3
    if (champion && allies.some(a => a !== hero && a.target === unit.id)) return health(unit) - 2
  }
  return d + (champion ? 5 : 1) * health(unit)
}

// A remote body stays planted. Return control instead of sending its puppet on a lane assignment.
function puppetOrder(sim, hero, friends, enemies, buildings, kegs, unsafe, ping) {
  const p = sim.byId.get(hero.puppetId)
  if (p.untargetable || p.airborne || p.stun || p._castLock || p._windup || p._dash || p._kiteFlight) return idle
  const cast = (skill, at = p) => ({ ...idle, cast: { skill, x: at.x - p.x, y: at.y - p.y } })
  const back = p.type === 9 ? cast(0) : { ...idle, mask: null }
  const retreat = ping?.kind === 'retreat' && ping.until > sim.time && distance(hero, ping) < 23
  if (retreat || hero.stun || health(hero) < 0.32 || health(p) < 0.3 || p.leash || unsafe(hero) || unsafe(p))
    return back
  const foes = enemies.filter(u => u.kind === 'hero' && !u.untargetable &&
    distance(p, u) < 8 && distance(hero, u) < heroes[9].skills[0].tether && !unsafe(u))
  const target = best(foes, u => distance(p, u) + health(u))
  if (!target) return back
  if (p._swing && sim.visible(hero.team, p._swing.target)) return { ...idle, attack: true, target: p._swing.target.id }
  const d = distance(p, target)
  if (p.type === 9) {
    const [, bind, dash] = heroes[9].puppetSkills
    const close = d <= bind.radius + target.r
    if (p.binding) {
      // Wait for the first pulse. Bring the caster in only for a safe, close follow-up.
      if (p.binding > bind.recast.duration - 0.35) return idle
      if (close && foes.length === 1 && health(hero) > 0.55 && canCast(p, 3) &&
          canCast(hero, 3) && !unsafe(dollPull(hero, p))) return cast(3)
      if (canCast(p, 2)) return cast(2)
      return p.binding > 0.3 ? idle : back
    }
    if (hero.shards >= heroes[9].passive.cost && !p.recast[1] && health(p) > 0.7 &&
        target.type !== 9 && target.owner == null && health(target) > 0.4) return { ...idle, mask: target.id }
    if (close && canCast(p, 1)) return cast(1)
    if (!close && !p.root && canCast(p, 2) && d <= dash.range + target.r) return cast(2, target)
    if (!canCast(p, 1) && (p.attackCd || d > p.range + target.r)) return back
  } else {
    // Copied kits use the same targeting and aim rules, without summoner spells or trinkets.
    p._brain ??= {}
    const allies = friends.filter(u => u.kind === 'hero')
    const skill = ability(sim, p, target, allies, false, idle, unsafe)
    p._brain.lastSeen = { id: target.id, x: target.x, y: target.y, time: sim.time }
    if (skill) return { ...idle, cast: skill }
    if (p.type === 5) {
      const action = lanternOrder(sim, p, target, enemies, kegs)
      if (action) return { ...idle, ...action }
    }
    if (p.type === 6) {
      const action = tideOrder(sim, p, target, friends, foes, false, idle, unsafe)
      if (action) return { ...idle, ...action }
    }
  }
  if (d <= p.range + target.r) return { ...idle, attack: true, target: target.id }
  return { ...walk(p, target, buildings), attack: false }
}

export function think(sim, hero) {
  if (sim.winner !== null || hero.hp <= 0 || hero.recall > 0 || hero.untargetable || hero._kiteFlight) return idle
  if (hero.stun > 0 && hero.puppetId == null) {
    if (hero.backlash) return idle
    if (hero.type === 9 && canCast(hero, 2)) {
      const home = map.spawns[hero.team]
      return { ...idle, cast: { skill: 2, x: home.x - hero.x, y: home.y - hero.y } }
    }
    if (hero.type === 5 && canCast(hero, 3)) return { ...idle, cast: { skill: 3, x: 0, y: 0 } }
    for (let slot = 4; slot <= 5; slot++) {
      if (!hero.cd[slot] && skillFor(hero, slot).spell === 'cleanse') return { ...idle, cast: { skill: slot, x: 0, y: 0 } }
    }
    return idle
  }
  const brain = (hero._brain ??= { recover: false, retreatUntil: 0 })
  const friends = [],
    enemies = [],
    kegs = [],
    monsters = [],
    buildings = []
  for (const u of sim.units) {
    if (u.hp <= 0 || u.dummy) continue
    if (u.kind === 'keg') {
      if (u.owner === (hero.puppetId ?? hero.id) || (u.team !== hero.team && sim.visible(hero.team, u))) kegs.push(u)
    } else if (structure(u)) buildings.push(u)
    else if (u.team === hero.team) friends.push(u)
    else if (sim.visible(hero.team, u)) (u.kind === 'monster' ? monsters : enemies).push(u)
  }
  const info = scout(sim, hero, monsters)
  const spawn = map.spawns[hero.team]
  const local = (u) => distance(hero, u)
  const hostile = buildings.filter((u) => u.team !== hero.team)
  const unsafe = (p) =>
    distance(p, map.spawns[1 - hero.team]) <= map.fountainRadius ||
    hostile.some(
      (t) =>
        t.kind === 'tower' && distance(t, p) < t.range + hero.r + 0.5 &&
        (t.locked ||
          t.target === hero.id || (hero.puppetId != null && t.target === hero.puppetId) ||
          !friends.some((u) => u.kind === 'minion' && distance(t, u) <= t.range + u.r)),
    )
  if (hero.puppetId != null) return puppetOrder(sim, hero, friends, enemies, buildings, kegs, unsafe, info.ping)
  const allies = friends.filter((u) => u.kind === 'hero' && local(u) < 12)
  const threats = enemies.filter((u) => u.kind === 'hero' && local(u) < 12)
  const cost = (u) => targetCost(hero, u, allies)
  const enemy = best(threats, cost)
  const outmatched = enemy && (enemy.level > hero.level + 1 || threats.length > allies.length)
  const cover = best(
    buildings.filter((t) => t.team === hero.team && local(t) < 12),
    local,
  )
  const defending = cover && enemies.some((u) => local(u) < 12)
  const mana = heroes[hero.type].energy ? 1 : hero.mana / hero.maxMana
  const affordable = nextPurchase(hero) != null
  const upgrade = hero.type === 5 && hero.silver >= upgradeCost ? [1, 0, 2].find(i => !hero.upgrades[i]) : undefined
  if (upgrade !== undefined && local(spawn) <= map.fountainRadius) return { ...idle, upgrade }
  if (health(hero) < 0.25 && !defending) brain.recover = true
  if (health(hero) > 0.93 || defending) brain.recover = false
  if (local(spawn) <= map.fountainRadius && (health(hero) < 0.93 || mana < 0.88 || affordable) && !defending) return idle

  const order = assignment(sim, hero, friends, buildings, enemies, info)
  // Finish a nearby wave or objective before returning to the shop. Recall also doubles
  // as a faster route home when the enemy reaches the core on the opposite side of the map.
  const quiet = !enemies.some(u => local(u) < 13) &&
    !monsters.some(u => u.target === hero.id) && !unsafe(hero)
  if (quiet && local(spawn) > 14) {
    const shop = upgrade !== undefined || (affordable && hero.gold >= 1100)
    const pushing = hostile.some(t => !t.locked && local(t) < 21)
    const emergency = baseDefense(order) && local(order) > 40
    if (emergency || brain.recover || (!pushing && !epic(order.kind) && (shop || mana < 0.19)))
      return { ...idle, recall: true }
  }

  if (unsafe(hero) || (outmatched && !defending && health(hero) < 0.84)) brain.retreatUntil = sim.time + 1.1
  if (
    info.ping?.kind === 'retreat' &&
    info.ping.until > sim.time &&
    local(info.ping) < 23 &&
    !(cover && baseDefense(cover))
  )
    brain.retreatUntil = info.ping.until
  const fleeing = brain.recover || brain.retreatUntil > sim.time
  // Fast decisions can otherwise cancel a basic attack just before its release.
  if ((hero.difficulty === hell || hero.type === 6 || hero.type === 7 || hero.type === 8 || hero.type === 9) && !fleeing && hero._swing &&
      !hero._swing.target.untargetable && sim.visible(hero.team, hero._swing.target))
    return { ...idle, attack: true, target: hero._swing.target.id }
  const canReach = (u) => local(u) <= hero.range + u.r || !unsafe(toward(u, hero, hero.range + u.r - 0.7))
  const tower = best(
    hostile.filter((t) => !t.locked && local(t) < 13 && canReach(t)),
    local,
  )
  const wave = best(
    enemies.filter((u) => u.kind === 'minion' && local(u) < 10 && canReach(u)),
    cost,
  )
  const monster = best(
    monsters.filter((m) => (distance(m.home, order) < 8 || m.target === hero.id) && local(m) < 14),
    local,
  )
  const duel = enemy && canReach(enemy) ? enemy : null
  const breakSiege = cover && wave && distance(wave, cover) < cover.range + 2
  // A nearby steal takes precedence even when the hero was rotating to the other pit.
  const secure = best(
    monsters.filter((m) => epic(m.type) && health(m) < 0.23 && local(m) < hero.range + 4),
    local,
  )
  const target = breakSiege ? wave : tower || secure || duel || monster || wave
  // A defender behind the core can be outside attack range even at its rim.
  // Aim for the besieger so collision steering takes the defender around it.
  let goal = order.kind === 'core' ? best(enemies, u => distance(u, order)) : order
  let attack = false
  if (fleeing) {
    goal = spawn
    attack = !!enemy && local(enemy) <= hero.range + enemy.r
  } else if (target) {
    const reach = hero.range + target.r
    const d = local(target)
    const rangedDuel = hero.difficulty !== easy && target.kind === 'hero' && heroes[hero.type].projectileSpeed
    const keep = rangedDuel && (hero.difficulty === hell
      ? target.range < hero.range && d < reach - 0.4
      : target.range < 4 && d < reach - 1.3)
    goal = keep ? toward(target, hero, reach) : d > reach ? toward(target, hero, reach - 0.8) : hero
    // Close the gap during melee attack recovery before a fleeing opponent leaves reach.
    if (hero.difficulty === hell && target.kind === 'hero' && hero.range < 4 && hero.attackCd && d <= reach)
      goal = toward(target, hero, hero.r + target.r)
    // Enter the den rather than dragging an epic beyond its leash and resetting its health.
    if (epic(target.type) && local(target.home) > 7) goal = target.home
    // Ranged heroes reposition between attacks, retaining enough reach to finish the shot.
    if (goal === hero && rangedDuel && hero.attackCd > 0.35) {
      const side = (Math.floor(sim.time / 1.2) + hero.id) % 2 ? 1 : -1
      const dodge = toward(hero, {
        x: hero.x + (hero.y - target.y) * side,
        y: hero.y + (target.x - hero.x) * side
      }, 1.7)
      if (clearLine(hero, dodge, hero.r)) goal = dodge
    }
    if (blocked(goal.x, goal.y)) goal = keep ? spawn : target
    if (unsafe(goal)) goal = hero
    attack = d <= reach
  }
  const motion = walk(hero, goal, buildings)
  const focus = fleeing ? enemy : target
  const input = {
    ...motion,
    attack,
    target: attack ? focus.id : null,
    priority: focus && structure(focus) ? 'tower' : focus?.kind === 'hero' ? 'hero' : 'minion',
  }
  const aimAt = fleeing ? enemy : (breakSiege && enemy) || target || enemy
  const skill = ability(sim, hero, aimAt, allies, fleeing, motion, unsafe)
  // A held attack would cut a retreating swap short before the next decision.
  if (hero.type === 8 && skill?.skill === 1) return { ...idle, cast: skill }
  if (!skill && kegs.length) {
    const swing = hero._swing?.target
    if (swing?.kind === 'keg') return { ...idle, attack: true, target: swing.id }
    const deny = !hero.attackCd && !hero._castLock && kegs.find(k =>
      k.team !== hero.team && k.hp === 1 && local(k) <= hero.range + k.r)
    if (deny) return { ...idle, attack: true, target: deny.id }
  }
  if (!skill && hero.type === 5) {
    const action = lanternOrder(sim, hero, aimAt, enemies, kegs)
    if (action) Object.assign(input, action)
  }
  if (!skill && hero.type === 6) {
    const action = tideOrder(sim, hero, aimAt, friends, threats, fleeing, motion, unsafe)
    if (action) Object.assign(input, action)
  }
  // A held approach would walk through the intended Q landing before W.
  if ((hero.type === 7 || hero.type === 8 || hero.type === 9) && !fleeing && (hero._castLock || skill?.skill < 4))
    input.x = input.y = 0
  if (hero.type === 7 && !fleeing) {
    // Finish charging on a nearby minion while the champion is outside melee reach.
    if (!skill && !hero._castLock && !hero.attackCd && !attack && duel && target === duel &&
        hero.stars === starLimit - 1 && canCast(hero, 2) && local(duel) <= heroes[7].skills[2].range + duel.r &&
        wave && local(wave) <= hero.range + wave.r) return { ...idle, attack: true, target: wave.id }
  }
  if (aimAt) brain.lastSeen = { id: aimAt.id, x: aimAt.x, y: aimAt.y, time: sim.time }
  if (skill) input.cast = skill
  if (quiet && !fleeing && !target && !input.cast && !hero.attackCd && hero.trinket === 'ward' && !hero.wardCd) {
    const spot = watchPoints.find(
      (p) => local(p) <= ward.range && (p.x - hero.x) * motion.x + (p.y - hero.y) * motion.y > 0 &&
        !sim.heroes.some((h) => h.team === hero.team && h.ward && distance(p, h.ward) < ward.radius),
    )
    if (spot) input.ward = spot
  }
  return input
}
