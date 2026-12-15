// Reductions change the target's displayed defenses for everyone.
// Penetration belongs to an individual hit and cannot create negative resists.
export function resistance(t, magic) {
  const aura = t.bonusResists || 0
  const g = t.gear
  if (magic) return ((t.mr || 0) + aura - (g?.mrFlatShred || 0)) * (1 - (g?.mrShred || 0))
  return ((t.armor || 0) + aura) * (1 - (g?.armorShred || 0)) * (t.buffs?.fracture ? 0.75 : 1)
}

export function resistMultiplier(t, attacker, magic = false, penetration = 0) {
  const resist = resistance(t, magic)
  if (resist <= 0) return 2 - 100 / (100 - resist)
  const stats = attacker.gearStats
  const flat = magic ? stats?.magicPen : stats?.lethality
  const percent = magic ? stats?.magicPenPct : stats?.armorPen
  const after = Math.max(0, resist * (1 - penetration) * (1 - (percent || 0)) - (flat || 0))
  return 100 / (100 + after)
}
