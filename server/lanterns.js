import { castTime, cooldown, heroes, kegCapacity, kegLink, rollAttack } from '../shared/data.js'
import { distSq, inside, mobile } from '../shared/aim.js'
import { consumeSpellblade, primeSpellblade } from './spellblade.js'

const remaining = (n, dt) => (n > dt + 1e-7 ? n - dt : 0)
const growth = (h) => (h.level - 1) / 17

export function learnKeg(h) {
  const rank = h.ranks[1]
  if (rank === 1 || h.charges === kegCapacity(rank - 1)) h.charges = kegCapacity(rank)
}

// Recharge runs continuously, independently of the half-second placement lock.
export function tickArtisan(h, dt) {
  h.burnCd = remaining(h.burnCd, dt)
  if (h.recharge) {
    h.recharge = remaining(h.recharge, dt)
    if (!h.recharge) {
      h.charges++
      if (h.charges < kegCapacity(h.ranks[1])) h.recharge = cooldown(h, 1)
    }
  }
}

function place(sim, h, { x, y }, rank) {
  h.charges--
  if (!h.recharge) h.recharge = cooldown(h, 1)
  h.cd[1] = h.charges ? 0.5 : Math.max(0.5, h.recharge)
  const decay = h.level < 7 ? 2 : h.level < 13 ? 1 : 0.5
  sim.add({
    kind: 'keg', owner: h.id, team: h.team, type: h.type, x, y, r: 0.5, hp: 3,
    rank, born: sim.time, expires: sim.time + 25, decay, nextDecay: sim.time + decay,
  })
}

export function tickKegs(sim) {
  for (const k of sim.units) {
    if (k.kind !== 'keg' || !k.hp) continue
    if (sim.time + 1e-7 >= k.expires) k.hp = 0
    while (k.hp > 1 && sim.time + 1e-7 >= k.nextDecay) {
      k.hp--
      k.nextDecay += k.decay
    }
  }
}

function speed(sim, h) {
  sim.haste(h, 0.15 + 0.15 * growth(h), 2)
}

export function burn(sim, h, target) {
  if (h.burnCd || (!mobile(target) && target.kind !== 'tower')) return
  const total = (50 + 200 * growth(h) + h.atk - h.baseAtk) * (target.kind === 'tower' ? 0.5 : 1)
  h.burnCd = 15
  speed(sim, h)
  if (!target.hp) return
  sim.emit('burn', { src: h.id, x: target.x, y: target.y, target: target.id })
  const life = target._life
  // Each application ticks independently. Round cumulative damage to preserve the total.
  for (let i = 1; i <= 10; i++) {
    const amount = Math.round(total * i / 10) - Math.round(total * (i - 1) / 10)
    sim.after(i * 0.25, () => {
      if (target._life === life && target.hp) sim.damage(h, target, amount, true)
    })
  }
}

function plunder(h, rank) {
  h.gold += rank + 2
  h.silver += rank + 3
}

export function hitKeg(sim, attacker, keg, damage, qRank = 0, proc = 0) {
  if (!keg.hp || (keg.team === attacker.team && keg.owner !== attacker.id)) return
  // Only the first lantern's stored Spellblade applies, once, after crit.
  if (proc && keg.owner === attacker.id) keg.proc = proc
  if (--keg.hp) return
  if (keg.owner !== attacker.id) {
    attacker.gold += 10
    return
  }
  const radius = heroes[attacker.type].skills[1].radius
  const hit = new Set()
  const amount = damage + (keg.proc || 0)
  function burst(k) {
    k.hp = 0
    attacker.burnCd = 0
    speed(sim, attacker)
    sim.reveal(attacker.team, k, radius, 2)
    sim.emit('burst', { src: attacker.id, x: k.x, y: k.y })
    // Discover adjacent lanterns on this hop, so the next link may be placed
    // during the previous fuse. An opponent can still dismantle a lit lantern.
    for (const u of sim.units) {
      if (!u.hp) continue
      if (u.kind === 'keg' && u.owner === attacker.id && !u.lit && distSq(k, u) <= kegLink ** 2 + 1e-7) {
        u.lit = true
        sim.reveal(attacker.team, u, radius, 0.33)
        sim.after(0.33, () => {
          if (u.hp) burst(u)
        })
      }
      if (!mobile(u) || u.team === attacker.team || hit.has(u.id) || !inside(u, k, radius)) continue
      hit.add(u.id)
      const bonus = u.kind === 'hero' ? 75 + 20 * (k.rank - 1) : 0
      sim.damage(attacker, u, amount + bonus, false, 0.4)
      if (u.hp) sim.slow(u, (k.rank + 3) / 10, 2)
      else if (qRank) plunder(attacker, qRank)
    }
  }
  burst(keg)
}

