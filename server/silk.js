import { heroes, cooldown, isDoll, skillKeys } from '../shared/data.js'
import { contact, destination, distSq, inside, mobile } from '../shared/aim.js'
import { dollPull, silkLines, silkRadius } from '../shared/silk.js'
import { silk, doll, effectValue } from '../shared/skill-values.js'
import { fighter, freshInput, train } from './fighter.js'
import { cancelAttack } from './attacks.js'
import { lift } from './kick.js'
import { resetTide } from './tide.js'
import { resetStars } from './stars.js'
import { resetKite, stopKiteFlight } from './kite.js'
import { justBlocked } from './items/defense.js'

const { skills, puppetSkills, passive } = heroes[9]
const [throwDoll, cross, escape] = skills
const [, bind] = puppetSkills
const remaining = (s, dt) => s > dt + 1e-7 ? s - dt : 0
const enemy = (h, u) => u.hp > 0 && u.team !== h.team && !u.untargetable && mobile(u)
const point = u => ({ x: u.x, y: u.y })

export function gatherShard(sim, actor, target) {
  if (target.kind !== 'hero' || target.owner != null) return
  const h = actor.owner == null ? actor : sim.byId.get(actor.owner)
  h.shards = Math.min(passive.cap, h.shards + 3)
  sim.heal(h, h, effectValue(h, silk.p.heal))
}

function clearOrders(actor) {
  cancelAttack(actor)
  actor.target = null
  actor._input = freshInput()
}

// A mask changes the kit on the same targetable unit. Keep its incoming
// projectiles, crowd control and health fraction, never the enemy's inputs.
function endKit(sim, p) {
  clearOrders(p)
  if (p.type === 6) resetTide(p)
  if (p.type === 7) resetStars(p)
  if (p.type === 8) {
    stopKiteFlight(p)
    resetKite(p)
  }
  if (p.type === 5) {
    for (const lamp of sim.units) if (lamp.kind === 'keg' && lamp.owner === p.id) lamp.hp = 0
  }
  p._windup = null
}

function wear(sim, h, p, target) {
  const fraction = p.hp / p.maxHp
  const changed = target || p.type !== 9
  if (p.recast?.[1] && isDoll(p)) h._dollCd[1] = cooldown(p, 1)
  endKit(sim, p)
  const type = target?.type ?? 9
  const kit = target ? fighter(h.id, { hero: type, lane: h.lane, spells: h.spells }) : null
  const level = h.level
  // The copied kit has the wearer's level, including when borrowing from
  // an untrained dummy. The enemy's inventory is read only at transformation.
  if (target) {
    kit.autoLearn = true
    kit.points = kit.level = level
    train(kit)
    h.shards -= passive.cost
    h.maskTarget = null
  }
  const gear = target ?? h
  Object.assign(p, {
    type, level, name: target ? heroes[type].name + '·偶' : '绛离·偶',
    items: gear.items.slice(), stacks: gear.stacks.slice(), gear: {}, gearCd: target ? {} : h.gearCd,
    cd: target ? kit.cd : h._dollCd, ranks: target ? kit.ranks : h.ranks,
    recast: kit?.recast ?? [0, 0, 0, 0], _empowered: null, _hits: 0,
    _haste: 0, _hasteTime: 0, _bladeUntil: 0, _castLock: 0.1, untargetable: 0,
    maskTime: target ? passive.duration : 0,
    maskDamage: target ? Math.min(0.7, 0.5 + Math.floor((h.atk - h.baseAtk) / 15) / 100) : undefined,
    ownerBonusHp: h.maxHp - h.baseHp,
  })
  if (type === 5) Object.assign(p, {
    charges: kit.charges, recharge: 0, burnCd: 0, silver: 0, upgrades: target.upgrades.slice(),
  })
  if (type === 6) Object.assign(p, { _echo: [], flurry: 0, flurryTime: 0, qTarget: null, _tideCd: kit._tideCd })
  if (type === 7) resetStars(p)
  if (type === 8) resetKite(p)
  sim.refresh(p)
  p.hp = Math.max(1, Math.round(p.maxHp * fraction))
  p.mana = target ? p.maxMana : h.mana
  if (changed) sim.after(0, () => {
    if (p.hp && p.type === type) sim.emit('mask', { src: p.id, owner: h.id, type: 9, ...point(p) })
  })
}

