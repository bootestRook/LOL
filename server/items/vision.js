import { heroes } from '../../shared/data.js'
import { allyWard, distSq, mobile } from '../../shared/aim.js'
import { brushAt } from '../../shared/map.js'
import { farLocation, sweepRadius, trinkets, ward, wardLocation } from '../../shared/vision.js'

const round = n => Math.round(n * 100) / 100
const decay = (n, dt) => n > dt + 1e-7 ? n - dt : 0
const near = (a, b, radius) => distSq(a, b) <= radius * radius
const progress = sim => Math.min(1, (sim.heroes.reduce((sum, h) => sum + h.level, 0) / sim.heroes.length - 1) / 17)

export function trinketState(id) {
  return {
    trinket: 'ward', ward: null, olderWards: [], controlWard: null, farWards: [], nextWardId: id,
    wardCharges: 1, wardRecharge: ward.cooldown, wardCooldown: ward.cooldown, wardCd: 0, wardLock: 0,
    sweep: 0, far: null,
  }
}

// Changing level or trinket preserves the fraction of a charge already earned.
function updateRecharge(sim, h) {
  const item = trinkets[h.trinket]
  const total = item.cooldown + (item.endCooldown - item.cooldown) * progress(sim)
  if (total !== h.wardCooldown) h.wardRecharge *= total / h.wardCooldown
  h.wardCooldown = total
  h.wardCd = h.wardCharges ? h.wardLock : Math.max(h.wardLock, h.wardRecharge)
}

export function swapTrinket(sim, h, next) {
  h.trinket = next
  h.wardCharges = Math.min(h.wardCharges, trinkets[next].maxCharges)
  updateRecharge(sim, h)
}

export function refillTrinket(h) {
  h.wardCharges = trinkets[h.trinket].maxCharges
  h.wardCd = h.wardRecharge = h.wardLock = 0
}

export function useTrinket(sim, h, point) {
  const item = trinkets[h.trinket]
  if (!h.wardCharges || h.wardCd) return
  if (h.trinket === 'sweep') h.sweep = item.duration
  else {
    const id = h.nextWardId
    // Keep each lamp's target stable after a second charge is spent. Reserve
    // IDs 10–999 for control and support items, with one sequence per seat.
    h.nextWardId = id < 10 ? id + 1000 : id + 10
    if (h.trinket === 'ward') {
      const remaining = ward.duration + 30 * progress(sim)
      placeWard(h, { id, ...wardLocation(h, point), remaining })
    } else {
      const p = farLocation(h, point)
      sim.reveal(h.team, p, item.radius, item.duration)
      h.far = { ...p, remaining: item.duration }
      placeWard(h, { ...p, id, far: true, radius: item.sight })
    }
  }
  h.wardCharges--
  h.wardLock = item.lock
  if (!h.wardRecharge || item.maxCharges === 1) h.wardRecharge = h.wardCooldown
  updateRecharge(sim, h)
}

export function placeWard(h, eye) {
  eye.hp = eye.maxHp = eye.control ? 4 : eye.far ? 1 : 3
  if (eye.control) {
    if (h.controlWard) h.controlWard.hp = 0
    h.controlWard = eye
  } else if (eye.far) h.farWards.push(eye)
  else {
    eye.duration = eye.remaining
    if (h.ward) h.olderWards.push(h.ward)
    if (h.olderWards.length === 3) h.olderWards.shift().hp = 0
    h.ward = eye
  }
}

// Only friendly, jumpable wards are eligible for allied targeted skills.
export function itemWards(h) {
  const eyes = h.olderWards.slice()
  if (h.ward) eyes.push(h.ward)
  if (h.controlWard) eyes.push(h.controlWard)
  return eyes
}

export function friendlyWard(sim, hero, targetId, pending) {
  const id = -1 - targetId
  if (pending?.id === id) return allyWard(hero, pending)
  for (const h of sim.heroes) {
    if (h.team !== hero.team) continue
    const eye = itemWards(h).find(w => w.id === id)
    if (eye) return allyWard(h, eye)
  }
}

function removeWard(owner, eye) {
  eye.hp = 0
  if (eye === owner.ward) owner.ward = owner.olderWards.pop() ?? null
  else if (eye === owner.controlWard) owner.controlWard = null
  else {
    const list = eye.far ? owner.farWards : owner.olderWards
    list.splice(list.indexOf(eye), 1)
  }
}

export function tickTrinket(sim, h, dt) {
  const item = trinkets[h.trinket]
  h.sweep = decay(h.sweep, dt)
  h.wardLock = decay(h.wardLock, dt)
  if (h.far) {
    h.far.remaining = decay(h.far.remaining, dt)
    if (!h.far.remaining) h.far = null
  }
  if (h.wardCharges < item.maxCharges) {
    h.wardRecharge = decay(h.wardRecharge || h.wardCooldown, dt)
    if (!h.wardRecharge && ++h.wardCharges < item.maxCharges) h.wardRecharge = h.wardCooldown
  }
  updateRecharge(sim, h)
  const control = h.controlWard
  if (control && control.hp < control.maxHp && control.regenAt <= sim.time) {
    control.hp++
    control.regenAt += 3
  }
  if (!h.ward && !h.farWards.length) return
  for (const eye of [...h.olderWards, h.ward, ...h.farWards]) {
    if (!eye?.remaining) continue
    eye.remaining = decay(eye.remaining, dt)
    if (!eye.remaining) removeWard(h, eye)
  }
}

