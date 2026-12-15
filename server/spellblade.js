// The bonus is added after the critical roll and can be stored in a lantern.
export function primeSpellblade(hero, now) {
  if (hero.spellblade && !(hero._bladeReady > now)) hero._bladeUntil = now + 10
}

export function consumeSpellblade(hero, now) {
  if (!(hero._bladeUntil > now)) return 0
  hero._bladeUntil = 0
  hero._bladeReady = now + 1.5
  return hero.baseAtk
}
