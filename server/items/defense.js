import { heroes } from '../../shared/data.js'
import { stopDash } from '../tide.js'

const lifelines = [2525, 3040, 3053, 3155, 3156, 6673]
const spellWards = [3102, 3814, 4632]
const ranged = h => !!heroes[h.type].projectileSpeed
const byLevel = (h, min, max) => min + (max - min) * (h.level - 1) / 17
const bonusHp = h => h.maxHp - h.baseHp
const bonusAtk = h => Math.max(0, h.atk - h.baseAtk)

export function stats(h, s) {
  const { gear, items, now } = h
  if (items.includes(3053)) s.atk += 0.5 * h.baseAtk
  if (items.includes(2525) && gear.surgeUntil > now) {
    s.hp += gear.surgeHealth
    s.movePct += 0.1
    s.tenacity += 0.25 * (1 - s.tenacity)
    s.sizePct += 0.15
  }
  if (items.includes(3156) && gear.mawUntil > now) s.omnivamp += 0.1
  if (items.includes(4401) && gear.forceStacks === 8 && gear.forceUntil > now) {
    s.mr += 70
    s.movePct += 0.06
  }
  if (items.includes(6665) && now - h.fightStart >= 5 && now - h.fightLast < 5) {
    s.armor *= 1.3
    s.mr *= 1.3
  }
}

export function leech(sim, h, amount) {
  if (!h.hp || amount <= 0) return
  const overflow = h.items.includes(3072) ? sim.healAmount(h, h, amount) - (h.maxHp - h.hp) : 0
  sim.heal(h, h, amount)
  // Healing already applied the power multiplier. Only shield reduction remains.
  const excess = Math.round(overflow * (1 - (h.gear.shieldCut || 0)))
  if (excess <= 0) return
  const layers = h.gear.barriers ??= []
  let shield = layers.find(b => b.id === 3072)
  if (!shield) layers.push(shield = { id: 3072, amount: 0, until: Infinity })
  const cap = 165 + 15 * Math.max(0, h.level - 8)
  shield.amount = Math.min(cap, shield.amount + excess)
}

// Damage-specific shields must not overwrite each other or the hero's own shield.
// Consume the earliest-expiring compatible shield first.
export function barrier(sim, h, id, value, duration, type, source = h) {
  const layers = h.gear.barriers ??= []
  const amount = Math.round(sim.shieldAmount(source, h, value, type))
  const layer = { id, type, amount, until: sim.time + duration }
  if (id === 3053 || id === 3190) layer.decay = amount / duration
  const index = layers.findIndex(b => b.id === id)
  if (id === 3190 && index >= 0 && layers[index].amount > amount) return null
  if (index < 0) layers.push(layer)
  else layers[index] = layer
  layers.sort((a, b) => a.until - b.until)
  return layer
}

export function shields(h, type) {
  let total = 0
  if (h.gear.barriers) {
    for (const b of h.gear.barriers) {
      if (!type || !b.type || b.type === type) total += b.amount
    }
  }
  return total
}

export function absorb(h, type, damage) {
  if (!h.gear.barriers) return 0
  let absorbed = 0
  for (const b of h.gear.barriers) {
    if (b.type && b.type !== type) continue
    const part = Math.min(b.amount, damage - absorbed)
    if (b.decay && part) b.decay *= 1 - part / b.amount
    b.amount -= part
    absorbed += part
    if (absorbed === damage) break
  }
  return absorbed
}

function healOverTime(sim, h, id, total, seconds) {
  const life = h._life
  const ticks = seconds * 2
  for (let i = 1; i <= ticks; i++) {
    const part = Math.round(i * total / ticks) - Math.round((i - 1) * total / ticks)
    sim.after(i / 2, () => {
      if (h.hp && h._life === life && !h.gear.reviveUntil && h.items.includes(id)) sim.heal(h, h, part)
    })
  }
}

