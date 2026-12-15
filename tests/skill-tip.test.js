import '../tools/testing/guard.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { skillTip } from '../client/skill-tip.js'
import { skillArt } from '../client/ui.js'
import { cooldown, defaultSpells, heroes, kegCapacity, kiteCapacity, kiteSpeed, kiteWeaveCd, manaCost, skillKeys, summoners } from '../shared/data.js'
import { basicValues } from '../shared/basic-values.js'
import {
  artisan, doll, effectBase, effectRatio, effectValue, kite, silk, stars, summonerValues,
} from '../shared/skill-values.js'
import { baseStats } from '../shared/hero-stats.js'

// One legal point per level, starting with a level-one preview before spending any.
const build = [0, 3, 1, 0, 0, 2, 0, 3, 0, 3, 2, 3, 3, 1, 1, 2, 1, 1]
function player(type, spent = 0) {
  const level = Math.max(1, spent)
  const ranks = [0, 0, 0, 0]
  for (const index of build.slice(0, spent)) ranks[index]++
  const { hp: maxHp, mana: maxMana, atk } = baseStats(type, level)
  const h = {
    type, level, ranks, points: level - spent, spells: [...defaultSpells], cd: [0, 0, 0, 0, 0, 0],
    atk, baseAtk: atk, baseHp: maxHp, ap: 0, abilityHaste: 0, items: [], buffs: {},
    maxHp, hp: maxHp, maxMana, mana: maxMana,
  }
  if (type === 5) Object.assign(h, { charges: kegCapacity(ranks[1]), upgrades: [false, false, false], burnCd: 0 })
  if (type === 6) Object.assign(h, { recast: [0, 0, 0, 0], flurry: 0, qTarget: null })
  if (type === 7) Object.assign(h, { recast: [0, 0, 0, 0], returning: false, stars: 0, anchor: null })
  if (type === 8) Object.assign(h, { recast: [0, 0, 0, 0], swaps: kiteCapacity(h), kiteTime: 0, swapRecharge: 0 })
  if (type === 9) h.shards = 0
  return h
}

function text(h, index, expanded = false) {
  const result = skillTip(h, index, expanded).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  assert.doesNotMatch(result, /NaN|undefined|Infinity|\[object Object\]/)
  return result
}

function numberIn(result, value) {
  assert.ok(result.match(/\d+(?:\.\d+)?/g)?.map(Number).includes(value), `Missing ${value} in ${result}`)
}

function check(h, index, name) {
  const brief = text(h, index), full = text(h, index, true)
  assert.match(brief, /Shift/i)
  assert.notEqual(brief, full)
  for (const result of [brief, full]) {
    assert.ok(result.includes(name), `Missing ${name} in ${result}`)
    if (index === 'p') continue
    assert.ok(result.includes(skillKeys[index]), result)
    numberIn(result, +cooldown(h, index).toFixed(2))
    const cost = manaCost(h, index)
    if (cost) numberIn(result, cost)
  }
}

for (const [type, hero] of heroes.entries()) {
  test(`${hero.name} previews passive and all skill ranks from unlearned through level 18`, () => {
    for (let spent = 0; spent <= build.length; spent++) {
      const h = player(type, spent)
      check(h, 'p', hero.passive.name)
      for (let index = 0; index < 4; index++) check(h, index, hero.skills[index].name)
    }
  })
}

test('fixed cooldowns stay in the header while fractional rank reductions appear in the expanded rows', () => {
  for (const [type, slot, seconds] of [[5, 0, 4.5], [6, 3, 8], [6, 1, 8]]) {
    for (const spent of [0, 18]) {
      const tip = text(player(type, spent), slot, true)
      assert.ok(tip.includes(seconds + ' 秒'), tip)
      assert.doesNotMatch(tip, /基础冷却时间/)
    }
  }
  const mage = player(2, 4)
  assert.match(text(mage, 0), /折桂 8\.25 秒 70 法力/)
  assert.match(text(mage, 0, true), /基础冷却时间（秒） \[ 9 \/ 8\.25 \/ 7\.5 \/ 6\.75 \/ 6 \]/)
})

