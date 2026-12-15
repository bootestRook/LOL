// Network IDs are stable. Display and hotkeys follow the physical keyboard layout.
export const itemKeys = ['1', '2', '3', '5', '6', '7']
export const skillKeys = ['Q', 'E', 'R', 'W', 'D', 'F']
export const skillOrder = [0, 3, 1, 2, 4, 5]
export const castBuffer = 0.15
export const starLimit = 6
export const starCutInterval = 0.3

export const isDoll = h => h.type === 9 && h.owner != null

// A cast starts immediately. Reserve just the contact part of the pose before
// the next hero action. Summoner spells can be used during this interval.
export function castTime(type, index, second = false, puppet = false) {
  if (index >= 4) return 0
  const base = (puppet && type === 9 ? heroes[type].puppetSkills : heroes[type].skills)[index]
  const { mode, windup, recovery } = second ? base.recast : base
  if (windup != null || recovery != null) return windup ?? recovery
  if (index === 2) return 0.2
  return mode === 'line' ? 0.15 : 0.1
}

// Movement and ability ranges share the same 125 game units per metre.
export const movementSpeed = (unitsPerSecond) => unitsPerSecond / 125
export const firstWaveAt = 15
export const waveInterval = 30

const immobilizes = [[], [], [1, 2], [0, 2], [0], [], [2], [0], [2], [0]]

const kit = hero => isDoll(hero) ? heroes[9].puppetSkills : heroes[hero.type].skills

export function cooldown(hero, index) {
  if (index >= 4) return skillFor(hero, index).cd * 100 / (100 + (hero.summonerHaste || 0))
  const skill = kit(hero)[index]
  const rank = hero.ranks[index] || 1
  const base = skill.cd - (rank - 1) * skill.cdPerRank
  const bonus = (index === 2 ? hero.ultHaste : hero.basicHaste) || 0
  const hardCC = isDoll(hero) ? index === 1 : immobilizes[hero.type].includes(index)
  const control = hero.items?.includes(4005) && hardCC ? 20 : 0
  return base * 100 / (100 + hero.abilityHaste + bonus + control)
}

export function cooldownRange(skill, index) {
  if (index >= 4 || !skill.cdPerRank) return skill.cd
  const upgrades = index === 2 ? 2 : 4
  return `${skill.cd} → ${skill.cd - upgrades * skill.cdPerRank}`
}

export function canLearn(hero, index) {
  if (!Number.isInteger(index) || index < 0 || index >= 4 || hero.points < 1) return false
  const rank = hero.ranks[index]
  // 牵丝 is available at rank zero. Unlock a way to summon the double first.
  if (hero.type === 8 && index === 1 && !hero.ranks[0] && !hero.ranks[3]) return false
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
    desc: '对 5 米内一只野怪或一名敌方小兵造成 420 + 30 × 等级的真实伤害。携带打野伙伴时改为 600 点，随伙伴成长提高到 1000、1400 点。',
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
  const skill = kit(hero)[index]
  if (hero.binding && (index === 2 || index === 3))
    return { ...skill, mode: 'self', range: 0, mana: 0, cd: 0, cdPerRank: 0 }
  if (hero.type === 7 && index === 0) return hero.returning ? skill.recast : skill
  return hero.recast?.[index] ? skill.recast : skill
}

export function manaCost(hero, index) {
  if (hero.type === 7 && index === 0 && hero.recast?.[0]) return 0
  const skill = skillFor(hero, index)
  const cost = skill.manaPerRank ? skill.mana + (Math.max(1, hero.ranks[index]) - 1) * skill.manaPerRank : skill.mana
  return index < 4 && !heroes[hero.type].energy && hero.buffs?.actualizer ? cost * 2 : cost
}

