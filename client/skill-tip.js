import { heroes, skillKeys, skillFor, manaCost, cooldown, canLearn, starLimit, kegCapacity, kiteCapacity, kiteSpeed, isDoll } from '../shared/data.js'
import { basicValues } from '../shared/basic-values.js'
import {
  artisan, tide, stars, kite, silk, doll, summonerValues, smiteValue, effectBase, effectRatio, effectValue, tideSlow, tideVamp,
} from '../shared/skill-values.js'
import { icon, skillArt } from './ui.js'
import { skillText } from './skill-text.js'

const values = [...basicValues, artisan, tide, stars, kite, silk]
const stats = { atk: '攻击力', bonusAtk: '额外攻击力', bonusHp: '额外生命', ownerBonusHp: '本体额外生命', maxHp: '最大生命', ap: '法强', level: '英雄等级' }
const effects = {
  physical: ['物理伤害', 'sword'], magic: ['魔法伤害', 'star'], pure: ['真实伤害', 'attack'],
  attack: ['攻击力', 'sword'], heal: ['生命', 'flower'], shield: ['护盾', 'shield'], guard: ['点', 'shield'],
}
const labels = { damage: '基础伤害', bonus: '强化普攻附伤', pulse: '每次束缚伤害', rim: '触边伤害', guard: '抵挡上限', heal: '基础治疗', shield: '基础护盾' }
const percent = n => +(n * 100).toFixed(2) + '%'

function damageKind(type, key, spell) {
  if (spell || (type === 5 && key === 'p')) return 'pure'
  if ([2, 3, 4].includes(type) || (type === 5 && key === 'R') || (type === 6 && key === 'E')) return 'magic'
  return 'physical'
}

function formula(spec, rank, count, multiplier) {
  const terms = []
  const base = effectBase(spec, rank) * count
  if (base) terms.push(base)
  if (spec.levelGrowth) terms.push(`${spec.levelGrowth} × (等级 − 1) / 17`)
  if (spec.stat) {
    const coefficient = effectRatio(spec, rank) * count
    const ratio = spec.stat === 'level' ? (coefficient === 1 ? '' : coefficient + ' × ') : percent(coefficient)
    terms.push(`<span class="scale-${spec.stat}">${ratio}${stats[spec.stat]}</span>`)
  }
  if (spec.missingHp) terms.push(percent(spec.missingHp) + '已损生命')
  if (spec.maxHp) terms.push(percent(spec.maxHp) + '最大生命')
  if (terms.length === 1 && base && multiplier === 1) return ''
  const modifier = multiplier === 1 ? '' : ` × ${percent(multiplier)}`
  return ` <span class="skill-formula">= (${terms.join(' + ')})${modifier}</span>`
}

function numbers(h, key, rank, spell, specs, expanded) {
  // Five cuts snapshots the full-stack attack bonus before spending the marks.
  const full = h.type === 7 && key === 'R' && h.stars < starLimit
  const hero = full ? { ...h, atk: h.atk + effectValue(h, stars.p.attack) } : h
  const result = {}
  for (const [name, spec] of Object.entries(specs)) {
    if (typeof spec === 'number') {
      result[name] = percent(spec)
      continue
    }
    const damaging = name === 'damage' || name === 'rim' || name === 'bonus'
    const kind = damaging ? damageKind(h.type, key, spell) : name === 'pulse' ? 'magic' : name
    const [label, glyph] = effects[kind]
    const count = spell === 'ignite' ? 5 : 1
    const multiplier = damaging && !spell ? h.maskDamage ?? 1 : 1
    const amount = Math.round(effectValue(hero, spec, rank) * count * multiplier)
    const sum = expanded ? formula(spec, rank, count, multiplier) : ''
    result[name] = ` <span class="skill-${kind}"><b>${amount}</b>${sum}<span class="skill-unit">${icon(glyph)}${label}</span></span>`
  }
  return result
}