test('both summoner slots follow the selected spell and hero level', () => {
  for (const [i, spell] of summoners.entries()) {
    const other = (i + 1) % summoners.length
    const h = player(6, 18)
    h.spells = [i, other]
    check(h, 4, spell.name)
    h.spells.reverse()
    check(h, 5, spell.name)
  }
  for (const h of [player(0), player(0, 18)]) {
    numberIn(text(h, 5), effectValue(h, summonerValues.heal.heal))
  }
})

test('recasts use the current name and cost, including the two free stages of 星遁', () => {
  for (const index of [0, 1, 3]) {
    const h = player(6, 6)
    h.recast[index] = 3
    if (index === 0) h.qTarget = 5
    check(h, index, heroes[6].skills[index].recast.name)
    assert.match(text(h, index), new RegExp(manaCost(h, index) + '\\s*能量'))
  }
  const h = player(7, 5)
  const firstCost = new RegExp(manaCost(h, 0) + '\\s*法力')
  h.anchor = { x: 12, y: 12 }
  h.recast[0] = 5
  check(h, 0, '星遁')
  assert.doesNotMatch(text(h, 0), firstCost)
  h.returning = true
  check(h, 0, '归轨')
  assert.doesNotMatch(text(h, 0), firstCost)
})

test('current values respond to stats while expanded rows retain the base progression', () => {
  const h = player(7, 5)
  const spec = stars.Q.damage, rank = h.ranks[0], baseAtk = h.atk
  numberIn(text(h, 0), effectBase(spec, rank))
  h.atk += 60
  h.abilityHaste = 25
  numberIn(text(h, 0), Math.round(effectValue({ ...h, baseAtk }, spec, rank)))
  numberIn(text(h, 0), cooldown(h, 0))
  const full = text(h, 0, true)
  assert.match(full, new RegExp(Math.round(100 * effectRatio(spec, rank)) + '\\s*%'))
  assert.match(full, new RegExp([1, 2, 3, 4, 5].map(i => effectBase(spec, i)).join('\\D+')))
  const mage = player(2)
  numberIn(text(mage, 0), effectValue(mage, basicValues[2].Q.damage))
  mage.ap = 100
  numberIn(text(mage, 0), effectValue(mage, basicValues[2].Q.damage))
  const healer = player(5, 2)
  healer.hp -= 400
  numberIn(text(healer, 3), effectValue(healer, artisan.W.heal))
})

test('borrowed skills use the copied kit and reduce damage without lowering shields', () => {
  for (const [type, hero] of heroes.entries()) {
    if (type === 9) continue
    const form = { ...player(type, 18), owner: 0, maskDamage: 0.6 }
    for (let index = 0; index < 4; index++) {
      check(form, index, hero.skills[index].name)
      assert.ok(skillTip(form, index).includes(skillArt(type, index)))
    }
  }
  const mask = { ...player(2, 9), owner: 0, maskDamage: 0.6, ap: 70 }
  const full = text(mask, 3, true)
  const { damage, shield } = basicValues[2].W
  numberIn(full, Math.round(effectValue(mask, damage, mask.ranks[3]) * mask.maskDamage))
  numberIn(full, Math.round(effectValue(mask, shield, mask.ranks[3])))
  assert.match(full, /× 60%/)
})

test('绫鸢 displays independent mark cooldown, empowered attack, healing and individual feather values', () => {
  const h = player(8, 11)
  h.atk += 50
  h.maxHp += 350
  const passive = text(h, 'p', true)
  assert.match(passive, /同一敌人.*双印.*同时刷新穿梭和回风/)
  numberIn(passive, +kiteWeaveCd(h).toFixed(2))
  assert.match(passive, /40%～80%/)
  const [q, , r, w] = h.ranks
  numberIn(text(h, 0), Math.round(effectValue(h, kite.Q.bonus, q)))
  numberIn(text(h, 0), 100 * heroes[8].skills[0].slow[q - 1])
  numberIn(text(h, 3), Math.round(effectValue(h, kite.W.heal, w)))
  const field = text(h, 2, true)
  numberIn(field, Math.round(effectValue(h, kite.R.damage, r)))
  numberIn(field, Math.round(effectValue(h, kite.R.heal, r)))
  assert.match(field, /减伤 15%/)
  assert.match(field, /单枚碎片伤害/)
  assert.match(field, /储存上限.*2 \/ 3 \/ 4/)
})

