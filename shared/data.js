// Network IDs are stable. Display and hotkeys follow the physical keyboard layout.
export const skillKeys = ['Q', 'E', 'R', 'W', 'D', 'F']
export const skillOrder = [0, 3, 1, 2, 4, 5]
export const castBuffer = 0.15
export const starLimit = 6

// A cast starts immediately. Reserve just the contact part of the pose before
// the next hero action. Summoner spells can be used during this interval.
export function castTime(type, index, second = false) {
  if (index >= 4) return 0
  const base = heroes[type].skills[index]
  const { mode, windup, recovery } = second ? base.recast : base
  if (windup != null || recovery != null) return windup ?? recovery
  if (index === 2) return 0.2
  return mode === 'line' ? 0.15 : 0.1
}

// Movement and ability ranges share the same 125 game units per metre.
export const movementSpeed = (unitsPerSecond) => unitsPerSecond / 125
export const firstWaveAt = 15
export const waveInterval = 30

export function cooldown(hero, index) {
  if (index >= 4) return skillFor(hero, index).cd
  const skill = heroes[hero.type].skills[index]
  const rank = hero.ranks[index] || 1
  return (skill.cd - (rank - 1) * skill.cdPerRank) * (1 - hero.cdr)
}

export function cooldownRange(skill, index) {
  if (index >= 4 || !skill.cdPerRank) return skill.cd
  const upgrades = index === 2 ? 2 : 4
  return `${skill.cd} → ${skill.cd - upgrades * skill.cdPerRank}`
}

export function canLearn(hero, index) {
  if (!Number.isInteger(index) || index < 0 || index >= 4 || hero.points < 1) return false
  const rank = hero.ranks[index]
  if (index === 2) return rank < 3 && hero.level >= 6 + rank * 5
  return rank < 5 && hero.level >= 1 + rank * 2
}

export const summoners = [
  {
    spell: 'flash',
    name: '闪现',
    desc: '向光标位置瞬移，最远 4 米。可穿越薄墙。',
    cd: 115,
    mana: 0,
    mode: 'circle',
    range: 4,
    radius: 0.6,
    blink: true,
  },
  {
    spell: 'heal',
    name: '治疗术',
    desc: '治疗自己和附近生命比例最低的一名队友，移速提高 30%，持续 1.5 秒。',
    cd: 100,
    mana: 0,
    mode: 'self',
    range: 0,
    radius: 7,
  },
  {
    spell: 'barrier',
    name: '屏障',
    desc: '为自己提供 2.5 秒护盾，可吸收 130 + 20 × 等级的伤害。',
    cd: 90,
    mana: 0,
    mode: 'self',
    range: 0,
    radius: 1.3,
  },
  {
    spell: 'ghost',
    name: '疾跑',
    desc: '移速提高 35%，穿过其他英雄时不受阻挡，持续 8 秒。',
    cd: 105,
    mana: 0,
    mode: 'self',
    range: 0,
    radius: 1.1,
  },
  {
    spell: 'ignite',
    name: '点燃',
    desc: '点燃 5 米内一名敌方英雄，5 秒内造成 60 + 20 × 等级的真实伤害，期间受到的治疗降低 40%。',
    cd: 90,
    mana: 0,
    mode: 'circle',
    target: 'hero',
    range: 5,
    radius: 1,
  },
  {
    spell: 'exhaust',
    name: '虚弱',
    desc: '使 5 米内一名敌方英雄减速 35%，造成的非真实伤害降低 35%，持续 3 秒。',
    cd: 110,
    mana: 0,
    mode: 'circle',
    target: 'hero',
    range: 5,
    radius: 1,
  },
  {
    spell: 'smite',
    name: '惩戒',
    desc: '对 5 米内一只野怪或一名敌方小兵造成 420 + 30 × 等级的真实伤害。',
    cd: 45,
    mana: 0,
    mode: 'circle',
    target: 'creep',
    range: 5,
    radius: 1,
  },
  {
    spell: 'cleanse',
    dispel: true,
    name: '净化',
    desc: '立即解除眩晕、减速、点燃和虚弱。此后 3 秒内受到的眩晕和减速持续时间缩短 65%。',
    cd: 110,
    mana: 0,
    mode: 'self',
    range: 0,
    radius: 1.4,
  },
]

