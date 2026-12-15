// Flash moves through the ordinary blink path in cast(). All other summoner
// effects are independent of the hero's learned abilities and cast recovery.
export function applySummoner(sim, hero, spell, target) {
  switch (spell) {
    case 'heal': {
      const restore = (unit) => {
        sim.heal(hero, unit, 85 + 14 * hero.level)
        sim.haste(unit, 0.3, 1.5)
      }
      restore(hero)
      if (target) restore(target)
      break
    }
    case 'barrier':
      sim.shield(hero, 130 + 20 * hero.level, 2.5)
      break
    case 'ghost':
      hero.buffs.ghost = 8
      sim.haste(hero, 0.35, 8)
      break
    case 'ignite': {
      // A new application replaces the previous burn. Cleansing it or dying
      // invalidates any remaining ticks, even if the target is ignited again.
      const tick = 12 + 4 * hero.level
      target.buffs.ignite = 5
      const burn = () => {
        if (target._burn === burn && target.buffs.ignite) sim.damage(hero, target, tick, true)
      }
      target._burn = burn
      sim.callForHelp(target, hero)
      burn()
      for (let i = 1; i < 5; ++i) sim.after(i, burn)
      break
    }
    case 'exhaust':
      target.buffs.exhaust = 3
      sim.slow(target, 0.35, 3)
      break
    case 'smite':
      sim.damage(hero, target, 420 + 30 * hero.level, true)
      break
    case 'cleanse':
      hero.stun = hero.root = hero._slow = hero._slowTime = hero.tideSlow = 0
      delete hero.buffs.exhaust
      delete hero.buffs.ignite
      hero.buffs.cleanse = 3
      break
  }
}
