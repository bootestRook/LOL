import { blocked } from './map.js'
import { destination } from './aim.js'

export const trinkets = {
  ward: {
    name: '观星灯', mode: 'circle', level: 1, range: 6, radius: 10, duration: 60, cooldown: 90,
    desc: '在 6 米内放置一盏灯，提供半径 10 米的视野。沧律可用借渡跳向它。',
  },
  sweep: {
    name: '破隐铃', mode: 'self', level: 1, range: 0, radius: 6, duration: 6, cooldown: 75,
    desc: '随身扫描，摧毁周围 6 米内的敌方观星灯。',
  },
  far: {
    name: '远照镜', mode: 'circle', level: 9, range: 32, radius: 5, duration: 4, cooldown: 100,
    desc: '照亮 32 米内指定地点周围 5 米的区域，包括草丛。',
  },
}
export const { ward } = trinkets

export function farLocation(me, point) {
  return destination(me, trinkets.far, point.x - me.x, point.y - me.y)
}

// A basic attack from brush opens sight around the release point, not the moving attacker.
export const brushReveal = { radius: 2.4, duration: 2 }

// A ward may cross a thin ridge. If the endpoint itself is solid, move it
// back along the aim line until it reaches a clear patch of ground.
export function wardLocation(me, point) {
  const dx = point.x - me.x
  const dy = point.y - me.y
  const distance = Math.hypot(dx, dy)
  for (let d = Math.min(distance, ward.range); d > 0; d -= 0.1) {
    const x = me.x + (dx / distance) * d
    const y = me.y + (dy / distance) * d
    if (!blocked(x, y)) return { x, y }
  }
  return { x: me.x, y: me.y }
}

// Ground-plane distance used by the server and both fog renderers.
export function visionRadius(unit) {
  return unit.kind === 'hero' ? 15 : unit.kind === 'minion' ? 9 : 11
}
