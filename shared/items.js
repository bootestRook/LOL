import { catalog } from './itemCatalog.js'

const labels = {
  atk: '攻击力', ap: '法术强度', abilityHaste: '技能急速', attackSpeed: '攻击速度',
  crit: '暴击几率', critDamage: '暴击伤害', lethality: '穿甲', armorPen: '护甲穿透',
  magicPen: '法术穿透', magicPenPct: '法术穿透', mana: '法力值', hp: '生命值',
  armor: '护甲', mr: '魔法抗性', hpRegen: '基础生命回复', manaRegen: '基础法力回复',
  healPower: '治疗和护盾强度', tenacity: '韧性', move: '移动速度', movePct: '移动速度',
  lifeSteal: '生命偷取', omnivamp: '全能吸血', slowResist: '减速抗性', goldPer10: '每10秒金币',
}
const percent = new Set(['attackSpeed', 'crit', 'critDamage', 'armorPen', 'magicPenPct', 'hpRegen',
  'manaRegen', 'healPower', 'tenacity', 'movePct', 'lifeSteal', 'omnivamp', 'slowResist'])

export const items = {}
for (const item of catalog) {
  const desc = Object.entries(item.stats).map(([k, value]) =>
    labels[k] + ' +' + (percent.has(k) ? Number((value * 100).toFixed(2)) + '%' : value)).join('　')
  items[item.id] = { ...item, desc, into: [] }
}
for (const item of catalog) {
  for (const id of new Set(item.from)) items[id].into.push(item.id)
}

export const salePrice = id => items[id].sell

// The first purchase path is also used by bots when building from components.
const builds = [
  [3047, 3078, 6610, 3053, 6333, 3065],
  [3006, 3032, 3031, 3085, 3036, 3072],
  [3020, 6655, 4645, 3089, 3157, 3135],
  [3047, 3084, 3068, 3075, 3065, 6665],
  [3158, 6617, 3504, 3107, 6616, 6621],
  [3158, 3508, 6676, 3031, 3036, 3026],
  [3111, 6692, 3071, 6610, 3053, 6333],
  [3158, 6698, 3142, 3814, 6694, 3026],
  [3158, 6699, 6696, 3814, 6694, 6333],
  [3158, 6698, 3142, 3814, 6694, 3026],
]

export function recommend(type) {
  return builds[type].slice()
}
