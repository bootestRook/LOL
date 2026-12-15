import { heroes } from './data.js'

// The first level-up grants 72% of an increment. At 18 the sum is exactly 17.
export function growthAt(level) {
  const n = level - 1
  return n * (0.7025 + 0.0175 * n)
}

export function baseStats(type, level) {
  const def = heroes[type]
  const growth = growthAt(level)
  const stat = key => def[key] + def.growth[key] * growth
  return {
    hp: Math.round(stat('hp')),
    mana: Math.round(stat('mana')),
    atk: stat('atk'),
    armor: stat('armor'),
    mr: stat('mr'),
    hpRegen: stat('hpRegen'),
    manaRegen: stat('manaRegen'),
    attackSpeed: def.growth.attackSpeed * growth,
  }
}

// Level, gear and ability bonuses scale with the ratio. A slow reduces
// attacks per second, including the separate starting rate.
export function intervalFor(type, bonusSpeed, attackSlow = 0) {
  const def = heroes[type]
  const rate = 1 / def.interval + def.attackSpeedRatio * bonusSpeed
  return 1 / Math.min(3, rate * (1 - attackSlow))
}