export function chooseMask(sim, h, id) {
  const p = h._puppet
  if (id === null) h.maskTarget = null
  if (!h.hp || h.backlash || (p && (h.puppetId == null || p.binding || p.stun || p.airborne || p.untargetable))) return
  if (id === null) {
    if (p?.maskTime) wear(sim, h, p)
    return
  }
  const target = sim.byId.get(id)
  if (!Number.isInteger(id) || target?.kind !== 'hero' || target.owner != null || target.type === 9 ||
      target.team === h.team || h.shards < passive.cost || p?.maskTime) return
  if (p) wear(sim, h, p, target)
  else h.maskTarget = h.maskTarget === id ? null : id
}

function deploy(sim, h, end) {
  clearOrders(h)
  const p = sim.add({
    ...fighter(h.id, { hero: 9, spells: h.spells, lane: h.lane, difficulty: h.difficulty }),
    ...end, owner: h.id, angle: h.angle, now: sim.time, attackCd: h.attackCd,
    points: 0, leash: 0, binding: 0, bot: h.bot,
  })
  h._puppet = p
  h.puppetId = p.id
  wear(sim, h, p, sim.byId.get(h.maskTarget))
  p._castLock = throwDoll.recovery
}

function handBack(h, p) {
  if (h.puppetId == null) return
  h.puppetId = null
  clearOrders(p)
  clearOrders(h)
  h.attackCd = p.attackCd
  h._castLock = 0.1
}

function cleanse(h) {
  h.stun = h.root = h.tideSlow = h._slow = h._slowTime = 0
}

export function dismiss(sim, h, broken = false) {
  const p = h._puppet
  if (!p) return
  if (p.recast?.[1] && isDoll(p)) h._dollCd[1] = cooldown(p, 1)
  handBack(h, p)
  endKit(sim, p)
  p._life++
  p.hp = 0
  h._puppet = null
  if (broken && h.hp) {
    sim.emit('breakPuppet', { src: p.id, owner: h.id, type: 9, ...point(p) })
    h.cd[0] = cooldown(h, 0)
    h.backlash = 1.5
    h.stun = Math.max(h.stun, h.backlash)
    h.recall = 0
    h._windup = null
    clearOrders(h)
    sim.reveal(1 - h.team, h, 1, h.backlash)
  }
}

export function resetSilk(sim, h, refill = false) {
  dismiss(sim, h)
  h.maskTarget = h._reappear = null
  h.backlash = 0
  if (refill) {
    h._dollCd.fill(0)
    h.shards = passive.cost
    h.stun = h._castLock = 0
  }
}

function hit(sim, actor, u, amount, slot, type = 'physical') {
  sim.damage(actor, u, amount, false, 0, { kind: 'spell', type, slot, area: true })
  return u.hp && !justBlocked(sim, actor, u)
}

function sweep(sim, actor, from, to, slot, rank) {
  const def = isDoll(actor) ? puppetSkills[slot] : throwDoll
  const values = isDoll(actor) ? doll : silk
  const amount = effectValue(actor, values[skillKeys[slot]].damage, rank)
  for (const u of sim.units) {
    if (!enemy(actor, u) || contact(u, from, to, def.radius) === Infinity) continue
    if (hit(sim, actor, u, amount, slot) && slot === 0) lift(sim, actor, u, 0.5)
  }
}

function threads(sim, h, slot, origin, end, rank) {
  const fan = slot === 3
  const lines = silkLines(origin, end, slot)
  const amount = effectValue(h, (fan ? silk.W : silk.E).damage, rank)
  if (!fan && !h.root) Object.assign(h, destination(h, { mode: 'dash', range: cross.retreat },
    -Math.cos(h.angle), -Math.sin(h.angle)))
  for (const u of sim.units) {
    if (!enemy(h, u)) continue
    const n = lines.filter(([a, b]) => contact(u, a, b, silkRadius) < Infinity).length
    if (!n) continue
    const extra = n === 2 && !fan ? silk.E.missing * (u.maxHp - u.hp) : 0
    const damage = fan ? amount * (1 + silk.W.repeat * (n - 1))
      : amount * n + (u.kind === 'monster' ? Math.min(extra, 200) : extra)
    if (hit(sim, h, u, damage, slot) && !fan && n === 2) sim.slow(u, 0.4, 1.5, h)
  }
}

