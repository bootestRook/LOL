import { scale } from './skill-values.js'

// Per hit or pulse. Apply the caster's stats once, then resolve each target's defenses.
export const basicValues = [
  { // 霁锋
    p: { damage: scale(0, 0, 'atk', 0.35), heal: scale(10, 0, 'atk', 0.2) },
    Q: { damage: scale(65, 35, 'bonusAtk', 0.95) },
    W: { damage: scale(45, 20, 'bonusAtk', 0.5) },
    E: { damage: scale(60, 30, 'bonusAtk', 0.7), shield: scale(60, 25, 'bonusAtk', 0.75) },
    R: { damage: scale(145, 105, 'bonusAtk', 1.35) },
  },
  { // 绯羽
    p: { damage: scale(0, 0, 'atk', 0.4) },
    Q: { damage: scale(25, 30, 'atk', 1.1) },
    W: { damage: scale(75, 40, 'bonusAtk', 0.8) },
    E: { damage: scale(55, 25, 'bonusAtk', 0.55) },
    R: { damage: scale(35, 25, 'atk', 0.4) },
  },
  { // 望舒
    p: {},
    Q: { damage: scale(75, 45, 'ap', 0.8) },
    W: { damage: scale(45, 25, 'ap', 0.35), shield: scale(60, 30, 'ap', 0.5) },
    E: { damage: scale(70, 35, 'ap', 0.6) },
    R: { damage: scale(180, 110, 'ap', 0.85) },
  },
  { // 玄岳
    p: { shield: scale(0, 0, 'maxHp', 0.03) },
    Q: { damage: scale(75, 40, 'ap', 0.5) },
    W: { damage: scale(60, 30, 'bonusHp', 0.07), heal: scale(12, 6, 'maxHp', 0.0125) },
    E: { shield: scale(20, 20, 'maxHp', 0.05) },
    R: { damage: { ...scale(140, 90, 'ap', 0.6), maxHp: 0.03 } },
  },
  { // 青萝
    p: { heal: scale(15, 0, 'ap', 0.15) },
    Q: { damage: scale(65, 30, 'ap', 0.5) },
    W: { shield: scale(60, 25, 'ap', 0.35) },
    E: { heal: scale(50, 25, 'ap', 0.35), damage: scale(50, 25, 'ap', 0.35) },
    R: { heal: scale(40, 25, 'ap', 0.2), damage: scale(25, 15, 'ap', 0.1) },
  },
]