export function sees(eye, p, brush) {
  return eye && !eye.disabled && near(eye, p, eye.radius ?? ward.radius) &&
    (eye.far || brush === -1 || brushAt(eye.x, eye.y) === brush)
}

export function wardSight(h, p, brush) {
  if (sees(h.ward, p, brush) || sees(h.controlWard, p, brush)) return true
  for (const eye of h.olderWards) if (sees(eye, p, brush)) return true
  for (const eye of h.farWards) if (sees(eye, p, brush)) return true
  return false
}

export function scanWards(sim) {
  for (const owner of sim.heroes) {
    if (!owner.ward && !owner.farWards.length) continue
    for (const eye of [...owner.olderWards, owner.ward, ...owner.farWards]) {
      if (!eye) continue
      eye.revealed = false
      for (const h of sim.heroes) {
        if (h.team === owner.team) continue
        const scan = h.hp && ((h.sweep && near(h, eye, sweepRadius(h.level))) ||
          (h.gear?.blackoutUntil > sim.time && near(h, eye, 400 / 125)))
        if (scan || (h.controlWard && sees(h.controlWard, eye, brushAt(eye.x, eye.y)))) {
          eye.revealed = true
          eye.revealer = h.id
          eye.disabledUntil = sim.time + 2
          break
        }
      }
      eye.disabled = eye.disabledUntil > sim.time
      if (eye.far && !eye.disabled && !eye.remaining &&
        sim.heroes.some(h => h.team !== owner.team && h.hp && near(eye, h, eye.radius))) {
        eye.radius = trinkets.far.radius
        eye.remaining = eye.duration = 3
      }
    }
  }
}

export function wardVisible(sim, team, eye) {
  if (!eye?.hp) return false
  if (eye.revealed || eye.exposedUntil > sim.time) return true
  return (eye.control || eye.far || eye.remaining > eye.duration - 1) && sim.inSight(team, eye)
}

// Enemy lamps use negative IDs too, but never enter collision, tower or AoE loops.
export function wardTarget(sim, hero, id) {
  for (const owner of sim.heroes) {
    if (owner.team === hero.team) continue
    const eye = [...itemWards(owner), ...owner.farWards].find(w => -1 - w.id === id)
    if (eye) return { kind: 'ward', team: owner.team, id, hp: eye.hp, r: 0, x: eye.x, y: eye.y, owner, eye }
  }
}

export function hitWard(sim, h, { owner, eye }) {
  if (!eye.hp || sim.winner !== null) return
  const bonus = h.gear?.blackoutUntil > sim.time ? (heroes[h.type].projectileSpeed ? 1 : 2) : 0
  eye.hp -= 1 + bonus
  eye.regenAt = sim.time + 6
  if (h.sweep) eye.exposedUntil = sim.time + 2
  if (eye.hp > 0) return
  const gold = eye.control || eye.support ? 30 : eye.far ? 15 : 10
  const player = h.owner == null ? h : sim.byId.get(h.owner)
  player.gold += gold
  const revealer = sim.byId.get(eye.revealer)
  if (eye.revealed && revealer && revealer !== player) revealer.gold += gold
  removeWard(owner, eye)
  sim.emit('sweep', { src: h.id, x: eye.x, y: eye.y })
}

export function wardSnapshot(sim, team) {
  const result = []
  for (const h of sim.heroes) {
    const enemy = h.team !== team
    for (const eye of [...itemWards(h), ...h.farWards]) {
      if (enemy && !wardVisible(sim, team, eye)) continue
      const { id, x, y, remaining, duration, control, far, disabled, radius, hp, maxHp } = eye
      result.push({
        id: enemy ? -1 - id : id, x, y, remaining: remaining && round(remaining), duration,
        control, far, disabled, radius, hp, maxHp,
        ...(enemy && { enemy: true, team: h.team, kind: 'ward', r: 0 }),
      })
    }
  }
  // Obscured silhouettes are never targetable or a source of vision.
  const scans = sim.heroes.filter(h => h.team === team && h.sweep)
  if (scans.length) for (const u of sim.units) {
    if (u.team === team || !u.hp || !mobile(u)) continue
    if (scans.some(h => near(h, u, sweepRadius(h.level) + u.r)) && !sim.visible(team, u))
      result.push({ trace: u.kind, x: round(u.x), y: round(u.y) })
  }
  return result
}

export function trinketSnapshot(h) {
  return {
    trinket: h.trinket, wardCd: round(h.wardCd), wardCharges: h.wardCharges,
    wardCooldown: round(h.wardCooldown), wardRecharge: h.wardCharges < trinkets[h.trinket].maxCharges ? round(h.wardRecharge) : 0,
    nextWardId: h.nextWardId, sweep: h.sweep ? round(h.sweep) : undefined,
    far: h.far ? { x: round(h.far.x), y: round(h.far.y), remaining: round(h.far.remaining) } : undefined,
  }
}