export const kiteCapacity = h => 1 + h.ranks[2]
export const kiteWeaveCd = h => (heroes[8].passive.cd - (h.level - 1) / 17) / (h.kiteField ? 2 : 1)
export const kiteSpeed = rank => 18 + 2 * rank
const swap = {
  name: '牵丝',
  desc: '与纸身相向飞行，交换位置。初始可用，每 10 秒补一次，储存上限随天风引等级从 1 增至 4。升级加快飞行。',
  cd: 10, cdPerRank: 0, mana: 0,
  mode: 'self', swap: true, range: 0, radius: 0, recovery: 0.1, duration: 2,
}

export const kegLink = 690 / 125
export const kegFuse = 0.33
export const kegCapacity = (rank) => [0, 3, 3, 4, 4, 5][rank]
export const upgradeCost = 500
export const upgrades = [
  { name: '坠日', desc: '首轮后，正中心追加三波等值真实伤害，减速 75% 持续 1 秒。' },
  { name: '繁星', desc: '持续时间不变，灯雨从 12 波增至 18 波。' },
  { name: '乘风', desc: '范围内友方英雄移速提高 40%，离开后持续 2 秒。' },
]

export function rollAttack(hero, amount) {
  return hero.crit && Math.random() < hero.crit ? amount * (2 + (hero.gearStats?.critDamage || 0)) : amount
}