function lifeline(sim, h, amount, type) {
  const { gear } = h
  const id = h.items.find(i => lifelines.includes(i))
  if (!id || lifelines.some(i => h.gearCd[i])) return
  if ((id === 3155 || id === 3156) && type !== 'magic') return
  const healthLoss = Math.round(amount) - h.shield - shields(h, type)
  if (healthLoss <= 0 || h.hp - healthLoss >= 0.3 * h.maxHp) return
  h.gearCd[id] = 90
  switch (id) {
    case 2525: {
      gear.surgeHealth = Math.round(byLevel(h, 100, 300))
      gear.surgeUntil = sim.time + 5
      sim.refresh(h)
      const healing = byLevel(h, 100, 400) + 1.75 * (h.gearStats.armor + h.gearStats.mr)
      healOverTime(sim, h, id, healing, 5)
      break
    }
    case 3040:
      if (!heroes[h.type].energy) barrier(sim, h, id, 0.18 * h.maxMana, 3)
      break
    case 3053:
      barrier(sim, h, id, 0.6 * bonusHp(h), 4.5)
      break
    case 3155:
      barrier(sim, h, id, byLevel(h, 110, 280) * (ranged(h) ? 0.75 : 1), 2.5, 'magic')
      break
    case 3156:
      barrier(sim, h, id, (200 + 1.5 * bonusAtk(h)) * (ranged(h) ? 0.75 : 1), 3, 'magic')
      gear.mawUntil = sim.time + 5
      sim.refresh(h)
      break
    case 6673:
      barrier(sim, h, id, (400 + 30 * Math.max(0, h.level - 8)) * (ranged(h) ? 0.8 : 1), 3)
      break
  }
}

// Each hit owns three payments. Clearing the current batch cancels only the
// unpaid portion and cannot erase damage incurred after the takedown.
function deferDamage(sim, src, h, amount) {
  const batch = h.gear.bleedBatch ??= {}
  const delay = Math.round(amount * (ranged(h) ? 0.1 : 0.3))
  for (let i = 1; i <= 3; i++) {
    const part = Math.round(delay * i / 3) - Math.round(delay * (i - 1) / 3)
    if (!part) continue
    sim.after(i, () => {
      if (h.hp && h.gear.bleedBatch === batch)
        sim.damage(src, h, part, true, 0, { kind: 'bleed', type: 'true' })
    })
  }
  return amount - delay
}

export function incoming(sim, src, h, amount, ctx) {
  if (ctx.type !== 'true') {
    if (ctx.crit && h.items.includes(3143)) amount *= 0.7
    if (ctx.kind === 'attack') {
      if (src.kind !== 'tower' && (h.items.includes(3047) || h.items.includes(3174))) amount *= 0.9
      if (h.items.includes(3082)) amount -= Math.min(15, amount * 0.2)
    }
    if (h.items.includes(6333)) amount = deferDamage(sim, src, h, amount)
  }
  if (h.owner == null) lifeline(sim, h, amount, ctx.type)
  return amount
}

function wardCooldown(h) {
  const id = h.items.find(i => spellWards.includes(i))
  if (!id) return false
  for (const ward of spellWards) delete h.gearCd[ward]
  h.gearCd[id] = id === 4632 ? 60 : 40
  return true
}

export function blockSpell(sim, src, h) {
  // Control belongs to the hit just resolved. Two spells from one caster
  // can arrive on the same simulation step, but the ward only stops one.
  if (justBlocked(sim, src, h)) delete h.gear.blockedAt
  if (src.kind !== 'hero' || src.team === h.team || spellWards.some(i => h.gearCd[i])) return false
  if (!wardCooldown(h)) return false
  h.gear.blockedAt = sim.time
  h.gear.blockedSource = src.id
  return true
}

export function justBlocked(sim, src, h) {
  return h.gear?.blockedAt === sim.time && h.gear.blockedSource === src?.id
}

function stackForce(sim, h, count) {
  const g = h.gear
  g.forceStacks = Math.min(8, (g.forceUntil > sim.time ? g.forceStacks : 0) + count)
  g.forceUntil = sim.time + 7
  if (g.forceStacks === 8) sim.refresh(h)
}

export function immobilize(sim, src, h) {
  if (src?.kind === 'hero' && src.team !== h.team && h.items?.includes(4401)) stackForce(sim, h, 2)
}

export function hit(sim, h, t) {
  if (t.kind !== 'hero') return
  if (h.gear.forceUntil > sim.time) h.gear.forceUntil = sim.time + 7
  if (h.gear.mawUntil > sim.time) h.gear.mawUntil = sim.time + 5
}

