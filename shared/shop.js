import { heroes, items, recommend, summoners } from './data.js'
import { trinkets } from './vision.js'

export const upgradedBoots = { 3006: 3172, 3008: 3168, 3009: 3170, 3020: 3175, 3047: 3174, 3111: 3173, 3158: 3171 }
const tierThree = Object.values(upgradedBoots)
const companions = [1101, 1102, 1103]
const supportUpgrades = [3869, 3870, 3871, 3876, 3877]
const supportQuest = [3865, 3866, 3867]
const hasSmite = (h) => h.spells.some((i) => summoners[i].spell === 'smite')
const needsCompanion = (h) => hasSmite(h) && !h.jungleDone && !h.items.some(i => companions.includes(i))

export const isElixir = (id) => id === 2138 || id === 2139 || id === 2140
export const stackLimit = { 2003: 5, 2055: 2 }
export const supportCharges = { 3866: 3, 3867: 4, ...Object.fromEntries(supportUpgrades.map(id => [id, 4])) }
export const canSell = (id) => items[id]?.sell > 0 && !supportQuest.includes(id) && !companions.includes(id)

// 16.24 item groups. An item can participate in more than one limit.
const limits = [
  [1054, 1055, 1056, 1086, 1120, ...companions, ...supportQuest, ...supportUpgrades],
  [1082, 3041], [2003, 2031], [2420, 2421, 3157], [3102, 3814, 4632],
  [2510, 3057, 3078, 3100, 3508, 3877, 6662], // Spellblade
  [2525, 3003, 3040, 3053, 3155, 3156, 6673], // Lifeline
  // Transforming releases the mana-stacking group but excludes the base version.
  [2526, 3003, 3004, 3070, 3119],
  [2526, 2530], [3003, 3040], [3004, 3042], [3119, 3121],
  // Physical and magic penetration, followed by cleave and immolation.
  [3033, 3035, 3036, 3071, 3302, 6694], [3135, 3137, 3302, 4630, 8010],
  [3074, 3077, 3748, 6631, 6698], [3068, 6660, 6664],
  [3075, 3076], [3139, 3140], [3803, 6657],
  [3134], [3147], [3802],
]

function restriction(h, item, consumed) {
  const { id, tier, trinket } = item
  if (trinket) {
    if (h.trinket === trinket) return '已装备'
    if (h.level < trinkets[trinket].level) return trinkets[trinket].level + ' 级解锁'
    return ''
  }
  if (tierThree.includes(id)) {
    if (!h.bootsUnlocked) return '需完成中路任务'
  } else if (id === 2421) {
    if (!h.brokenArmguard) return '仅可由装备转化'
  } else if (item.hidden) return '仅可由装备转化'
  if (id === 3085 && !heroes[h.type].projectileSpeed) return '仅限远程英雄'
  if (companions.includes(id)) {
    if (!hasSmite(h)) return '需要惩戒'
    if (h.jungleDone) return '打野任务已完成'
  } else if (tier !== '消耗品' && needsCompanion(h)) {
    return '请先选择打野伙伴'
  }
  if (id === 3865) {
    if (h.lane !== 4 || hasSmite(h)) return '仅限辅助分路'
    if (h.supportDone) return '辅助任务已完成'
  }
  if (supportUpgrades.includes(id) && !h.supportDone && !h.items.includes(3867)) return '需完成辅助任务'
  if (isElixir(id)) {
    if (h.level < 9) return '9 级解锁'
    if (h.buffs.elixirBuy) return '合剂冷却中'
  }
  const slot = h.items.indexOf(id)
  if (slot >= 0 && stackLimit[id]) return h.stacks[slot] < stackLimit[id] ? '' : '已达携带上限'
  if (slot >= 0 && tier === '传说') return '已装备'
  for (const [i, owned] of h.items.entries()) {
    if (consumed.includes(i)) continue
    if (tier === '鞋子' && items[owned].tier === '鞋子') return '仅限一双鞋'
    if (limits.some(group => group.includes(id) && group.includes(owned))) return '与' + items[owned].name + '冲突'
  }
  if (h.items.length >= 6 && !consumed.length && !isElixir(id)) return '装备已满'
  return ''
}

// Prefer whole components to their ingredients, and match each physical slot
// at most once, even when the same component occurs on several branches.
export function quote(h, id, missing) {
  const item = items[id]
  const consumed = []
  if (!Number.isInteger(id) || !item) return { price: 0, reason: '装备不可用', consumed }
  let price = item.cost
  if (id === 2055 && h.supportDone) price = 40
  function claim(part) {
    const index = h.items.findIndex((owned, i) =>
      (owned === part || (part === 2420 && owned === 2421)) && !consumed.includes(i))
    if (index >= 0) {
      consumed.push(index)
      price -= items[part].cost
    } else {
      missing?.add(part)
      for (const child of items[part].from) claim(child)
    }
  }
  for (const part of item.from) claim(part)
  const reason = restriction(h, item, consumed) ||
    (h.canShop === false ? '需回城' : h.gold < price ? '金币不足' : '')
  return { price, reason, consumed }
}

// Save for the next recipe when all its components are owned. Starting another
// recipe too early could leave six loose parts and no upgrade path.
export function nextPurchase(h) {
  if (needsCompanion(h)) {
    const pet = heroes[h.type].role === '坦克' ? 1103 : 1101
    return quote(h, pet).reason ? undefined : pet
  }
  if (h.lane === 4 && !h.supportDone && !quote(h, 3865).reason) return 3865
  if (h.items.includes(3867)) {
    const upgrade = heroes[h.type].role === '辅助' ? 3870 : 3869
    if (!quote(h, upgrade).reason) return upgrade
  }

  for (const id of recommend(h.type)) {
    if (h.items.includes(id)) continue
    const missing = new Set()
    const { reason } = quote(h, id, missing)
    if (!reason) return id
    if (reason !== '金币不足') continue
    for (const part of missing) if (!quote(h, part).reason) return part
    return
  }
}