export const defaultSpells = [0, 1]
const defaultSummoners = defaultSpells.map((index) => summoners[index])

export function validSpells(pair) {
  const valid = (n) => Number.isInteger(n) && n >= 0 && n < summoners.length
  return Array.isArray(pair) && pair.length === 2 && valid(pair[0]) && valid(pair[1]) && pair[0] !== pair[1]
}

export function skillFor(hero, index) {
  if (index >= 4) return summoners[hero.spells[index - 4]]
  const skill = heroes[hero.type].skills[index]
  if (hero.type === 7 && index === 0) return hero.returning ? skill.recast : skill
  return hero.recast?.[index] ? skill.recast : skill
}

export function manaCost(hero, index) {
  if (hero.type === 7 && index === 0 && hero.recast?.[0]) return 0
  const skill = skillFor(hero, index)
  return skill.manaPerRank ? skill.mana + (Math.max(1, hero.ranks[index]) - 1) * skill.manaPerRank : skill.mana
}

export const kegLink = 690 / 125
export const kegCapacity = (rank) => [0, 3, 3, 4, 4, 5][rank]
export const upgradeCost = 500
export const upgrades = [
  { name: '坠日', desc: '首轮后，正中心追加三波等值真实伤害，减速 75% 持续 1 秒。' },
  { name: '繁星', desc: '持续时间不变，灯雨从 12 波增至 18 波。' },
  { name: '乘风', desc: '范围内友方英雄移速提高 40%，离开后持续 2 秒。' },
]

export function rollAttack(hero, amount) {
  return hero.crit && Math.random() < hero.crit ? amount * 2 : amount
}