export function hurt(sim, src, h, dealt, ctx) {
  const { gear, items } = h
  if (ctx.kind === 'attack' && src.kind !== 'tower' && (items.includes(3075) || items.includes(3076))) {
    if (src.kind === 'hero') src.buffs.grievous = 3
    sim.itemDamage(h, src, items.includes(3075) ? 20 + 0.1 * h.gearStats.armor : 10, 'magic')
  }
  if (!h.hp) return
  if (ctx.type === 'magic' && items.includes(2504)) {
    h.gearCd[2504] = 15
    gear.refillRookern = true
  }
  if (src.kind !== 'hero') return
  if (spellWards.some(i => h.gearCd[i])) wardCooldown(h)
  if (gear.mawUntil > sim.time) gear.mawUntil = sim.time + 5
  if (ctx.type === 'magic' && items.includes(4401)) {
    // A multi-hit spell contributes at most once per second per cast.
    const slot = ctx.kind === 'spell' ? ctx.slot : null
    const key = src.id * 4 + slot
    if (slot == null || !(gear.forceSpells?.[key] > sim.time)) {
      if (slot != null) (gear.forceSpells ??= {})[key] = sim.time + 1
      stackForce(sim, h, 1)
    }
  }
  const boots = ctx.type === 'magic' ? 3173 : ctx.type === 'physical' ? 3174 : null
  if (boots && items.includes(boots) && !h.gearCd[boots]) {
    const value = 100 + 10 * Math.max(0, h.level - 8) + 0.08 * bonusHp(h)
    barrier(sim, h, boots, value, 5, ctx.type)
    h.gearCd[boots] = 15
  }
}

export function kill(sim, h, t) {
  if (!h.hp || t.kind !== 'hero' || !h.items.includes(6333)) return
  if (!(t._hitBy.get(h.id) >= sim.time - 3)) return
  h.gear.bleedBatch = null
  healOverTime(sim, h, 6333, 0.75 * bonusAtk(h), 2)
}

export function revive(sim, h) {
  if (!h.items.includes(3026) || h.gearCd[3026]) return false
  h.hp = 1
  h.gearCd[3026] = 304
  h.gear.reviveUntil = sim.time + 4
  h.untargetable = 4
  h.stun = h.root = h.recall = h._slow = h._slowTime = h.tideSlow = 0
  h._swing = h._windup = h.target = null
  h._input.casts.clear()
  stopDash(h)
  return true
}

export function death(sim, h) {
  const g = h.gear
  g.barriers = g.bleedBatch = g.forceSpells = null
  g.forceStacks = g.forceUntil = g.mawUntil = g.surgeUntil = g.reviveUntil = 0
  wardCooldown(h)
}

export function tick(sim, h) {
  const { items, gear } = h
  if (!h.hp) return
  if (gear.reviveUntil) {
    if (gear.reviveUntil > sim.time) return
    gear.reviveUntil = 0
    h.hp = 1
    h.mana = h.maxMana
    sim.heal(h, h, Math.round(h.baseHp * 0.5) - 1)
  }
  if (gear.barriers) {
    for (let i = gear.barriers.length - 1; i >= 0; i--) {
      const b = gear.barriers[i]
      if (b.decay) b.amount = Math.min(b.amount, Math.round((b.until - sim.time) * b.decay))
      // A completed jungle quest and allied team shields do not occupy a slot.
      const removed = b.id !== 3190 && b.id !== 1103 && !items.includes(b.id)
      if (b.until <= sim.time || b.amount <= 0 || removed) gear.barriers.splice(i, 1)
    }
  }
  if (items.includes(2504) && !h.gearCd[2504] && (gear.refillRookern || !gear.barriers?.some(b => b.id === 2504))) {
    barrier(sim, h, 2504, 0.15 * h.maxHp, Infinity, 'magic')
    gear.refillRookern = false
  }
  if (gear.forceStacks && !items.includes(4401)) gear.forceStacks = gear.forceUntil = 0
  if (gear.surgeUntil && !items.includes(2525)) gear.surgeUntil = 0
  if (gear.mawUntil && !items.includes(3156)) gear.mawUntil = 0
}
