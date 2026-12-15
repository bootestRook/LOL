import { firstWaveAt, waveInterval, movementSpeed } from '../shared/data.js'

export const minionInterval = 0.792
const midGame = 14 * 60
const lateGame = 30 * 60

// The interval is chosen when the wave leaves. A phase change never
// cuts short an interval already in progress.
export function waveAt(wave) {
  let at = firstWaveAt
  for (let i = 1; i < wave; i++) at += at < midGame ? waveInterval : at < lateGame ? 25 : 20
  return at
}

// Health is fixed per generation, so troops never gain HP mid-fight.
export function waveStats(wave) {
  const at = waveAt(wave)
  const n = Math.floor((at - firstWaveAt) / 90)
  const early = Math.min(n, 4)
  const late = Math.max(0, n - 4)
  const speedUps = Math.min(4, Math.max(0, Math.floor(at / 300) - 1))
  return {
    at,
    speed: movementSpeed(350 + speedUps * 25),
    sideBonus: wave > 1 && at < midGame ? Math.max(0, 111 - 4.5 * (wave - 2)) : 0,
    hasCannon: at < 900 ? wave % 3 === 0 : at < 1500 ? wave % 2 === 0 : true,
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

export function laneTroops(stats, breached, lane) {
  const types = []
  const cannon = stats.hasCannon && !breached.has(lane)
  if (breached.has(lane)) {
    types.push('super')
    if (breached.size === 3) types.push('super')
  }
  types.push('melee', 'melee')
  if (!cannon || stats.at < midGame) types.push('melee')
  if (cannon) types.push('cannon')
  types.push('ranged', 'ranged')
  if (stats.at < lateGame) types.push('ranged')
  return types
}

export function updateSideSpeed(u, now) {
  const age = now - u._spawnedAt + 1e-7
  const bonus = age < 25 ? Math.max(0, u._sideBonus - 15 * Math.floor(age / 7)) : 0
  u.speed = u._baseSpeed + movementSpeed(bonus)
  if (!bonus) u._sideBonus = 0
}

export function marchMinion(sim, u, dt) {
  const path = u._path
  let goal = path?.[u._step]
  if (!goal) return
  while (u._step < path.length - 1) {
    const next = path[u._step + 1]
    const dx = u.x - goal.x, dy = u.y - goal.y
    // A displacement or chase can carry a soldier past its next waypoint.
    if (dx * dx + dy * dy > 0.2 ** 2 && dx * (next.x - goal.x) + dy * (next.y - goal.y) < 0) break
    goal = path[++u._step]
  }
  // The far guard can be outside acquisition range at the end of a side lane.
  // Approach it directly instead of circling the invulnerable core.
  if (u._step === path.length - 1 && sim.cores[1 - u.team].locked) {
    const guards = sim.structures.filter(t => t.team !== u.team && t.tier === 4 && t.hp)
    if (guards.length === 1) goal = guards[0]
  }
  const ahead = sim.byId.get(u._ahead)
  if (ahead?.hp && ahead.target === null) {
    const dx = ahead.x - u.x, dy = ahead.y - u.y
    if (dx * (goal.x - u.x) + dy * (goal.y - u.y) > 0) {
      // Compress slightly at bends and behind a slowed leader. Release the
      // column when the leader engages, so the back line can walk into range.
      const room = Math.hypot(dx, dy) - u.speed * minionInterval * 0.8
      if (room <= 0) return
      dt = Math.min(dt, room / u.speed)
    }
  }
  sim.approach(u, goal, dt)
}