export function shotDamage(h, rank = h.ranks[0]) {
  return h.atk + 10 + 30 * (rank - 1)
}

function shot(sim, h, target, rank, cost) {
  const life = target._life
  const skill = heroes[h.type].skills[0]
  // Losing the target during windup cancels the shot. Once released it can
  // follow a fleeing enemy through fog, as with an ordinary ranged attack.
  if (target.locked || !sim.visible(h.team, target) || !inside(target, h, skill.range * 1.25)) {
    h.cd[0] = 0
    h.mana = Math.min(h.maxMana, h.mana + cost)
    return
  }
  primeSpellblade(h, sim.time)
  const flight = Math.max(1, Math.ceil(20 * Math.sqrt(distSq(h, target)) / skill.projectileSpeed)) / 20
  sim.emit('shot', { src: h.id, target: target.id, x: h.x, y: h.y, tx: target.x, ty: target.y, flight })
  const damage = rollAttack(h, shotDamage(h, rank))
  const { lifesteal } = h
  const red = h.buffs.red
  if (target.kind === 'keg') sim.reveal(h.team, target, heroes[h.type].skills[1].radius, flight)
  sim.after(flight, () => {
    if (!target.hp || target._life !== life) return
    const proc = consumeSpellblade(h, sim.time)
    if (target.kind === 'keg') return hitKeg(sim, h, target, damage, rank, proc)
    const dealt = sim.damage(h, target, damage + proc)
    if (!target.hp) plunder(h, rank)
    if (target.kind === 'hero') sim.callForHelp(target, h)
    if (red) sim.slow(target, 0.17, 1.2)
    if (lifesteal) sim.heal(h, h, dealt * lifesteal)
  })
}

function rain(sim, h, center, rank) {
  const { x, y } = center
  const radius = heroes[h.type].skills[2].radius
  const damage = 40 + 30 * (rank - 1) + 0.1 * h.ap
  const [sun, extra, swift] = h.upgrades
  const groups = extra ? 6 : 4
  const until = sim.time + 8
  sim.reveal(h.team, center, radius, 8)
  function wave(core = false) {
    const reach = core ? 170 / 125 : radius
    for (const u of sim.units) {
      if (!u.hp || !mobile(u) || u.team === h.team || !inside(u, center, reach)) continue
      sim.damage(h, u, core ? 3 * damage : damage, core)
      sim.slow(u, core ? 0.75 : 0.3, core ? 1 : 0.5)
    }
  }
  function cluster() {
    sim.emit('rain', { src: h.id, x, y, swift, until })
    wave()
    sim.after(0.25, wave)
    sim.after(0.5, wave)
  }
  cluster()
  for (let i = 1; i < groups; i++) sim.after(i * 8 / groups, cluster)
  if (sun) sim.after(0.75, () => {
    sim.emit('sun', { src: h.id, x, y })
    wave(true)
  })
  if (swift) {
    function accelerate() {
      for (const u of sim.heroes) {
        if (u.hp && u.team === h.team && inside(u, center, radius)) sim.haste(u, 0.4, 2)
      }
      if (sim.time < until) sim.after(0.05, accelerate)
    }
    accelerate()
  }
}

export function castArtisan(sim, h, index, end, rank, cost) {
  if (index === 1) return place(sim, h, end, rank)
  const life = h._life
  sim.after(castTime(h.type, index), () => {
    if (h._life !== life) return
    if (index === 0) return shot(sim, h, end, rank, cost)
    if (index === 2) return rain(sim, h, end, rank)
    h.stun = h._slow = h._slowTime = 0
    sim.heal(h, h, 45 + 25 * (rank - 1) + 0.9 * h.ap + 0.13 * (h.maxHp - h.hp))
  })
}