export const heroes = [
  {
    name: '霁锋',
    role: '战士',
    color: '#56ecd3',
    hp: 635, mana: 325, atk: 65, armor: 35, mr: 32,
    hpRegen: 8 / 5, manaRegen: 7.5 / 5,
    growth: {
      hp: 104, mana: 50, atk: 3.3, armor: 4.7, mr: 2.05,
      hpRegen: 0.7 / 5, manaRegen: 0.7 / 5, attackSpeed: 0.032,
    },
    range: 2,
    speed: movementSpeed(345 * 1.5),
    interval: 1 / 0.65, attackSpeedRatio: 0.65,
    windup: 0.15,
    passive: { name: '云心', desc: '施放英雄技能后，下次普攻附带额外伤害并回复自身生命。' },
    skills: [
      {
        name: '掠风',
        desc: '沿指定方向突进，一剑斩伤沿途敌人。',
        cd: 10,
        cdPerRank: 1,
        mana: 40,
        mode: 'dash',
        range: 5.6,
        radius: 1.15,
      },
      {
        name: '回岚',
        desc: '环身挥剑，伤害周围敌人并获得 2 秒护盾。',
        cd: 13,
        cdPerRank: 1,
        mana: 45,
        mode: 'self',
        range: 0,
        radius: 3.5,
      },
      {
        name: '开天阙',
        desc: '向前劈出剑气，额外造成目标已损生命 20% 的伤害，对野怪的额外伤害上限为 300。',
        cd: 110,
        cdPerRank: 20,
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
        mana: 50,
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
    hp: 600, mana: 320, atk: 60, armor: 25, mr: 33,
    hpRegen: 3.5 / 5, manaRegen: 7.5 / 5,
    growth: {
      hp: 104, mana: 40, atk: 3.2, armor: 4.2, mr: 1.1,
      hpRegen: 0.55 / 5, manaRegen: 0.8 / 5, attackSpeed: 0.039,
    },
    range: 5.4,
    speed: movementSpeed(325 * 1.5),
    interval: 1 / 0.66, attackSpeedRatio: 0.66,
    windup: 0.15,
    projectileSpeed: 36,
    passive: { name: '流火', desc: '每第三次普攻引爆火羽，额外灼伤目标和周围敌人。' },
    skills: [
      {
        name: '贯日',
        mana: 55,
        manaPerRank: 5,
        desc: '射出穿透箭，伤害沿途敌人并减速 35%，持续 1.5 秒。',
        cd: 10,
        cdPerRank: 1,
        mode: 'line',
        range: 10.8,
        radius: 0.85,
      },
      {
        name: '惊鸿',
        mana: 50,
        desc: '向指定方向翻跃，在原地引爆火羽减速敌人。',
        cd: 20,
        cdPerRank: 2,
        mode: 'dash',
        range: 4.7,
        radius: 2.6,
      },
      {
        name: '赤羽天落',
        desc: '降下四轮箭雨，每轮造成范围伤害和 30% 减速。',
        cd: 110,
        cdPerRank: 15,
        mana: 100,
        mode: 'circle',
        range: 10,
        radius: 3.65,
      },
      {
        name: '流萤',
        desc: '在指定位置埋下火羽，0.7 秒后爆炸并使敌人减速 55%，持续 2 秒。',
        cd: 15,
        cdPerRank: 1,
        mana: 60,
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
    hp: 585, mana: 460, atk: 54, armor: 22, mr: 30,
    hpRegen: 5.5 / 5, manaRegen: 8.5 / 5,
    growth: {
      hp: 100, mana: 32, atk: 2.9, armor: 4.3, mr: 1.3,
      hpRegen: 0.55 / 5, manaRegen: 0.8 / 5, attackSpeed: 0.02,
    },
    range: 5,
    speed: movementSpeed(330 * 1.5),
    interval: 1 / 0.658, attackSpeedRatio: 0.625,
    windup: 0.2,
    projectileSpeed: 30,
    passive: { name: '凝霜', desc: '普攻令敌人减速 18%，持续 1 秒。' },
    skills: [
      {
        name: '折桂',
        mana: 65,
        manaPerRank: 5,
        desc: '短暂延迟后引爆冰霜，伤害范围内敌人并减速 45%，持续 2 秒。',
        cd: 9,
        cdPerRank: 0.75,
        mode: 'circle',
        range: 9,
        radius: 2.9,
      },
      {
        name: '月锁',
        mana: 60,
        desc: '发射一道月光，伤害并眩晕首个敌人 1.3 秒。',
        cd: 13,
        cdPerRank: 0.75,
        mode: 'line',
        range: 10,
        radius: 0.8,
      },
      {
        name: '广寒倾',
        desc: '月蚀使范围内敌人减速 60%。约 1 秒后寒月坠落，重创并眩晕敌人。',
        cd: 120,
        cdPerRank: 20,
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
    hp: 665, mana: 350, atk: 62, armor: 38, mr: 32,
    hpRegen: 8.5 / 5, manaRegen: 7.5 / 5,
    growth: {
      hp: 114, mana: 52, atk: 3.6, armor: 5.3, mr: 2.05,
      hpRegen: 0.85 / 5, manaRegen: 0.65 / 5, attackSpeed: 0.022,
    },
    range: 1.8,
    speed: movementSpeed(335 * 1.5),
    interval: 1 / 0.69, attackSpeedRatio: 0.635,
    windup: 0.2,
    passive: { name: '金身', desc: '每第三次普攻获得相当于自身最大生命 3% 的护盾，持续 2 秒。' },
    skills: [
      {
        name: '狮突',
        mana: 55,
        desc: '向前冲撞，伤害并眩晕沿途敌人 0.8 秒。',
        cd: 15,
        cdPerRank: 1,
        mode: 'dash',
        range: 4.9,
        radius: 1.35,
      },
      {
        name: '护山',
        mana: 60,
        desc: '为自身与身边友方英雄提供护盾，持续 3 秒。护盾随自身最大生命和技能等级提高。',
        cd: 16,
        cdPerRank: 1,
        mode: 'self',
        range: 0,
        radius: 5.2,
      },
      {
        name: '撼九州',
        desc: '跃至指定位置震击地面，伤害并眩晕周围敌人 1.5 秒。可翻越地形。',
        cd: 130,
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
        cd: 9,
        cdPerRank: 0.75,
        mana: 45,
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
    hp: 565, mana: 360, atk: 50, armor: 27, mr: 30,
    hpRegen: 5 / 5, manaRegen: 11.5 / 5,
    growth: {
      hp: 90, mana: 45, atk: 2.6, armor: 4.5, mr: 1.3,
      hpRegen: 0.55 / 5, manaRegen: 0.4 / 5, attackSpeed: 0.023,
    },
    range: 4.8,
    speed: movementSpeed(330 * 1.5),
    interval: 1 / 0.63, attackSpeedRatio: 0.625,
    windup: 0.2,
    projectileSpeed: 32,
    passive: { name: '花信', desc: '每第三次普攻为附近生命比例最低的友方英雄回复生命，可治疗自己。' },
    skills: [
      {
        name: '缠枝',
        mana: 55,
        manaPerRank: 5,
        desc: '唤出荆藤，伤害并眩晕直线上的敌人 1 秒。',
        cd: 12,
        cdPerRank: 0.5,
        mode: 'line',
        range: 9.5,
        radius: 1.15,
      },
      {
        name: '春露',
        mana: 70,
        manaPerRank: 5,
        desc: '治疗区域内的友方英雄并伤害敌人。',
        cd: 12,
        cdPerRank: 0.5,
        mode: 'circle',
        range: 8,
        radius: 3.2,
      },
      {
        name: '繁花界',
        desc: '脚下盛开花阵，四次治疗阵内友方英雄，同时伤害并减速敌人。',
        cd: 140,
        cdPerRank: 20,
        mana: 100,
        mode: 'self',
        range: 0,
        radius: 6.3,
      },
      {
        name: '风信',
        desc: '花风为区域内友方英雄提供护盾和 25% 移速加成，持续 2.5 秒。',
        cd: 16,
        cdPerRank: 1,
        mana: 60,
        manaPerRank: 5,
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
    hp: 625, mana: 285, atk: 64, armor: 31, mr: 32,
    hpRegen: 6 / 5, manaRegen: 8 / 5,
    growth: {
      hp: 113, mana: 58, atk: 4.15, armor: 4.7, mr: 2.05,
      hpRegen: 0.6 / 5, manaRegen: 0.7 / 5, attackSpeed: 0.032,
    },
    range: 1.8,
    speed: movementSpeed(345 * 1.5),
    interval: 1 / 0.66, attackSpeedRatio: 0.69,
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
        mana: 45,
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
        cd: 155,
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
        manaPerRank: 5,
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
    hp: 642, mana: 200, atk: 66, armor: 36, mr: 32,
    hpRegen: 7.5 / 5, manaRegen: 50 / 5,
    energy: true,
    growth: {
      hp: 106, mana: 0, atk: 3.4, armor: 4.5, mr: 2.05,
      hpRegen: 0.7 / 5, manaRegen: 0 / 5, attackSpeed: 0.03,
    },
    range: 1.8,
    speed: movementSpeed(345 * 1.5),
    interval: 1 / 0.651, attackSpeedRatio: 0.651,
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
    hp: 635, mana: 360, atk: 65, armor: 31, mr: 32,
    hpRegen: 7.5 / 5, manaRegen: 7.5 / 5,
    growth: {
      hp: 100, mana: 42, atk: 3.1, armor: 4.3, mr: 2.05,
      hpRegen: 0.7 / 5, manaRegen: 0.6 / 5, attackSpeed: 0.027,
    },
    range: 1.8,
    speed: movementSpeed(345 * 1.5),
    interval: 1 / 0.66, attackSpeedRatio: 0.65,
    windup: 0.15,
    passive: {
      name: '连星',
      desc: `普攻或英雄技能每命中一名敌方英雄、小兵或野怪获得一枚星印，持续 3 秒。累计命中 ${starLimit} 次，攻击力提高 11 加自身等级，解锁天轨五斩 5 秒。再次命中刷新时间。`,
    },
    skills: [
      {
        name: '星遁',
        desc: '向指定位置突进，可穿墙，伤害沿途敌人并眩晕 0.5 秒。5 秒内可再突进一次，仅首段耗蓝。',
        cd: 12,
        cdPerRank: 1,
        mana: 45,
        window: 5,
        mode: 'circle',
        blink: true,
        preferFarSide: true,
        range: 6.4,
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
        cd: 9,
        cdPerRank: 1,
        mana: 35,
        mode: 'self',
        range: 0,
        radius: 4.2,
        recovery: 0,
      },
      {
        name: '天轨五斩',
        desc: `消耗 ${starLimit} 枚星印，解除减速和定身，向前方 6.6 米扇形区域连斩五次，持续 1.5 秒，期间无法选中。每斩命中可重新积印。每多命中一名英雄，伤害降低 15%，最低为 70%。`,
        cd: 95,
        cdPerRank: 20,
        mana: 80,
        mode: 'fan',
        range: 6.6,
        radius: 3.3,
        nearRadius: 1.8,
        recovery: 5 * starCutInterval,
      },
      {
        name: '晷界',
        desc: '解除减速和定身，短暂无法选中，伤害周围敌人并留阵 3 秒。触边再受伤，减速 90% 一秒，护甲降低 25% 持续 3 秒。圈内与触边伤害各命中一次可积两印。阵内可限额抵挡一次伤害。',
        cd: 20,
        cdPerRank: 1,
        mana: 60,
        mode: 'self',
        range: 0,
        radius: 3.2,
        recovery: 0.35,
      },
      ...defaultSummoners,
    ],
  },
  {
    name: '绫鸢',
    role: '刺客',
    color: '#66f2cc',
    hp: 600, mana: 355, atk: 64, armor: 30, mr: 32,
    hpRegen: 7 / 5, manaRegen: 8 / 5,
    growth: {
      hp: 97, mana: 43, atk: 3.15, armor: 4.3, mr: 2.05,
      hpRegen: 0.65 / 5, manaRegen: 0.65 / 5, attackSpeed: 0.028,
    },
    range: 1.8,
    speed: movementSpeed(345 * 1.5),
    interval: 1 / 0.66, attackSpeedRatio: 0.65,
    windup: 0.15,
    passive: {
      name: '交织',
      cd: 5, mark: 4, echo: 0.4, maxEcho: 0.8,
      desc: '本体和纸身的普攻或技能各留一种印记。在同一敌人身上集齐双印会追加伤害，同时刷新穿梭和回风。冷却随等级从 5 秒降至 4 秒，阵内减半。纸身随间距复制 40%～80% 的伤害和回复。',
    },
    skills: [
      {
        name: '穿梭',
        desc: '突进穿墙，伤害沿途敌人并减速 1.5 秒，强化下次普攻。没有纸身时唤出对称行动的纸身，持续 2 秒。',
        cd: 9, cdPerRank: 0.75, mana: 30,
        slow: [0.15, 0.1875, 0.225, 0.2625, 0.3], empower: 3,
        mode: 'circle', blink: true, range: 5, radius: 0.8, recovery: 0.15,
      },
      swap,
      {
        name: '天风引',
        desc: '将沿途敌人牵至阵心并定身 1 秒。风阵持续 10 秒，提供减伤和持续回复。阵内造成伤害补一次换位，并射出一枚风羽。再次按 R 可与 E 共用换位。离阵收阵，余羽优先追击英雄。',
        cd: 105, cdPerRank: 20, mana: 80,
        mode: 'circle', blink: true, range: 6, radius: 5.2, width: 1.1,
        duration: 10, reduction: [0.1, 0.15, 0.2], shards: 8,
        recast: { ...swap, second: true },
      },
      {
        name: '回风',
        desc: '回旋伤害周围敌人，加速 50% 持续 1 秒。每命中一人回复生命，从第二人起回复降至四分之一。没有纸身时唤出纸身，持续 2 秒。',
        cd: 11, cdPerRank: 1, mana: 40, haste: 0.5,
        mode: 'self', range: 0, radius: 2.8,
      },
      ...defaultSummoners,
    ],
  },
  {
    name: '绛离',
    role: '刺客',
    color: '#ff6861',
    hp: 590, mana: 340, atk: 60, armor: 25, mr: 30,
    hpRegen: 6 / 5, manaRegen: 7.5 / 5,
    growth: {
      hp: 98, mana: 42, atk: 3.1, armor: 4.2, mr: 1.3,
      hpRegen: 0.6 / 5, manaRegen: 0.7 / 5, attackSpeed: 0.025,
    },
    range: 4.2, speed: movementSpeed(335 * 1.5),
    interval: 1 / 0.65, attackSpeedRatio: 0.65, windup: 0.15, projectileSpeed: 34,
    passive: {
      name: '画魂', cost: 50, cap: 150, duration: 10,
      desc: '本体或木偶普攻敌方英雄时回复生命并收集 3 枚魂片，每 10 至 5 秒自动获得 1 枚，最多 150 枚。点击化身，消耗 50 枚让木偶使用一名敌方英雄的技能 10 秒。还原时保留木偶技能冷却。',
    },
    skills: [
      {
        name: '点睛',
        desc: '掷出木偶，击飞沿途敌人 0.5 秒并接管木偶。本体留在原地。木偶被毁或超出 18 米达 5 秒，本体暴露并眩晕 1.5 秒，重新计算冷却。',
        mode: 'circle', range: 6.4, radius: 0.7, project: true, recovery: 0.15,
        cd: 20, cdPerRank: 1.5, mana: 55, tether: 18, grace: 5,
      },
      {
        name: '裁红',
        desc: '交错牵出两道金线，向后撤 2 米。双线命中额外造成目标已损生命 8% 的物理伤害，并减速 40% 持续 1.5 秒。',
        mode: 'line', range: 7.2, radius: 0.35, retreat: 2,
        cd: 12, cdPerRank: 1, mana: 45,
      },
      {
        name: '遁入丹青',
        desc: '解除眩晕、定身和减速，隐没 0.35 秒后在指定地点现身。期间不可选中，可穿墙。无法解除木偶损毁造成的眩晕。',
        mode: 'circle', project: true, dispel: true, range: 4.4, radius: 0.6, recovery: 0.35,
        cd: 75, cdPerRank: 15, mana: 80,
      },
      {
        name: '飞笺',
        desc: '向前散射四枚纸翎，穿透沿途敌人。对同一目标，后续每枚造成首枚 25% 的伤害。',
        mode: 'fan', range: 8.4, radius: 2.6, nearRadius: 0, windup: 0.15,
        cd: 12.5, cdPerRank: 1, mana: 45, manaPerRank: 5,
      },
      ...defaultSummoners,
    ],
    puppetSkills: [
      {
        name: '归轴',
        desc: '立即收回木偶，击飞沿途敌人 0.5 秒。本体解控，获得 2 秒护盾和 1 秒移速提升。',
        mode: 'self', range: 0, radius: 0.7, cd: 0, cdPerRank: 0, mana: 0, recovery: 0.1,
      },
      {
        name: '结扣',
        desc: '木偶震伤周围敌人，减速 45% 持续 2 秒。3 秒内可再按一次。',
        mode: 'self', range: 0, radius: 2.3, window: 3,
        cd: 14, cdPerRank: 1, mana: 25, recovery: 0.15,
        recast: {
          name: '缚魂',
          desc: '木偶定在原地，0.35 秒后每 0.3 秒束缚周围敌人并造成法术伤害，共三次。期间按 W 拉本体入场，按 R 原地接管本体。',
          second: true, mode: 'self', range: 0, radius: 2.3, mana: 0, recovery: 0.1, duration: 1.25,
        },
      },
      {
        name: '穿幕',
        desc: '向指定位置冲刺，伤害沿途敌人。缚魂期间改为原地接管本体，木偶继续束缚。',
        mode: 'circle', project: true, range: 4.8, radius: 0.75, recovery: 0.15,
        cd: 24, cdPerRank: 4, mana: 20,
      },
      {
        name: '移形',
        desc: '与本体换位，伤害沿途敌人。超过 7.2 米时只将木偶拉近至该距离。缚魂期间改为把本体拉到木偶身前，并接管本体。',
        mode: 'self', range: 0, radius: 0.7, swapRange: 7.2, recovery: 0.1,
        cd: 13, cdPerRank: 1, mana: 25,
      },
    ],
  },
]

export { items, recommend, salePrice } from './items.js'