export const heroes = [
  {
    name: '霁锋',
    role: '战士',
    color: '#56ecd3',
    hp: 1180,
    mana: 330,
    manaRegen: 1.45,
    atk: 64,
    range: 2.2,
    speed: movementSpeed(345 * 1.5),
    interval: 0.89,
    windup: 0.15,
    passive: { name: '云心', desc: '施放英雄技能后，下次普攻附带额外伤害并回复自身生命。' },
    skills: [
      {
        name: '掠风',
        desc: '沿指定方向突进，一剑斩伤沿途敌人。',
        cd: 11,
        cdPerRank: 1.25,
        mana: 55,
        mode: 'dash',
        range: 5.6,
        radius: 1.15,
      },
      {
        name: '回岚',
        desc: '环身挥剑，伤害周围敌人并获得 2 秒护盾。',
        cd: 12,
        cdPerRank: 1,
        mana: 55,
        mode: 'self',
        range: 0,
        radius: 3.5,
      },
      {
        name: '开天阙',
        desc: '向前劈出剑气，额外造成目标已损生命 20% 的伤害。',
        cd: 100,
        cdPerRank: 15,
        mana: 100,
        mode: 'line',
        range: 8.5,
        radius: 1.6,
      },
      {
        name: '双岚',
        desc: '斩出两道往返剑风，去程和回程各伤害沿途敌人一次。',
        cd: 12,
        cdPerRank: 1,
        mana: 60,
        mode: 'line',
        range: 7.6,
        radius: 1.1,
      },
      ...defaultSummoners,
    ],
  },
  {
    name: '绯羽',
    role: '射手',
    color: '#ff765d',
    hp: 930,
    mana: 320,
    manaRegen: 1.4,
    atk: 59,
    range: 7.4,
    speed: movementSpeed(325 * 1.5),
    interval: 0.81,
    windup: 0.15,
    projectileSpeed: 36,
    passive: { name: '流火', desc: '每第三次普攻引爆火羽，额外灼伤目标和周围敌人。' },
    skills: [
      {
        name: '贯日',
        mana: 70,
        desc: '射出穿透箭，伤害沿途敌人并减速 35%，持续 1.5 秒。',
        cd: 14,
        cdPerRank: 2,
        mode: 'line',
        range: 10.8,
        radius: 0.85,
      },
      {
        name: '惊鸿',
        mana: 60,
        desc: '向指定方向翻跃，在原地引爆火羽减速敌人。',
        cd: 18,
        cdPerRank: 1.5,
        mode: 'dash',
        range: 4.7,
        radius: 2.6,
      },
      {
        name: '赤羽天落',
        desc: '降下四轮箭雨，每轮造成范围伤害和 30% 减速。',
        cd: 100,
        cdPerRank: 20,
        mana: 100,
        mode: 'circle',
        range: 10,
        radius: 3.65,
      },
      {
        name: '流萤',
        desc: '在指定位置埋下火羽，0.7 秒后爆炸并使敌人减速 55%，持续 2 秒。',
        cd: 16,
        cdPerRank: 2,
        mana: 75,
        mode: 'circle',
        range: 8,
        radius: 2.4,
      },
      ...defaultSummoners,
    ],
  },
  {
    name: '望舒',
    role: '法师',
    color: '#88caff',
    hp: 950,
    mana: 430,
    manaRegen: 1.8,
    atk: 54,
    range: 6.9,
    speed: movementSpeed(330 * 1.5),
    interval: 1.08,
    windup: 0.2,
    projectileSpeed: 30,
    passive: { name: '凝霜', desc: '普攻令敌人减速 18%，持续 1 秒。' },
    skills: [
      {
        name: '折桂',
        mana: 70,
        desc: '短暂延迟后引爆冰霜，伤害范围内敌人并减速 45%，持续 2 秒。',
        cd: 10,
        cdPerRank: 1,
        mode: 'circle',
        range: 9,
        radius: 2.9,
      },
      {
        name: '月锁',
        mana: 60,
        desc: '发射一道月光，伤害并眩晕首个敌人 1.3 秒。',
        cd: 12,
        cdPerRank: 1,
        mode: 'line',
        range: 10,
        radius: 0.8,
      },
      {
        name: '广寒倾',
        desc: '月蚀使范围内敌人减速 60%。约 1 秒后寒月坠落，重创并眩晕敌人。',
        cd: 100,
        cdPerRank: 15,
        mana: 100,
        mode: 'circle',
        range: 9.5,
        radius: 4.15,
      },
      {
        name: '冰轮',
        desc: '获得 2.5 秒寒冰护盾，并在身边引爆霜环，伤害并减速附近敌人。',
        cd: 14,
        cdPerRank: 1,
        mana: 60,
        mode: 'self',
        range: 0,
        radius: 3.4,
      },
      ...defaultSummoners,
    ],
  },
  {
    name: '玄岳',
    role: '坦克',
    color: '#ffc266',
    hp: 1510,
    mana: 350,
    manaRegen: 1.46,
    atk: 62,
    range: 2.1,
    speed: movementSpeed(340 * 1.5),
    interval: 1.05,
    windup: 0.2,
    passive: { name: '金身', desc: '每第三次普攻获得相当于自身最大生命 3% 的护盾，持续 2 秒。' },
    skills: [
      {
        name: '狮突',
        mana: 60,
        desc: '向前冲撞，伤害并眩晕沿途敌人 0.8 秒。',
        cd: 12,
        cdPerRank: 1,
        mode: 'dash',
        range: 4.9,
        radius: 1.35,
      },
      {
        name: '护山',
        mana: 65,
        desc: '为自身与身边友方英雄提供护盾，持续 3 秒。护盾随自身最大生命和技能等级提高。',
        cd: 14,
        cdPerRank: 1,
        mode: 'self',
        range: 0,
        radius: 5.2,
      },
      {
        name: '撼九州',
        desc: '跃至指定位置震击地面，伤害并眩晕周围敌人 1.5 秒。可翻越地形。',
        cd: 120,
        cdPerRank: 15,
        mana: 100,
        mode: 'circle',
        blink: true,
        range: 6.4,
        radius: 3.9,
      },
      {
        name: '镇岳',
        desc: '狮吼震伤身边敌人并减速 40%。命中的敌方英雄越多，自身回复越多。',
        cd: 13,
        cdPerRank: 1,
        mana: 60,
        mode: 'self',
        range: 0,
        radius: 4.3,
      },
      ...defaultSummoners,
    ],
  },
  {
    name: '青萝',
    role: '辅助',
    color: '#9aed99',
    hp: 1060,
    mana: 420,
    manaRegen: 2.3,
    atk: 54,
    range: 6.7,
    speed: movementSpeed(335 * 1.5),
    interval: 1.02,
    windup: 0.2,
    projectileSpeed: 32,
    passive: { name: '花信', desc: '每第三次普攻为附近生命比例最低的友方英雄回复生命，可治疗自己。' },
    skills: [
      {
        name: '缠枝',
        mana: 60,
        desc: '唤出荆藤，伤害并眩晕直线上的敌人 1 秒。',
        cd: 12,
        cdPerRank: 1,
        mode: 'line',
        range: 9.5,
        radius: 1.15,
      },
      {
        name: '春露',
        mana: 75,
        desc: '治疗区域内的友方英雄并伤害敌人。',
        cd: 10,
        cdPerRank: 0.5,
        mode: 'circle',
        range: 8,
        radius: 3.2,
      },
      {
        name: '繁花界',
        desc: '脚下盛开花阵，四次治疗阵内友方英雄，同时伤害并减速敌人。',
        cd: 120,
        cdPerRank: 10,
        mana: 100,
        mode: 'self',
        range: 0,
        radius: 6.3,
      },
      {
        name: '风信',
        desc: '花风为区域内友方英雄提供护盾和 25% 移速加成，持续 2.5 秒。',
        cd: 14,
        cdPerRank: 1,
        mana: 65,
        mode: 'circle',
        range: 7.8,
        radius: 3.6,
      },
      ...defaultSummoners,
    ],
  },
  {
    name: '烛霄',
    role: '战士',
    color: '#ffa447',
    hp: 1120,
    mana: 280,
    manaRegen: 1.6,
    atk: 64,
    range: 2,
    speed: movementSpeed(345 * 1.5),
    interval: 0.95,
    windup: 0.2,
    passive: {
      name: '淬火',
      desc: '每 15 秒，近战普攻灼烧目标 2.5 秒，造成真实伤害并加速 2 秒。每盏焰灯爆开都会刷新淬火并加速。',
    },
    skills: [
      {
        name: '飞星',
        windup: 0.25,
        desc: '向敌人或焰灯射出飞星，可暴击并触发攻击特效。直接或引灯击杀，每个目标额外获得 3 至 7 金和 4 至 8 星砂。',
        cd: 4.5,
        cdPerRank: 0,
        mana: 50,
        manaPerRank: -5,
        mode: 'circle',
        target: 'shot',
        range: 625 / 125,
        projectileSpeed: 2600 / 125,
        radius: 0.55,
      },
      {
        name: '连灯',
        recovery: 0.25,
        desc: '储存 3 至 5 盏。焰灯有三格，1、7、13 级每 2、1、0.5 秒掉一格。普攻或飞星打掉末格，引爆相邻焰灯，减速 2 秒并无视 40% 护甲。敌人可抢拆。',
        cd: 17,
        cdPerRank: 1,
        charges: true,
        mana: 0,
        mode: 'circle',
        range: 1000 / 125,
        radius: 360 / 125,
      },
      {
        name: '万灯落',
        windup: 0.25,
        desc: '全图指定区域，照亮 8 秒。基础灯雨共 12 波，每波减速 30%。在商店花费星砂可分别强化落点、波数与友军移速。',
        cd: 160,
        cdPerRank: 20,
        mana: 100,
        mode: 'circle',
        global: true,
        range: 30000 / 125,
        radius: 580 / 125,
      },
      {
        name: '醒神露',
        windup: 0.25,
        desc: '饮露解除眩晕和减速，回复生命，额外回复已损生命的 13%。受控时也可施放。',
        cd: 22,
        cdPerRank: 2,
        mana: 60,
        manaPerRank: 10,
        mode: 'self',
        dispel: true,
        range: 0,
        radius: 1.4,
      },
      ...defaultSummoners,
    ],
  },
  {
    name: '沧律',
    role: '战士',
    color: '#36e1de',
    hp: 1160,
    energy: true,
    mana: 200,
    manaRegen: 10,
    atk: 66,
    range: 2.1,
    speed: movementSpeed(345 * 1.5),
    interval: 1 / 0.651,
    windup: 0.3,
    passive: {
      name: '双潮',
      desc: '每次施放英雄技能，3 秒内下两次普攻获得 40% 攻速。1、7、13 级时首击回复 20、30、40 能量，次击回复一半。',
    },
    skills: [
      {
        name: '听澜',
        windup: 0.25,
        desc: '击出一道水浪，伤害首个敌人并使其显形 3 秒。命中后可发动逐浪。',
        cd: 10,
        cdPerRank: 1,
        mana: 50,
        mode: 'line',
        range: 1200 / 125,
        // Match the 1.5× pace of base movement without extending cast range.
        projectileSpeed: movementSpeed(1800 * 1.5),
        radius: 60 / 125,
        recast: {
          name: '逐浪',
          dashSpeed: movementSpeed(1350 * 1.5),
          desc: '飞向 10 米内被听澜标记的敌人。抵达时目标已损生命比例越高，伤害越高，最多翻倍。',
          second: true, recovery: 0, mana: 25, mode: 'self', range: 1250 / 125, radius: 0.6,
        },
      },
      {
        name: '震汐',
        windup: 0.25,
        desc: '拍击地面，伤害周围敌人并使其显形 4 秒。命中后可发动缚流。',
        cd: 8,
        cdPerRank: 0,
        mana: 50,
        mode: 'self',
        range: 0,
        radius: 450 / 125,
        recast: {
          name: '缚流',
          desc: '使附近被震汐击中的敌人减速 35% 至 75%，减速效果在 4 秒内逐渐消退。',
          second: true, recovery: 0, mana: 25, mode: 'self', range: 0, radius: 550 / 125,
        },
      },
      {
        name: '翻江',
        windup: 0.25,
        rootTarget: true,
        desc: '回身踢飞敌方英雄，击飞沿途敌人 1 秒。撞击附加被踢英雄额外生命值 12% 至 18% 的伤害。前摇中可用闪现改变方向。',
        cd: 110,
        cdPerRank: 25,
        mana: 0,
        mode: 'circle',
        target: 'hero',
        range: 375 / 125,
        radius: 1,
        kickRadius: 160 / 125,
      },
      {
        name: '借渡',
        dashSpeed: movementSpeed(1350),
        recovery: 0,
        desc: '冲向己方英雄、小兵或观星灯，获得 2 秒护盾。目标为友方英雄时也为其护盾。可对自己施放。',
        cd: 8,
        cdPerRank: 0,
        mana: 50,
        mode: 'circle',
        target: 'ally',
        range: 700 / 125,
        radius: 0.8,
        recast: {
          name: '归元',
          desc: '获得 10% 至 26% 全能吸血，持续 4 秒。惩戒与点燃不触发。',
          second: true, recovery: 0, mana: 25, mode: 'self', range: 0, radius: 1.1,
        },
      },
      ...defaultSummoners,
    ],
  },
  {
    name: '夜衡',
    role: '刺客',
    color: '#c099ff',
    hp: 1060,
    mana: 340,
    manaRegen: 1.6,
    atk: 66,
    range: 2.1,
    speed: movementSpeed(345 * 1.5),
    interval: 0.86,
    windup: 0.15,
    passive: {
      name: '连星',
      desc: `普攻或英雄技能每命中一名敌方英雄、小兵或野怪获得一枚星印，持续 3 秒。累计命中 ${starLimit} 次，攻击力提高 11 加自身等级，解锁天轨五斩 5 秒。再次命中刷新时间。`,
    },
    skills: [
      {
        name: '星遁',
        desc: '向指定位置突进，伤害沿途敌人并眩晕 0.5 秒。5 秒内可再突进一次，仅首段耗蓝。',
        cd: 11,
        cdPerRank: 1,
        mana: 50,
        window: 5,
        mode: 'circle',
        blink: true,
        range: 4.4,
        radius: 0.8,
        recovery: 0.15,
        recast: {
          name: '归轨',
          desc: '第二次突进后 5 秒内再按 Q，回到首次起点。返回或任一段超时后开始冷却。',
          second: true, recovery: 0.1, mana: 0, mode: 'self', blink: true, range: 0, radius: 0.8,
        },
      },
      {
        name: '引星',
        desc: '立即重置普攻。3 秒内下一次普攻射程延至 4.2 米，对非建筑敌人附加伤害。仍只积一印。',
        cd: 13,
        cdPerRank: 1,
        mana: 35,
        mode: 'self',
        range: 0,
        radius: 4.2,
        recovery: 0,
      },
      {
        name: '天轨五斩',
        desc: `消耗 ${starLimit} 枚星印，解除减速和定身，向前连斩五次，期间无法选中。每斩命中可重新积印。每多命中一名英雄，伤害降低 15%，最低为 70%。`,
        cd: 36,
        cdPerRank: 6,
        mana: 90,
        mode: 'line',
        range: 4.8,
        radius: 1.8,
        recovery: 0.9,
      },
      {
        name: '晷界',
        desc: '解除减速和定身，短暂无法选中，伤害周围敌人并留阵 3 秒。触边再受伤，减速 90% 一秒，装备减伤降低 40% 持续 3 秒。圈内与触边伤害各命中一次可积两印。阵内可限额抵挡一次伤害。',
        cd: 17,
        cdPerRank: 1,
        mana: 65,
        mode: 'self',
        range: 0,
        radius: 3.2,
        recovery: 0.35,
      },
      ...defaultSummoners,
    ],
  },
]