function knot(sim, p, rank, second) {
  if (!second) {
    p.recast[1] = bind.window
    const amount = effectValue(p, doll.E.damage, rank)
    for (const u of sim.units) {
      if (enemy(p, u) && inside(u, p, bind.radius) && hit(sim, p, u, amount, 1)) sim.slow(u, 0.45, 2, p)
    }
    return
  }
  p.recast[1] = 0
  p.cd[1] = cooldown(p, 1)
  p.binding = bind.recast.duration
  // W and R now hand back control for free. Their original timers run on
  // the owner's ordinary puppet bar until this short channel finishes.
  p.cd = p.cd.slice()
  p.cd[2] = p.cd[3] = 0
  const amount = effectValue(p, doll.E.pulse, rank)
  for (let beat = 0; beat < 3; beat++) sim.after(0.35 + 0.3 * beat, () => {
    if (!p.hp || !p.binding) return
    sim.emit('knot', { src: p.id, owner: p.owner, ...point(p), beat })
    for (const u of sim.units) {
      if (enemy(p, u) && inside(u, p, bind.radius) && hit(sim, p, u, amount, 1, 'magic')) sim.stun(u, 0.3, p)
    }
  })
}

function castDoll(sim, p, slot, origin, end, rank, second) {
  const h = sim.byId.get(p.owner)
  if (slot === 1) return knot(sim, p, rank, second)
  if (p.binding && slot !== 0) {
    if (slot === 3) {
      // Stand on the near side of the puppet, facing into the held group.
      const near = dollPull(h, p)
      Object.assign(h, near, { angle: Math.atan2(p.y - near.y, p.x - near.x) })
    }
    handBack(h, p)
    return
  }
  if (slot === 0) {
    sweep(sim, p, origin, end, slot, rank)
    if (!p.hp) return
    cleanse(h)
    sim.shield(h, effectValue(p, doll.Q.shield, rank), 2)
    sim.haste(h, 0.25 + rank * 0.05, 1)
    dismiss(sim, h)
    return
  }
  if (slot === 3 && !end.pull) Object.assign(h, origin)
  Object.assign(p, point(end))
  sweep(sim, p, origin, end, slot, rank)
}

export function castSilk(sim, h, slot, origin, end, rank, second) {
  if (isDoll(h)) return castDoll(sim, h, slot, origin, end, rank, second)
  if (slot === 0) {
    sweep(sim, h, origin, end, slot, rank)
    if (h.hp) deploy(sim, h, end)
  } else if (slot === 2) {
    cleanse(h)
    h.untargetable = escape.recovery
    h._reappear = end
  } else threads(sim, h, slot, origin, end, rank)
}

export function tickSilk(sim, h, dt) {
  h.backlash = remaining(h.backlash, dt)
  if (h._reappear && !h.untargetable) {
    Object.assign(h, h._reappear)
    h._reappear = null
  }
  const p = h._puppet
  // The four ordinary slots also tick off the field and while disguised.
  if (p?.cd !== h._dollCd) {
    for (let i = 0; i < 4; i++) h._dollCd[i] = remaining(h._dollCd[i], dt)
  }
  if (!h.hp) return
  h._nextShard -= dt
  if (h._nextShard <= 1e-7) {
    h._nextShard += 10 - 5 * (h.level - 1) / 17
    h.shards = Math.min(passive.cap, h.shards + 1)
  }
  if (!p) return
  if (distSq(h, p) > throwDoll.tether ** 2) {
    p.leash = remaining(p.leash || throwDoll.grace, dt)
    if (!p.leash) return dismiss(sim, h, true)
  } else p.leash = 0
  if (p.maskTime) {
    p.maskTime = remaining(p.maskTime, dt)
    if (!p.maskTime) wear(sim, h, p)
    return
  }
  if (p.recast[1]) {
    p.recast[1] = remaining(p.recast[1], dt)
    if (!p.recast[1]) p.cd[1] = cooldown(p, 1)
  }
  if (p.binding) {
    p.binding = remaining(p.binding, dt)
    if (!p.binding) {
      if (h.puppetId == null) return dismiss(sim, h)
      p.cd = h._dollCd
    }
  }
}
