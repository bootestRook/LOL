import { distSq } from '../shared/aim.js'
import { effectValue, summonerValues } from '../shared/skill-values.js'
import { smiteDamage } from './items/quests.js'

const strike = (sim, hero, target, amount) =>
  sim.damage(hero, target, amount, true, 0, { kind: 'summoner', type: 'true' })

// Flash moves through the ordinary blink path in cast(). All other summoner
// effects are independent of the hero's learned abilities and cast recovery.
export function applySummoner(sim, hero, spell, target) {
  switch (spell) {
    case 'heal': {
      const restore = (unit) => {
        sim.heal(hero, unit, effectValue(hero, summonerValues.heal.heal))
        sim.haste(unit, 0.3, 1.5)
      }
      restore(hero)
      if (target) restore(target)
      break
    }
    case 'barrier':
      sim.shield(hero, effectValue(hero, summonerValues.barrier.shield), 2.5, hero)
      break
    case 'ghost':
      hero.buffs.ghost = 8
      sim.haste(hero, 0.35, 8)
      break
    case 'ignite': {
      // A new application replaces the previous burn. Cleansing it or dying
      // invalidates any remaining ticks, even if the target is ignited again.
      const tick = effectValue(hero, summonerValues.ignite.damage)
      target.buffs.ignite = 5
      const burn = () => {
        if (target._burn === burn && target.buffs.ignite) strike(sim, hero, target, tick)
      }
      target._burn = burn
      sim.callForHelp(target, hero)
      burn()
      for (let i = 1; i < 5; ++i) sim.after(i, burn)
      break
    }
    case 'exhaust':
      target.buffs.exhaust = 3
      sim.slow(target, 0.35, 3, hero)
      break
    case 'smite': {
      if (target.kind === 'hero') {
        strike(sim, hero, target, 40)
        sim.slow(target, 0.2, 2, hero)
        break
      }
      const damage = smiteDamage(hero)
      strike(sim, hero, target, damage)
      if (damage === 1400) {
        for (const u of sim.units) {
          if (u !== target && u.kind === 'monster' && u.hp && distSq(target, u) <= 4 ** 2)
            strike(sim, hero, u, damage)
        }
      }
      break
    }
    case 'cleanse':
      hero.stun = hero.root = hero._slow = hero._slowTime = hero.tideSlow = 0
      delete hero.buffs.exhaust
      delete hero.buffs.ignite
      hero.buffs.cleanse = 3
      break
  }
}
