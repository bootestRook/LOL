import { firstWaveAt, waveInterval, movementSpeed } from '../shared/data.js'

// The 01:05 opening used the pre-2025 health progression. Each new
// generation is fixed at spawn, so troops in combat never gain HP mid-fight.
export function waveStats(wave) {
  const at = firstWaveAt + (wave - 1) * waveInterval
  const n = Math.floor((wave - 1) / 3)
  const early = Math.min(n, 4)
  const late = Math.max(0, n - 4)
  const speedUps = Math.min(4, Math.max(0, Math.floor(at / 300) - 1))
  return {
    speed: movementSpeed(325 + speedUps * 25),
    hasCannon: at < 900 ? wave % 3 === 0 : at < 1500 ? wave % 2 === 1 : true,
    melee: {
      hp: Math.min(1300, 477 + 22 * n + 0.15 * n * (n + 1) + 10.25 * late),
      atk: Math.min(80.2, 12 + 3.41 * late),
    },
    ranged: {
      hp: Math.min(485, 296 + 6 * early + 8.25 * late),
      atk: Math.min(120.5, 24.5 + 1.5 * early + 4.5 * late),
    },
    cannon: {
      hp: Math.min(10850, 912 + 62 * early + 87 * late),
      atk: 41.5 + 1.5 * n,
    },
    super: { hp: Math.min(11500, 1600 + 100 * n), atk: Math.min(1225, 230 + 5 * n) },
  }
}

export function laneTroops(hasCannon, breached, lane) {
  const types = ['melee', 'melee', 'melee']
  if (breached.has(lane)) {
    types.push('super')
    if (breached.size === 3) types.push('super')
  } else if (hasCannon) types.push('cannon')
  types.push('ranged', 'ranged', 'ranged')
  return types
}
