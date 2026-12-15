export const effectBase = (spec, rank) => spec.base + spec.growth * (rank - 1)
export const effectRatio = (spec, rank) => spec.ratio + (spec.ratioGrowth || 0) * (rank - 1)

// Combat keeps the unrounded value until the hit resolves. The HUD rounds only for display.
export function effectValue(h, spec, rank = 1) {
  let stat = 0
  switch (spec.stat) {
    case 'bonusAtk': stat = h.atk - h.baseAtk; break
    case 'bonusHp': stat = h.maxHp - h.baseHp; break
    default: if (spec.stat) stat = h[spec.stat]
  }
  let value = effectBase(spec, rank) + effectRatio(spec, rank) * stat
  if (spec.levelGrowth) value += spec.levelGrowth * (h.level - 1) / 17
  if (spec.missingHp) value += spec.missingHp * (h.maxHp - h.hp)
  if (spec.maxHp) value += spec.maxHp * h.maxHp
  return value
}

export const scale = (base, growth, stat, ratio = 0) => ({ base, growth, stat, ratio })
export function smiteValue(h) {
  if (h.jungleDone) return scale(1400, 0)
  if (h.jungleTreats >= 15) return scale(1000, 0)
  return h.items.some(id => id >= 1101 && id <= 1103) ? scale(600, 0) : scale(420, 0, 'level', 30)
}
export const artisan = {
  p: { damage: { ...scale(45, 0, 'bonusAtk', 0.85), levelGrowth: 187 } },
  Q: { damage: scale(10, 30, 'atk', 1) },
  W: { heal: { ...scale(50, 25, 'ap', 0.75), missingHp: 0.13 } },
  E: { damage: scale(70, 20, 'bonusAtk', 0.1) },
  R: { damage: scale(35, 25, 'ap', 0.1) },
}
export const tideEnergy = h => h.level < 7 ? 20 : h.level < 13 ? 30 : 40
export const tideVamp = rank => 6 + 4 * rank
export const tideSlow = rank => 25 + 10 * rank
export const tide = {
  p: {},
  Q: { damage: scale(60, 30, 'bonusAtk', 0.9) },
  W: { shield: scale(65, 40, 'ap', 0.7) },
  E: { damage: scale(35, 25, 'atk', 0.9) },
  R: { damage: scale(155, 190, 'bonusAtk', 1.95) },
}
export const stars = {
  p: { attack: scale(11, 0, 'level', 1) },
  Q: { damage: scale(50, 20, 'bonusAtk', 0.6) },
  W: {
    damage: scale(35, 15, 'bonusAtk', 0.3),
    rim: scale(65, 25, 'bonusAtk', 0.55),
    guard: scale(75, 25, 'bonusHp', 0.08),
  },
  E: { damage: scale(30, 20, 'bonusAtk', 0.5) },
  R: { damage: scale(40, 20, 'bonusAtk', 0.35) },
}
export const kite = {
  p: { damage: { ...scale(14, 0), levelGrowth: 17 } },
  Q: { damage: scale(36, 12, 'bonusAtk', 0.39), bonus: scale(10, 3, 'bonusAtk', 0.1) },
  W: { damage: scale(39, 13, 'bonusAtk', 0.37), heal: scale(18, 6, 'bonusHp', 0.02) },
  E: {},
  R: { damage: scale(7, 5), heal: scale(4, 2, 'bonusHp', 0.003) },
}
export const silk = {
  p: { heal: { ...scale(12, 0, 'bonusHp', 0.01), levelGrowth: 24 } },
  Q: { damage: scale(60, 15, 'bonusAtk', 0.45) },
  W: { damage: scale(60, 30, 'bonusAtk', 0.65), repeat: 0.25 },
  E: { damage: scale(55, 25, 'bonusAtk', 0.5), missing: 0.08 },
  R: {},
}
export const doll = {
  Q: { damage: scale(40, 15, 'bonusAtk', 0.35), shield: scale(75, 25, 'ownerBonusHp', 0.06) },
  W: { damage: scale(45, 15, 'bonusAtk', 0.35) },
  E: { damage: scale(45, 15, 'bonusAtk', 0.35), pulse: scale(15, 5, 'bonusAtk', 0.12) },
  R: { damage: scale(60, 40, 'bonusAtk', 0.45) },
}
export const summonerValues = {
  heal: { heal: scale(85, 0, 'level', 14) },
  barrier: { shield: scale(130, 0, 'level', 20) },
  ignite: { damage: scale(12, 0, 'level', 4) },
}