function progression(h, index, rank, specs) {
  const def = heroes[h.type]
  const skill = (isDoll(h) ? def.puppetSkills : def.skills)[index]
  const rows = []
  function row(label, getValue) {
    const series = Array.from({ length: index === 2 ? 3 : 5 }, (_, i) => {
      const n = i + 1
      return n === rank ? `<b>${getValue(n)}</b>` : getValue(n)
    })
    rows.push(`<div><span>${label}</span><span>[ ${series.join(' / ')} ]</span></div>`)
  }
  for (const [name, spec] of Object.entries(specs)) {
    if (!spec.growth) continue
    const label = h.type === 8 && index === 2 ? (name === 'damage' ? '单枚碎片伤害' : '每半秒治疗') : labels[name]
    row(label, n => effectBase(spec, n))
  }
  if (skill.charges) {
    row('焰灯上限', kegCapacity)
    row('减速幅度', n => (30 + 10 * n) + '%')
  }
  if (h.type === 6 && index === 2) row('撞击额外生命加成', n => (9 + 3 * n) + '%')
  if (h.type === 6 && index === 3) row('全能吸血', n => tideVamp(n) + '%')
  if (h.type === 6 && index === 1) row('减速幅度', n => tideSlow(n) + '%')
  if (h.type === 8 && index === 0) row('减速幅度', n => percent(skill.slow[n - 1]))
  if (h.type === 8 && index === 1) row('换位速度（米/秒）', kiteSpeed)
  if (h.type === 8 && index === 2) {
    row('减伤幅度', n => percent(skill.reduction[n - 1]))
    row('换位储存上限', n => n + 1)
  }
  if (isDoll(h) && index === 0) row('本体移速加成', n => (25 + 5 * n) + '%')
  if (skill.manaPerRank) row('法力消耗', n => skill.mana + (n - 1) * skill.manaPerRank)
  if (skill.cdPerRank) row(skill.charges ? '基础充能时间（秒）' : '基础冷却时间（秒）', n => skill.cd - (n - 1) * skill.cdPerRank)
  return rows.length ? `<div class="skill-levels">${rows.join('')}</div>` : ''
}

function status(h, index, s) {
  if (index === 'p') {
    if (h.type === 9) return `魂片 ${h.shards} / ${s.cap}`
    if (h.type === 8 && h.weaveCd) return `冷却剩余 ${h.weaveCd.toFixed(1)} 秒`
    if (h.type === 7) return `星印 ${h.stars} / ${starLimit}`
    if (h.type === 6 && h.flurry) return `强化普攻剩余 ${h.flurry} 次`
    if (h.type === 5 && h.burnCd) return `冷却剩余 ${Math.ceil(h.burnCd)} 秒`
    return ''
  }
  if (s.spell) return ''
  const rank = h.ranks[index]
  const parts = []
  if (h.maskDamage) parts.push(`化身伤害 ${percent(h.maskDamage)}`)
  if (!rank && !s.swap) parts.push('未学习 · 1 级预览')
  if (index === 2 && h.level < 6) parts.push('6 级可学习')
  if (!h.maskDamage && canLearn(h, index)) parts.push(`Ctrl + ${skillKeys[index]} ${rank || s.swap ? '升级' : '学习'}`)
  if (s.swap) {
    parts.push(`换位 ${h.swaps} / ${kiteCapacity(h)}`)
    if (h.swapRecharge) parts.push(`${h.swapRecharge.toFixed(1)} 秒后补充`)
    parts.push(h.kiteTime ? `${h.kiteField ? '风阵' : '纸身'}剩余 ${h.kiteTime.toFixed(1)} 秒` : '暂无纸身')
  } else if (h.recast?.[index]) parts.push(`${h.returning ? '三' : '二'}段剩余 ${h.recast[index].toFixed(1)} 秒`)
  if (index === 0 && h.kiteEmpower) parts.push(`强化普攻剩余 ${h.kiteEmpower.toFixed(1)} 秒`)
  if (s.charges && rank) {
    parts.push(`焰灯 ${h.charges} / ${kegCapacity(rank)}`)
    if (h.recharge) parts.push(`${Math.ceil(h.recharge)} 秒后补充`)
  }
  if (h.type === 7 && index === 2) parts.push(`星印 ${h.stars} / ${starLimit}`)
  return parts.join('　')
}

