import { cooldown, heroes, kegCapacity, kegLink, kegFuse, rollAttack } from '../shared/data.js'
import { artisan, effectValue } from '../shared/skill-values.js'
import { distSq, inside, mobile } from '../shared/aim.js'
import { consumeSpellblade, primeSpellblade } from './spellblade.js'
import { launch } from './items/marks.js'
import { leech } from './items/defense.js'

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
  const lamp = sim.add({
    kind: 'keg', owner: h.id, team: h.team, type: h.type, x, y, r: 0.5, hp: 3,
    rank, born: sim.time, expires: sim.time + 25, decay, nextDecay: sim.time + decay,
  })
  h.lastLamp = lamp.id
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
  const { maskDamage } = h
  if (h.burnCd || (!mobile(target) && target.kind !== 'tower')) return
  const total = effectValue(h, artisan.p.damage) * (target.kind === 'tower' ? 0.5 : 1)
  h.burnCd = 15
  speed(sim, h)
  if (!target.hp) return
  sim.emit('burn', { src: h.id, x: target.x, y: target.y, target: target.id })
  const life = target._life
  // Each application ticks independently. Round cumulative damage to preserve the total.
  for (let i = 1; i <= 10; i++) {
    const amount = Math.round(total * i / 10) - Math.round(total * (i - 1) / 10)
    sim.after(i * 0.25, () => {
      if (target._life === life && target.hp) sim.damage(h, target, amount, true, 0, { kind: 'spell', type: 'true', burn: true, maskDamage })
    })
  }
}

function plunder(sim, h, rank) {
  const player = h.owner == null ? h : sim.byId.get(h.owner)
  player.gold += rank + 2
  h.silver += rank + 3
}

export function hitKeg(sim, attacker, keg, damage, qRank = 0, proc = 0) {
  if (!keg.hp || (keg.team === attacker.team && keg.owner !== attacker.id)) return
  // Only the first lantern's stored Spellblade applies, once, after crit.
  if (proc && keg.owner === attacker.id) keg.proc = proc
  keg.hp--
  if (keg.hp || keg.owner !== attacker.id) {
    sim.emit('lampHit', { src: attacker.id, target: keg.id, x: keg.x, y: keg.y, hp: keg.hp })
    if (!keg.hp) {
      const player = attacker.owner == null ? attacker : sim.byId.get(attacker.owner)
      player.gold += 10
    }
    return
  }
  const radius = heroes[attacker.type].skills[1].radius
  const hit = new Set()
  const amount = damage + (keg.proc || 0)
  function burst(k, hop) {
    k.hp = 0
    attacker.burnCd = 0
    speed(sim, attacker)
    sim.reveal(attacker.team, k, radius, 2)
    sim.emit('burst', { src: attacker.id, target: k.id, x: k.x, y: k.y, hop })
    // Discover adjacent lanterns on this hop, so the next link may be placed
    // during the previous fuse. An opponent can still dismantle a lit lantern.
    for (const u of sim.units) {
      if (!u.hp) continue
      if (u.kind === 'keg' && u.owner === attacker.id && !u.lit && distSq(k, u) <= kegLink ** 2 + 1e-7) {
        u.lit = { from: k.id, at: sim.time }
        sim.reveal(attacker.team, u, radius, kegFuse)
        sim.after(kegFuse, () => {
          if (u.hp) burst(u, hop + 1)
        })
      }
      if (!mobile(u) || u.team === attacker.team || hit.has(u.id) || !inside(u, k, radius)) continue
      hit.add(u.id)
      const bonus = u.kind === 'hero' ? effectValue(attacker, artisan.E.damage, k.rank) : 0
      sim.damage(attacker, u, amount + bonus, false, 0.4, { kind: 'spell', type: 'physical', slot: 1, area: true })
      if (u.hp) sim.slow(u, (k.rank + 3) / 10, 2, attacker)
      else if (qRank) plunder(sim, attacker, qRank)
    }
  }
  burst(keg, 0)
}

export function shotDamage(h, rank = h.ranks[0]) {
  return effectValue(h, artisan.Q.damage, rank)
}

function shot(sim, h, target, rank, cost) {
  const life = target._life
  const skill = heroes[h.type].skills[0]
  // Losing the target during windup cancels the shot. Once released it can
  // follow a fleeing enemy through fog, as with an ordinary ranged attack.
  if (target.locked || target.untargetable || !sim.visible(h.team, target) || !inside(target, h, skill.range * 1.25)) {
    h.cd[0] = 0
    h.mana = Math.min(h.maxMana, h.mana + cost)
    return
  }
  primeSpellblade(h, sim.time)
  const flight = Math.max(1, Math.ceil(20 * Math.sqrt(distSq(h, target)) / skill.projectileSpeed)) / 20
  sim.emit('shot', { src: h.id, target: target.id, x: h.x, y: h.y, tx: target.x, ty: target.y, flight })
  const base = shotDamage(h, rank)
  const damage = rollAttack(h, base)
  const ctx = { kind: 'attack', type: 'physical', slot: 0, crit: damage > base, base, maskDamage: h.maskDamage }
  if (target.kind !== 'keg') launch(sim, h, target, ctx)
  const { lifesteal } = h
  const red = h.buffs.red
  if (target.kind === 'keg') sim.reveal(h.team, target, heroes[h.type].skills[1].radius, flight)
  sim.after(flight, () => {
    if (!target.hp || target.untargetable || target._life !== life) return
    const proc = consumeSpellblade(h, sim.time, ctx)
    if (target.kind === 'keg') return hitKeg(sim, h, target, damage, rank, proc)
    const dealt = sim.damage(h, target, damage + proc, false, 0, ctx)
    if (!target.hp) plunder(sim, h, rank)
    if (target.kind === 'hero') sim.callForHelp(target, h)
    if (red) sim.slow(target, 0.17, 1.2, h)
    if (lifesteal) leech(sim, h, dealt * lifesteal)
  })
}

function rain(sim, h, center, rank) {
  const { maskDamage } = h
  const { x, y } = center
  const radius = heroes[h.type].skills[2].radius
  const damage = effectValue(h, artisan.R.damage, rank)
  const [sun, extra, swift] = h.upgrades
  const groups = extra ? 6 : 4
  const until = sim.time + 8
  sim.reveal(h.team, center, radius, 8)
  function wave(core = false) {
    const reach = core ? 170 / 125 : radius
    for (const u of sim.units) {
      if (!u.hp || !mobile(u) || u.team === h.team || !inside(u, center, reach)) continue
      sim.damage(h, u, core ? 3 * damage : damage, core, 0, { kind: 'spell', type: core ? 'true' : 'magic', slot: 2, area: true, maskDamage })
      sim.slow(u, core ? 0.75 : 0.3, core ? 1 : 0.5, h)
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
  if (index === 0) return shot(sim, h, end, rank, cost)
  if (index === 2) return rain(sim, h, end, rank)
  h.stun = h.root = h._slow = h._slowTime = h.tideSlow = 0
  sim.heal(h, h, effectValue(h, artisan.W.heal, rank))
}