export const items = [
  { name: '云履', desc: '移速 +0.20　生命 +90', cost: 350, color: '#89dfff', speed: movementSpeed(25), hp: 90 },
  { name: '烈阳刃', desc: '攻击 +48', cost: 750, color: '#ffad61', atk: 48 },
  { name: '燎星弓', desc: '攻击 +22　攻速 +25%', cost: 700, color: '#ff715c', atk: 22, haste: 0.25 },
  { name: '玄冰镜', desc: '攻击 +28　冷却缩减 +10%　法力 +90', cost: 720, color: '#7ad9ff', atk: 28, cdr: 0.1, mana: 90 },
  { name: '山河铠', desc: '生命 +390　减伤 +8%', cost: 830, color: '#ffc977', hp: 390, armor: 0.08 },
  { name: '赤玉坠', desc: '攻击 +28　普攻吸血 +12%', cost: 760, color: '#ff7595', atk: 28, lifesteal: 0.12 },
  { name: '碧灵灯', desc: '生命 +280　冷却缩减 +10%　法力 +120', cost: 640, color: '#70efbf', hp: 280, cdr: 0.1, mana: 120 },
  { name: '承天盾', desc: '生命 +200　减伤 +13%', cost: 830, color: '#daba80', hp: 200, armor: 0.13 },
  { name: '逐风翎', desc: '移速 +0.16　攻速 +15%', cost: 460, color: '#68e3e2', speed: movementSpeed(20), haste: 0.15 },
  {
    name: '太虚卷',
    desc: '攻击 +38　生命 +180　冷却缩减 +5%',
    cost: 940,
    color: '#bf9aff',
    atk: 38,
    hp: 180,
    cdr: 0.05,
  },
  {
    name: '曜轮',
    desc: '攻击 +25　法强 +40　暴击率 +25%',
    passive: '施放英雄技能后，10 秒内下次普攻或飞星附加 100% 基础攻击力的伤害，冷却 1.5 秒。',
    cost: 1250,
    color: '#f9aa56',
    atk: 25,
    ap: 40,
    crit: 0.25,
    spellblade: true,
  },
]

export function salePrice(index) {
  return Math.floor((items[index].cost * 7) / 10)
}

const builds = [
  [0, 1, 5, 4, 3, 9],
  [0, 2, 1, 5, 8, 9],
  [0, 3, 1, 6, 9, 4],
  [0, 4, 6, 7, 9, 3],
  [0, 6, 3, 9, 4, 7],
  [10, 0, 3, 1, 5, 9],
  [0, 1, 9, 4, 10, 7],
  [0, 1, 3, 9, 5, 10],
]

export function recommend(heroType) {
  return builds[heroType].slice()
}