function header(h, index, s, key) {
  const passive = index === 'p'
  const alt = s.second || (index < 4 && isDoll(h))
  const art = skillArt(h.type, alt ? index + 'b' : index, h.spells)
  const title = passive ? s.name : `[${key}] ${s.name}`
  const meta = status(h, index, s)
  let timing = ''
  if (!passive) {
    const cost = manaCost(h, index)
    const resource = cost ? cost + (heroes[h.type].energy ? ' 能量' : ' 法力') : ''
    const seconds = +cooldown(h, s.swap ? 1 : index).toFixed(2)
    timing = `<div class="skill-cost">${s.charges || s.swap ? '充能 ' : ''}${seconds} 秒${icon('clock')}<div>${resource}</div></div>`
  }
  return `<div class="skill-head"><img src="${art}" alt=""><div><strong>${title}</strong>${meta ? `<div class="skill-meta">${meta}</div>` : ''}</div>${timing}</div>`
}

function details(h, index, skill, note) {
  const lines = []
  if (note) lines.push(note)
  if (skill.spell) lines.push(`召唤师技能　基础冷却 ${skill.cd} 秒`)
  if (h.type === 6 && skill.recast) lines.push(`3 秒内可再次施放，消耗 ${skill.recast.mana} 能量。`)
  const range = []
  if (skill.range) range.push(h.type === 5 && index === 2 ? '全图施放' : `施法距离 ${skill.range} 米`)
  const selfBuff = (h.type === 5 && index === 3) || (h.type === 7 && index === 1) ||
    (h.type === 9 && !isDoll(h) && index === 2)
  const path = (h.type === 8 && index === 0) ||
    (h.type === 9 && (index === 0 || (isDoll(h) && (index === 2 || index === 3))))
  if (path) range.push(`路径宽度 ${2 * skill.radius} 米`)
  const area = !path && !skill.spell && !skill.target && !skill.second && !skill.swap && !selfBuff &&
    (skill.mode === 'self' || (skill.mode === 'circle' && !skill.window) || (h.type === 1 && index === 1))
  if (area || (isDoll(h) && skill.second)) range.push(`作用半径 ${skill.radius} 米`)
  if (skill.spell === 'heal') range.push(`治疗半径 ${skill.radius} 米`)
  if (range.length) lines.push(range.join('　'))
  return lines.length ? `<div class="skill-note">${lines.join('<br>')}</div>` : ''
}

export function skillTip(h, index, expanded) {
  const passive = index === 'p'
  const key = passive ? 'p' : skillKeys[index]
  const s = passive ? heroes[h.type].passive : skillFor(h, index)
  const rank = s.swap ? h.ranks[1] : h.ranks[index] || 1
  const kit = isDoll(h) ? doll : values[h.type]
  const handoff = isDoll(h) && h.binding && (index === 2 || index === 3)
  let specs = s.spell ? summonerValues[s.spell] || {} : kit[s.swap ? 'E' : key]
  if (handoff) specs = {}
  if (s.spell === 'smite') specs = { damage: smiteValue(h) }
  const v = numbers(h, key, rank, s.spell, specs, expanded)
  const [body, note] = skillText(h, key, rank, s, v)
  let footer = '<div class="skill-hint">按住 <b>[Shift]</b> 键显示更多信息</div>'
  if (expanded) {
    footer = handoff ? '' : details(h, index, s, note)
    if (!passive && !s.spell) footer += progression(h, s.swap ? 1 : index, rank, specs)
  }
  return header(h, index, s, key) + `<div class="skill-body">${body}</div>` + footer
}
