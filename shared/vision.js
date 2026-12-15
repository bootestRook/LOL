import { blocked } from './map.js'
import { destination } from './aim.js'

export const trinkets = {
  ward: {
    name: '观星灯', mode: 'circle', level: 1, range: 625 / 125, radius: 900 / 125,
    duration: 90, cooldown: 210, endCooldown: 90, maxCharges: 2, lock: 1.25,
    desc: '每 210–90 秒充能一次，最多 2 层。在 5 米内布下隐形灯，照亮周围 7.2 米，持续 90–120 秒。与辅助装备合计最多放置 3 盏。沧律可用借渡跳向它。',
  },
  sweep: {
    name: '破隐铃', mode: 'self', level: 1, range: 0, radius: 750 / 125,
    duration: 8, cooldown: 160, endCooldown: 100, maxCharges: 2, lock: 5,
    desc: '每 160–100 秒充能一次，最多 2 层。随身扫描 8 秒，探测周围 4.8–6 米内的敌人，显露并暂时封锁敌方隐形灯。普攻可拆除显形的灯。',
  },
  far: {
    name: '远照镜', mode: 'circle', level: 9, range: 4000 / 125, radius: 800 / 125, sight: 500 / 125,
    duration: 2, cooldown: 198, endCooldown: 99, maxCharges: 1, lock: 0,
    desc: '9 级解锁，冷却 198–99 秒。在 32 米内照亮半径 6.4 米的区域 2 秒，并留下视野半径 4 米的可见灯。首次探到敌方英雄时，视野扩至 6.4 米，3 秒后灯消失。',
  },
}
export const { ward } = trinkets

export const sweepRadius = (level) => (600 + 150 * (Math.min(level, 18) - 1) / 17) / 125

export function farLocation(me, point) {
  return destination(me, trinkets.far, point.x - me.x, point.y - me.y)
}

// A basic attack from brush opens sight around the release point, not the moving attacker.
export const brushReveal = { radius: 2.4, duration: 2 }

// A ward may cross a thin ridge. If the endpoint itself is solid, move it
// back along the aim line until it reaches a clear patch of ground.
export function wardLocation(me, point, range = ward.range) {
  const dx = point.x - me.x
  const dy = point.y - me.y
  const distance = Math.hypot(dx, dy)
  for (let d = Math.min(distance, range); d > 0; d -= 0.1) {
    const x = me.x + (dx / distance) * d
    const y = me.y + (dy / distance) * d
    if (!blocked(x, y)) return { x, y }
  }
  return { x: me.x, y: me.y }
}

// Ground-plane distance used by the server and both fog renderers.
export function visionRadius(unit) {
  if (unit.kind === 'hero' && unit.owner != null) return 9
  return unit.kind === 'hero' ? 15 : unit.kind === 'minion' ? 9 : 11
}