test('绫鸢 can swap at rank zero and shares E charges, art and flight speed with R while in the field', () => {
  const fresh = player(8)
  const initial = text(fresh, 1)
  assert.doesNotMatch(initial, /未学习|请先学习/)
  assert.match(initial, /换位 1 \/ 1.*暂无纸身.*充能 10 秒/)
  numberIn(initial, kiteSpeed(0))
  const h = player(8, 18)
  Object.assign(h, { kiteField: { x: 4, y: 4 }, kiteTime: 8.4, swaps: 0, swapRecharge: 6.5, abilityHaste: 25 })
  h.recast[2] = h.kiteTime
  numberIn(text(h, 'p', true), 2)
  for (const index of [1, 2]) {
    const detail = text(h, index, true)
    assert.match(detail, /牵丝.*换位 0 \/ 4.*6\.5 秒后补充.*风阵剩余 8\.4 秒/)
    assert.match(detail, /充能 8 秒/)
    assert.doesNotMatch(detail, /法力|物理伤害|作用半径|路径宽度/)
    assert.match(skillTip(h, index), /s8-1b\.webp/)
    numberIn(detail, kiteSpeed(h.ranks[1]))
  }
  h.swaps++
  assert.match(text(h, 2), /换位 1 \/ 4/)
})

test('绛离 uses distinct abilities, icons and damage for the human and puppet forms', () => {
  const h = player(9, 18)
  h.atk += 85
  h.shards = 117
  h.abilityHaste = 35
  const puppet = { ...h, owner: 0, ownerBonusHp: 400, recast: [0, 0, 0, 0] }
  assert.match(text(h, 'p'), /117 \/ 150/)
  for (const [i, skill] of heroes[9].puppetSkills.entries()) {
    check(puppet, i, skill.name)
    assert.ok(skillTip(puppet, i).includes(`s9-${i}b.webp`))
    assert.ok(skillTip(h, i).includes(`s9-${i}.webp`))
    if (skill.cdPerRank) {
      const series = Array.from({ length: i === 2 ? 3 : 5 }, (_, rank) => skill.cd - rank * skill.cdPerRank)
      assert.match(text(puppet, i, true), new RegExp(series.join('\\D+')))
    }
  }
  numberIn(text(h, 0), Math.round(effectValue(h, silk.Q.damage, h.ranks[0])))
  numberIn(text(puppet, 0), Math.round(effectValue(puppet, doll.Q.damage, puppet.ranks[0])))
  numberIn(text(puppet, 0), Math.round(effectValue(puppet, doll.Q.shield, puppet.ranks[0])))
  assert.match(text(puppet, 0, true), /本体额外生命/)
  assert.match(text(puppet, 1), /物理伤害/)
  assert.match(text(h, 1), new RegExp(silk.E.missing * 100 + '%'))
  assert.match(text(h, 3), new RegExp(silk.W.repeat * 100 + '%'))
  puppet.recast[1] = 2.8
  check(puppet, 1, heroes[9].puppetSkills[1].recast.name)
  assert.match(text(puppet, 1), /二段剩余 2\.8 秒/)
  assert.match(skillTip(puppet, 1), /s9-1b\.webp/)
  assert.match(text(puppet, 1), /魔法伤害/)
  numberIn(text(puppet, 1), Math.round(effectValue(puppet, doll.E.pulse, puppet.ranks[1])))
  puppet.recast[1] = 0
  puppet.binding = 1
  for (const index of [2, 3]) {
    const bound = text(puppet, index, true)
    assert.match(bound, /接管本体/)
    assert.doesNotMatch(bound, /路径宽度|伤害/)
  }
})
