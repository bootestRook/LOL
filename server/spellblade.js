import { heroes } from '../shared/data.js'
import { inside, mobile } from '../shared/aim.js'

const blades = [3057, 3078, 3508, 3100, 2510, 6662, 3877]
export const spellblade = h => h.items.find(id => blades.includes(id))

export function primeSpellblade(h, now) {
  if (h.spellblade && !(h._bladeReady > now)) h._bladeUntil = now + 10
}

// Reserve the proc at release. Only physical damage can be stored in a lantern.
export function consumeSpellblade(h, now, ctx) {
  if (!(h._bladeUntil > now) || !h.spellblade) return 0
  h._bladeUntil = 0
  h._bladeReady = now + 1.5
  ctx.spellblade = h.spellblade
  switch (h.spellblade) {
    case 3078: return 2 * h.baseAtk
    case 6662: return 1.5 * h.baseAtk
    case 3508: return ctx.refundBase = 1.25 * h.baseAtk + 50 * h.crit
    case 2510:
      ctx.doubleHit = true
      ctx.recovery = 0.1 * h.ap + 0.03 * (h.maxHp - h.baseHp)
      ctx.bonusMagic = 0.75 * h.baseAtk + 0.1 * h.ap
      return 0
    case 3100:
      ctx.bonusMagic = 0.75 * h.baseAtk + 0.45 * h.ap
      return 0
    default: return h.baseAtk
  }
}

export function landSpellblade(sim, h, t, ctx) {
  const ranged = heroes[h.type].projectileSpeed
  if (ctx.bonusMagic) sim.itemDamage(h, t, ctx.bonusMagic, 'magic')
  if (ctx.recovery) sim.heal(h, h, ctx.recovery)
  if (ctx.refundBase && !heroes[h.type].energy) h.mana = Math.min(h.maxMana, h.mana + ctx.refundBase / 2)
  if (ctx.spellblade === 3877 && t.kind === 'hero') {
    t.gear.bloodAmp = ranged ? 0.05 : 0.08
    t.gear.bloodUntil = sim.time + 4
  }
  if (ctx.spellblade === 6662) {
    const center = { x: t.x, y: t.y }
    function freeze() {
      for (const u of sim.units) {
        if (u.hp && mobile(u) && h.team !== u.team && inside(u, center, 300 / 125))
          sim.slow(u, ranged ? 0.125 : 0.25, 0.25, h)
      }
    }
    freeze()
    for (let i = 1; i < 8; i++) sim.after(i / 4, freeze)
  }
}
