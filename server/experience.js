import { distSq } from '../shared/aim.js'
import { summoners } from '../shared/data.js'

export const maxLevel = 18
export const xpFor = (level) => level === maxLevel ? 0 : 180 + 100 * level
const progress = (hero) => hero.level + (hero.nextXp ? hero.xp / hero.nextXp : 0)
const averageLevel = (heroes) => heroes.reduce((sum, h) => sum + progress(h), 0) / heroes.length

// Summoner's Rift 26.1. Distances use the map's 125 units per metre.
const minionXp = { melee: 62, ranged: 31, cannon: 75, super: 75 }

export function shareMinionXp(sim, source, minion) {
  const recipients = sim.heroes.filter((h) =>
    h.team === source.team && (h === source || (h.hp && distSq(h, minion) <= 12 ** 2)))
  const base = minionXp[minion.type]
  // Divide the full 130% pool once so two players receive e.g. 40.3 each.
  const share = recipients.length > 1 ? base * 13 / (10 * recipients.length) : base
  // A first boosted clear takes the place of buying a jungle companion.
  // Capture the average before distributing XP so seat order cannot affect it.
  const average = sim.time < 1200 && recipients.some(h => h._clearedCamp) ? averageLevel(sim.heroes) : null
  for (const h of recipients) {
    const gap = minion.level - progress(h)
    let bonus = 0
    if (minion.level >= 6 && gap > 1) bonus = Math.min(gap, 6) * (gap < 2 ? 0.2 : 0.4)
    const rate = average !== null && h._clearedCamp && average - progress(h) < 1.5
      ? 0.3 + 0.7 * sim.time / 1200 : 1
    sim.gainXp(h, share * (1 + bonus) * rate)
  }
}

// Solo bounties by victim level (13.4). From level 10 on, each step adds 50.
const killXp = [0, 42, 114, 144, 174, 204, 234, 308, 392, 486, 590, 640, 690, 740, 790, 840, 890, 940, 990]

export function shareKillXp(sim, team, victim, attackers) {
  const recipients = sim.heroes.filter((h) => h.team === team && (
    attackers.some(([id]) => id === h.id) ||
    ((h.hp || sim.time - h._diedAt <= 10 + 1e-7) && distSq(h, victim) <= 12.8 ** 2)
  ))
  const level = victim.level
  const rate = recipients.length === 1 ? 1 : level <= 6 ? 0.666 : level <= 8 ? 0.82 : 0.9
  for (const h of recipients) {
    const gap = progress(victim) - progress(h)
    const adjustment = Math.sign(gap) * Math.max(0, Math.abs(gap) - 1) * 0.2
    sim.gainXp(h, killXp[level] * rate / recipients.length * Math.max(0.4, 1 + adjustment))
  }
}

const campScale = [1, 1, 1.25, 1.3, 1.35, 1.4, 1.45, 1.5]

export function shareMonsterXp(sim, source, monster) {
  if (monster.type === 'titan') {
    // This map's team objective spawns much earlier and more often than Baron.
    for (const h of sim.heroes) if (h.team === source.team) sim.gainXp(h, 140)
    return
  }
  if (monster.type === 'dragon') {
    const nearby = sim.heroes.filter((h) => h.team === source.team && h.hp && distSq(h, monster) <= 16 ** 2)
    const bounty = 160 + 20 * Math.max(0, monster.level - 6)
    for (const h of nearby) sim.gainXp(h, bounty / nearby.length)
    return
  }
  if (source.kind !== 'hero') return
  // A single monster represents a whole camp. The jungle role or Smite
  // supplies the companion's XP bonuses without requiring a pet item.
  const base = monster.type === 'small' ? 105 : 95
  let xp = base * campScale[Math.min(monster.level, 8) - 1]
  if (source.lane === 1 || source.spells.some((i) => summoners[i].spell === 'smite')) {
    xp += source._clearedCamp ? 80 : 230
    source._clearedCamp = true
    const gap = averageLevel(sim.heroes) - progress(source)
    if (gap > 1.1) xp += 50 * Math.round(gap)
  }
  sim.gainXp(source, xp)
}
