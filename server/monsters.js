import { movementSpeed } from '../shared/data.js'
import { growthAt } from '../shared/hero-stats.js'

// One unit represents a whole camp. Values start at the camp's minimum
// level. Reach is measured from its edge in game units, intervals in seconds.
export const camps = {
  small: {
    spawn: 0, respawn: 45, minLevel: 1, r: 0.7, reach: 125, speed: 385, interval: 1.2,
    hp: 820, atk: 54, armor: 16, mr: 16, gold: 76, xp: 105,
    growth: { hp: 104, atk: 3, armor: 1, mr: 1, gold: 1 },
  },
  red: {
    spawn: 0, respawn: 65, minLevel: 1, r: 1.1, reach: 160, speed: 345, interval: 1.4,
    hp: 1280, atk: 83, armor: 26, mr: 18, gold: 96, xp: 95,
    growth: { hp: 162, atk: 5, armor: 1.5, mr: 1, gold: 1.5 },
  },
  blue: {
    spawn: 0, respawn: 65, minLevel: 1, r: 1.1, reach: 180, speed: 325, interval: 1.65,
    hp: 1320, atk: 89, armor: 18, mr: 26, gold: 96, xp: 95,
    growth: { hp: 167, atk: 5.5, armor: 1, mr: 1.5, gold: 1.5 },
  },
  dragon: {
    spawn: 75, respawn: 100, minLevel: 4, r: 2, reach: 350, speed: 300, interval: 1.6,
    hp: 3300, atk: 89, armor: 44, mr: 37, gold: 48, xp: 160,
    growth: { hp: 345, atk: 8, armor: 5.5, mr: 3, gold: 2, xp: 16 },
  },
  titan: {
    spawn: 140, respawn: 135, minLevel: 6, r: 2, reach: 275, speed: 255, interval: 1.4,
    hp: 5400, atk: 115, armor: 62, mr: 46, gold: 80, xp: 140,
    growth: { hp: 640, atk: 13, armor: 6.75, mr: 3.5, gold: 4, xp: 17 },
  },
}

const campXpScale = [1, 1, 1.25, 1.3, 1.35, 1.4, 1.45, 1.5]

// Sample the lobby level once per spawn. A fight cannot change the stats
// or rewards of the monster already in it, even when a champion levels up.
export function monsterStats(type, averageLevel) {
  const def = camps[type]
  const level = Math.max(def.minLevel, Math.round(averageLevel))
  const growth = growthAt(level) - growthAt(def.minLevel)
  const stat = key => Math.round(def[key] + growth * def.growth[key])
  return {
    level,
    hp: stat('hp'),
    atk: stat('atk'),
    armor: stat('armor'),
    mr: stat('mr'),
    interval: def.interval,
    speed: movementSpeed(def.speed),
    r: def.r,
    range: def.r + def.reach / 125,
    gold: stat('gold'),
    xp: def.growth.xp ? stat('xp') : def.xp * campXpScale[Math.min(level, campXpScale.length) - 1],
  }
}
