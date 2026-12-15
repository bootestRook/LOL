import { freshInput, fighter, learn, train } from './fighter.js'
import { chooseMask, dismiss, resetSilk, tickSilk } from './silk.js'
import { map, move, brushAt, blocked, clearLine, pathfind } from '../shared/map.js'
import { heroes, items, firstWaveAt, castBuffer, castTime, isDoll, skillFor, manaCost, upgradeCost, upgrades, kegCapacity } from '../shared/data.js'
import { attackDistanceSq, canAttack, canTargetSpell, inside, structure } from '../shared/aim.js'
import { nextPurchase } from '../shared/shop.js'
import { buyComponents, buyItem, sellItem, undoItem } from './shop.js'
import * as defense from './items/defense.js'
import * as progression from './items/progression.js'
import { execute } from './items/lethality.js'
import { sharedLastHit } from './items/quests.js'
import { recalculate, tickEquipment, tickPuppetEquipment, useItem, onKill, onDeath, onControl, onAid, onDamage,
  received, wounded, damageAmount, vamp } from './equipment.js'
import { tickArtisan, tickKegs } from './lanterns.js'
import { waveAt, waveStats, laneTroops, minionInterval, updateSideSpeed, marchMinion } from './waves.js'
import { camps, monsterStats } from './monsters.js'
import { resistance } from './resistance.js'
import { brushReveal, trinkets, visionRadius, wardLocation } from '../shared/vision.js'
import * as vision from './items/vision.js'
import { cast, resolveTarget } from './abilities.js'
import { recastPending, resetTide, tickTide } from './tide.js'
import { blockStarHit, resetStars, tickStars } from './stars.js'
import { resetKite, syncKite, tickKite } from './kite.js'
import { tickKicks } from './kick.js'
import { advanceAttack, beginAttack, cancelAttack } from './attacks.js'
import { troops, towerHit, ghosted, protectChampion, minionTarget, minionAttack, baseSiegeRadius } from './minions.js'
import { think, decisionFrames } from './bots.js'
import { maxLevel, xpFor, shareMinionXp, shareKillXp, shareMonsterXp } from './experience.js'

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
const near = (a, b, r) => dist2(a, b) <= r * r
const epic = (type) => type === 'dragon' || type === 'titan'
const clamp = (n, limit) => Math.max(-limit, Math.min(limit, n))
const remaining = (n, dt) => (n > dt + 1e-7 ? n - dt : 0)
const round = (n) => Math.round(n * 100) / 100
// Both endpoints are sent to the client to the nearest 0.01 metre.
const rangeTolerance = Math.SQRT2 / 100
const inFountain = (h) => near(h, map.spawns[h.team], map.fountainRadius)
const canShop = (h) => !h.hp || inFountain(h)

function cancelPursuit(cmd) {
  for (const [slot, aim] of cmd.casts) {
    if (aim.chase) cmd.casts.delete(slot)
  }
}

function observes(source, point, radius, brush) {
  const d2 = dist2(source, point)
  if (d2 > radius * radius) return false
  return brush === -1 || structure(source) || brushAt(source.x, source.y) === brush
}

// The first ten IDs stay bound to seats for the whole match, including during reconnects.
function spawnPoint(id) {
  const team = Math.floor(id / 5)
  // Spread both teams across the open side of their corner fountain.
  const offset = [0, -1, 1, -2, 2][id % 5]
  const sign = team ? -1 : 1
  const p = map.spawns[team]
  const side = 1.55 * offset, front = 0.7 * Math.abs(offset)
  return { x: p.x + (side + front) * sign, y: p.y + (side - front) * sign }
}


export class Simulation {
  constructor(seats) {
    this.time = 0
    this.winner = null
    this.kills = [0, 0]
    this.units = []
    this.events = []
    this.reveals = []
    this.byId = new Map()
    this.timers = []
    this.kicks = []
    this.eventId = 0
    // Reserve every seat ID, including gaps, for the lifetime of this match.
    this.unitId = seats.length
    this.frame = 0
    this.wave = 0
    this.nextWave = firstWaveAt
    this.camps = camps
    this.epicAt = { dragon: camps.dragon.spawn, titan: camps.titan.spawn }
    this.heroes = []
    for (const [id, seat] of seats.entries()) {
      if (!seat) continue
      const h = this.add({ ...spawnPoint(id), ...fighter(id, seat) }, id)
      recalculate(h)
      train(h)
      this.heroes.push(h)
    }
    this.dummies = this.heroes.filter(h => h.dummy)
    const guards = map.baseTowers.map(p => ({ ...p, tier: 4, lane: null }))
    const towers = [...map.towers, ...guards].map((t) =>
      this.add({
        ...t,
        kind: 'tower',
        type: t.tier,
        r: 1.4,
        range: 8.5,
        // The high-ground tower and its inhibitor share the former 8400 HP.
        hp: [4800, 6600, 5600, 4000][t.tier - 1],
        atk: 160 + 38 * Math.min(t.tier, 3),
        interval: 0.95,
        locked: true,
      }),
    )
    this.inhibitors = map.inhibitors.map(p => this.add({
      ...p, kind: 'inhibitor', type: 0, r: 1.4, range: 0, hp: 2800, locked: true,
    }))
    this.cores = map.cores.map((p, team) =>
      this.add({
        ...p,
        team,
        kind: 'core',
        type: 0,
        r: 3.1,
        range: 0,
        hp: 8900,
        locked: true,
      }),
    )
    this.structures = [...towers, ...this.inhibitors, ...this.cores]
    for (const p of map.camps) {
      const delay = camps[p.kind].spawn
      if (delay) this.after(delay, () => this.spawnMonster(p))
      else this.spawnMonster(p)
    }
  }

  add(fields, id = this.unitId++) {
    const u = {
      id,
      angle: fields.team === 0 ? -Math.PI / 4 : (3 * Math.PI) / 4,
      maxHp: fields.hp,
      attackCd: 0,
      target: null,
      stun: 0,
      airborne: 0,
      root: 0,
      shield: 0,
      _shieldTime: 0,
      _slow: 0,
      _slowTime: 0,
      _faceUntil: 0,
      ...fields,
    }
    this.units.push(u)
    this.byId.set(u.id, u)
    return u
  }

  spawnMonster(home) {
    const type = home.kind
    const level = this.heroes.length ? this.heroes.reduce((sum, h) => sum + h.level, 0) / this.heroes.length : 1
    this.add({
      x: home.x,
      y: home.y,
      home,
      kind: 'monster',
      team: 2,
      type,
      angle: type === 'dragon' ? -Math.PI / 4 : (3 * Math.PI) / 4,
      ...monsterStats(type, level),
      _aggro: 0,
    })
  }

  spawnWave() {
    const wave = ++this.wave
    this.nextWave = waveAt(wave + 1)
    const stats = waveStats(wave)
    for (let team = 0; team < 2; team++) {
      const allies = this.heroes.filter((h) => h.team === team)
      const spawnDistance = this.cores[team].r + 0.8
      const titan = allies.some((h) => h.buffs.titan)
      const level = Math.floor(allies.reduce((sum, h) => sum + h.level, 0) / allies.length) || 1
      const breached = new Set(this.inhibitors
        .filter((s) => s.team !== team && !s.hp)
        .map((s) => s.lane))
      for (let lane = 0; lane < 3; lane++) {
        const path = team ? map.wavePaths[lane].slice().reverse() : map.wavePaths[lane]
        const types = laneTroops(stats, breached, lane)
        const angle = Math.atan2(path[1].y - path[0].y, path[1].x - path[0].x)
        let ahead
        const spawn = (slot) => {
          const type = types[slot]
          const def = troops[type]
          const u = this.add({
            kind: 'minion',
            type,
            team,
            lane,
            level,
            _wave: wave,
            _slot: slot,
            _ahead: ahead,
            _spawnedAt: this.time,
            _path: path,
            _step: 1,
            x: path[0].x + spawnDistance * Math.cos(angle),
            y: path[0].y + spawnDistance * Math.sin(angle),
            angle,
            ...stats[type],
            atk: stats[type].atk * (titan ? 1.3 : 1),
            interval: def.interval,
            r: def.r,
            range: def.range,
            speed: stats.speed,
            _baseSpeed: stats.speed,
            _sideBonus: lane === 1 ? 0 : stats.sideBonus,
          })
          ahead = u.id
        }
        spawn(0)
        // Schedule from the wave start, so tick rounding never accumulates.
        for (let i = 1; i < types.length; i++) this.after(i * minionInterval, () => spawn(i))
      }
    }
  }

  setBot(id, bot) {
    const h = this.byId.get(id)
    if (this.winner !== null || h?.kind !== 'hero' || h.bot === bot) return
    h.bot = bot
    if (h._puppet) {
      const p = h._puppet
      p.bot = bot
      p._input = freshInput()
      p.target = null
      cancelAttack(p)
      delete p._brain
    }
    h._input = freshInput()
    cancelAttack(h)
    h.auto = bot || h._humanAuto
    h.autoLearn = bot || h._humanLearn
    train(h)
    h.recall = 0
    h.target = null
    delete h._brain
  }

  canPlaceDummy(h) {
    return !h.bot && this.dummies.length > 0 && this.dummies[0].team !== h.team
  }

  // No refill control in real matches or rooms with ordinary bots.
  canRefill(h) {
    if (!this.canPlaceDummy(h) || this.heroes.length !== this.dummies.length + 1) return
    return h.hp > 0 && !h.airborne && !h._windup && !h._dash && !h.untargetable
  }

  input(id, data) {
    const h = this.byId.get(id)
    if (this.winner !== null || h?.kind !== 'hero' || h.owner != null || !data) return
    if (data.refill === true && this.canRefill(h)) {
      while (h.level < trinkets.far.level) this.gainXp(h, h.nextXp - h.xp)
      if (h.type === 6) resetTide(h)
      if (h.type === 7) resetStars(h)
      if (h.type === 8) resetKite(h)
      if (h.type === 9) resetSilk(this, h, true)
      if (h.type === 5 && h.ranks[1]) {
        h.charges = kegCapacity(h.ranks[1])
        h.recharge = h.burnCd = 0
      }
      recalculate(h)
      h._input.casts.clear()
      h.cd.fill(0)
      vision.refillTrinket(h)
      h.gearCd = {}
      h.hp = h.maxHp
      h.mana = h.maxMana
      return
    }
    if (data.dummy && this.canPlaceDummy(h)) {
      const { x, y } = data.dummy
      if (Number.isFinite(x) && Number.isFinite(y) && !blocked(x, y)) {
        const dummy = this.dummies.shift()
        this.dummies.push(dummy)
        // A fresh placement takes precedence over a kick that is still in flight.
        this.kicks = this.kicks.filter(k => k.target !== dummy)
        Object.assign(dummy, { x, y, airborne: 0 })
      }
    }
    if (typeof data.auto === 'boolean' && !h.bot) h.auto = h._humanAuto = data.auto
    if (typeof data.autoLearn === 'boolean' && !h.bot) {
      h.autoLearn = h._humanLearn = data.autoLearn
      train(h)
    }
    if (data.learn !== undefined) learn(h, data.learn)
    const upgrade = data.upgrade
    if (h.type === 5 && Number.isInteger(upgrade) && h.upgrades[upgrade] === false &&
        h.silver >= upgradeCost && canShop(h)) {
      h.silver -= upgradeCost
      h.upgrades[upgrade] = true
    }
    const cmd = h._input
    if (Number.isInteger(data.buy) && items[data.buy]) cmd.buy = { id: data.buy, buyParts: data.buyParts === true }
    if (Number.isInteger(data.sell) && items[data.sell]) cmd.sell = data.sell
    if (data.undo === true) cmd.undo = true
    const use = data.useItem
    if (h.puppetId == null && Number.isInteger(use?.slot) && items[h.items[use.slot]]?.active &&
        Number.isFinite(use.x) && Number.isFinite(use.y)) {
      cmd.useItem = { slot: use.slot, id: h.items[use.slot], x: clamp(use.x, map.size * 2), y: clamp(use.y, map.size * 2) }
    }
    const next = data.trinket
    if (typeof next === 'string' && next !== h.trinket && Object.hasOwn(trinkets, next) &&
        h.level >= trinkets[next].level && canShop(h)) {
      vision.swapTrinket(this, h, next)
      // A queued aim belongs to the old item. Already deployed wards live on.
      cmd.ward = null
    }
    if (!h.hp || h.backlash) return
    if (h.type === 9) {
      if (data.mask !== undefined) chooseMask(this, h, data.mask)
      if (h.puppetId != null && data.recall === true) {
        const p = h._puppet
        if (p.stun || p.airborne || p.untargetable) return
        dismiss(this, h)
      }
    }
    this.control(h.puppetId == null ? h : h._puppet, data)
  }

  control(h, data) {
    const cmd = h._input
    if (data.stop === true || data.recall === true) {
      cancelAttack(h)
      Object.assign(cmd, freshInput(), {
        recall: data.recall === true,
        tapUntil: 0,
        moveTo: null,
        ward: null,
        lamp: null,
        target: null,
      })
      if (data.stop) h.recall = 0
      return
    }
    if (Number.isFinite(data.x) || Number.isFinite(data.y) || typeof data.attack === 'boolean' ||
        Number.isInteger(data.target) || data.target === null) {
      cancelPursuit(cmd)
      const point = data.moveTo
      cmd.moveTo = data.attack === false && Number.isFinite(point?.x) && Number.isFinite(point?.y)
        ? { x: clamp(point.x, map.size), y: clamp(point.y, map.size) } : null
    }
    for (const axis of ['x', 'y']) {
      if (Number.isFinite(data[axis])) cmd[axis] = clamp(data[axis], 1)
    }
    // Repeated chase packets and joystick updates are not new attack orders.
    // A touch tap may start and end before the next simulation step.
    const hasPriority = ['hero', 'minion', 'tower'].includes(data.priority)
    const touch = data.attack === true && data.target === null && hasPriority
    if (touch && !h.stun && (!cmd.attack || cmd.target != null || data.priority !== cmd.priority))
      cmd.tapUntil = this.time + castBuffer
    if (Number.isInteger(data.target)) cmd.tapUntil = 0
    if (h._swing && (
      (data.attack === false && !h._swing.touch) ||
      (Number.isInteger(data.target) && data.target !== h._swing.target.id) ||
      (touch && (!h._swing.touch || data.priority !== cmd.priority))
    )) cancelAttack(h)
    if (data.target === null || Number.isInteger(data.target)) cmd.target = data.target
    if (typeof data.attack === 'boolean') cmd.attack = data.attack
    if (data.attack === false) cmd.target = null
    if (hasPriority) cmd.priority = data.priority
    const point = data.ward
    if (h.owner == null && !h.wardCd && !h.airborne && !h.stun && !h.untargetable &&
        Number.isFinite(point?.x) && Number.isFinite(point?.y)) {
      cancelPursuit(cmd)
      cmd.ward = { x: clamp(point.x, map.size * 2), y: clamp(point.y, map.size * 2) }
    }
    const s = data.cast
    const aim = s?.ground ?? s
    if (
      s &&
      Number.isInteger(s.skill) &&
      s.skill >= 0 &&
      s.skill < (h.owner == null ? h.cd.length : 4) &&
      !h.airborne &&
      (!h.stun || skillFor(h, s.skill).dispel) &&
      Number.isFinite(aim.x) &&
      Number.isFinite(aim.y)
    ) {
      const def = skillFor(h, s.skill)
      const early = h.type === 6 && !h.bot && recastPending(h, s.skill, this.time)
      if (!early && (h.cd[s.skill] > castBuffer + 1e-7 || (s.second && !def.second))) return
      // At most one entry per skill. A second press updates aim without changing order.
      const limit = s.ground ? map.size * 2 : map.size
      const order = { x: clamp(aim.x, limit), y: clamp(aim.y, limit), ground: !!s.ground }
      order.second = early || !!def.second
      if (early) order.hitBy = this.time + castBuffer
      if (h.type === 5 && s.skill === 1 && Number.isSafeInteger(s.lampCast) && s.lampCast > 0 &&
          (order.ground || order.x || order.y)) {
        order.lampCast = s.lampCast
        order.until = this.time + 0.4
        cmd.lamp = order
      }
      if (def.target && !h.bot) {
        const point = order.ground ? order : order.x || order.y ? { x: h.x + order.x, y: h.y + order.y } : null
        if ((s.skill < 4 && !h.ranks[s.skill]) || h.mana < manaCost(h, s.skill)) return
        if (s.lampCast != null) {
          // E and Q may arrive before a single tick. Only the matching E
          // can supply a target, even if an enemy stands on the same spot.
          if (def.target !== 'shot' || !order.ground || s.target != null ||
              cmd.lamp?.lampCast !== s.lampCast || this.time > cmd.lamp.until) return
          order.placement = cmd.lamp
          order.chase = s.chase === true
        } else {
          const pending = cmd.ward && h.trinket === 'ward' ? { id: h.nextWardId, ...wardLocation(h, cmd.ward) } : null
          const unit = resolveTarget(this, h, def, s.target, point, pending)
          if (!canTargetSpell(h, def, unit) || !this.visible(h.team, unit)) return
          order.target = unit.id
          order.chase = !inside(unit, h, def.range)
        }
        if (order.chase) {
          // An in-range cast or tap leaves the player's current move intact.
          // Do not take it over if the target just crossed the edge in transit.
          if (s.chase === false) return
          cancelAttack(h)
          Object.assign(cmd, { x: 0, y: 0, moveTo: null, attack: false, target: null, tapUntil: 0 })
        }
      }
      cancelPursuit(cmd)
      cmd.casts.set(s.skill, order)
    }
  }

  after(delay, callback) {
    this.timers.push({ time: this.time + delay, callback })
  }

  emit(kind, fields, source = this.byId.get(fields.src)) {
    this.events.push({ id: ++this.eventId, kind, team: source?.team, type: source?.type, ...fields })
  }

  emitAttack(source, target, flight) {
    const { x, y } = source
    const brush = brushAt(x, y)
    if (brush !== -1 && target.team !== 2 && target.team !== source.team) {
      this.reveals.push({ team: target.team, x, y, brush, until: this.time + brushReveal.duration })
    }
    this.emit('attack', { src: source.id, target: target.id, x, y, tx: target.x, ty: target.y, flight,
      puppet: isDoll(source) || undefined,
      // Structures are public even when they outrange the victim's vision.
      targetTeam: structure(source) ? target.team : undefined,
      empowered: source.empower || source.kiteEmpower ? true : undefined })
  }

  reveal(team, { x, y }, radius, seconds) {
    const area = { team, x, y, radius, until: this.time + seconds }
    this.reveals.push(area)
    return area
  }

  inSight(team, p) {
    const brush = brushAt(p.x, p.y)
    for (const area of this.reveals) {
      if (area.team !== team) continue
      if (area.radius ? near(area, p, area.radius) : area.brush === brush && near(area, p, brushReveal.radius)) return true
    }
    for (const unit of this.units) {
      if (unit.team !== team || unit.kind === 'keg') continue
      // A scout remains in the field even while its owner is waiting to respawn.
      if (unit.kind === 'hero' && vision.wardSight(unit, p, brush)) return true
      if (unit.kite && observes(unit.kite, p, 4, brush)) return true
      if (unit.hp && observes(unit, p, visionRadius(unit), brush)) return true
    }
    return false
  }

  visible(team, unit) {
    if (!unit || unit.hp <= 0) return false
    if (team === unit.team || structure(unit) || unit.backlash || unit.gear?.focusedUntil > this.time) return true
    if (unit.kind === 'ward') return vision.wardVisible(this, team, unit.eye)
    for (const seat of this.heroes) {
      if (seat.team !== team) continue
      const h = seat._puppet ?? seat
      if (h.type === 6 && (h.qTarget === unit.id || h._echo.includes(unit))) return true
    }
    return this.inSight(team, unit)
  }

  refresh(h) {
    recalculate(h)
  }

  shieldAmount(source, target, amount, type) {
    const cut = type === 'magic' ? 0 : target.gear?.shieldCut || 0
    return amount * (1 + (source.gearStats?.healPower || 0)) * received(target) * (1 - cut)
  }

  shield(unit, amount, duration, source = unit, chained = false) {
    if (!unit.hp || structure(unit)) return
    unit.shield = Math.max(unit.shield, Math.round(this.shieldAmount(source, unit, amount)))
    unit._shieldTime = Math.max(unit._shieldTime, duration)
    if (!chained) onAid(this, source, unit, amount, 'shield')
  }

  slow(unit, fraction, duration, source, decay = false) {
    if (!unit.hp || unit.untargetable || structure(unit) || epic(unit.type) || defense.justBlocked(this, source, unit)) return
    fraction *= 1 - (unit.gearStats?.slowResist || 0)
    duration *= 1 - (unit.gearStats?.tenacity || 0)
    if (unit.buffs?.cleanse) duration *= 0.35
    onControl(this, source, unit, false)
    if (decay) {
      unit.tideSlow = fraction
      unit._decay = fraction / duration
    } else {
      // A fresh slow after a cleanse must not bring the ring marker back.
      if (!unit._slowTime) unit._ringSlowUntil = 0
      unit._fixedSlow = Math.max(unit._slowTime ? unit._fixedSlow : 0, fraction)
      unit._slowTime = Math.max(unit._slowTime, duration)
    }
    unit._slow = Math.max(unit._slowTime ? unit._fixedSlow : 0, unit.tideSlow || 0)
    if (fraction > 0) return duration
  }

  haste(unit, fraction, duration) {
    if (!unit.hp || unit.kind !== 'hero') return
    unit._haste = Math.max(unit._haste, fraction)
    unit._hasteTime = Math.max(unit._hasteTime, duration)
    recalculate(unit)
  }

  root(unit, duration, source) {
    duration *= (1 - (unit.gearStats?.tenacity || 0)) * (unit.buffs?.cleanse ? 0.35 : 1)
    onControl(this, source, unit, true)
    unit.root = Math.max(unit.root, duration)
    unit._rootUntil = this.time + unit.root
    if (unit.kind === 'hero') unit.recall = 0
  }

  stun(unit, duration, source) {
    if (!unit.hp || unit.untargetable || structure(unit) || epic(unit.type) || defense.justBlocked(this, source, unit)) return
    duration *= 1 - (unit.gearStats?.tenacity || 0)
    onControl(this, source, unit, true)
    unit.stun = Math.max(unit.stun, unit.buffs?.cleanse ? duration * 0.35 : duration)
    if (unit.kind === 'hero') {
      unit.recall = 0
      cancelAttack(unit)
      for (const slot of unit._input.casts.keys()) {
        if (!skillFor(unit, slot).dispel) unit._input.casts.delete(slot)
      }
      unit._input.tapUntil = 0
    }
  }

  // Overheal effects need the same modified amount before the max-HP cap.
  healAmount(source, target, amount) {
    const multiplier = (1 + (source.gearStats?.healPower || 0)) * received(target) * (wounded(target) ? 0.6 : 1)
    return Math.round(amount * multiplier)
  }

  heal(source, target, amount, chained = false) {
    if (target.hp <= 0 || structure(target) || !(amount > 0)) return 0
    const value = Math.min(this.healAmount(source, target, amount), target.maxHp - target.hp)
    if (value > 0) {
      target.hp += value
      this.emit('heal', { src: source.id, target: target.id, x: target.x, y: target.y, value })
    }
    if (!chained) onAid(this, source, target, amount, 'heal')
    return value
  }

  itemDamage(source, target, amount, type = 'physical', maskDamage) {
    return this.damage(source, target, amount, type === 'true', 0, { kind: 'item', type, maskDamage })
  }

  damage(source, target, amount, trueDamage = false, penetration = 0, ctx) {
    if (this.winner !== null || target.hp <= 0 || target.locked || target.untargetable ||
        target.gear?.reviveUntil || target.kind === 'keg' || !(amount > 0)) return 0
    ctx ??= { kind: source.kind === 'hero' ? 'other' : 'attack', type: trueDamage ? 'true' : 'physical' }
    ctx.before = target.hp
    ctx.raw = amount
    if (source.kind === 'hero') source._undo.length = 0
    if (target.kind === 'hero') {
      if (ctx.kind === 'spell' && defense.blockSpell(this, source, target)) return 0
      target._undo.length = 0
      if (ctx.kind !== 'bleed') target.recall = 0
      target._combat = this.time
      if (source.kind === 'hero') {
        source._combat = this.time
        for (const unit of [source, target]) {
          if (this.time - unit.fightLast >= 5) unit.fightStart = this.time
          unit.fightLast = this.time
        }
        const playerId = source.owner ?? source.id
        target._hitBy.delete(playerId)
        target._hitBy.set(playerId, this.time)
        if (source.owner != null) {
          const owner = this.byId.get(source.owner)
          owner._combat = this.time
          owner._undo.length = 0
        }
        for (const s of this.structures) {
          if (s.kind === 'tower' && s.team === target.team && s.hp && !source.untargetable && near(s, source, s.range + source.r)) {
            s._focus = source.id
            s._focusUntil = this.time + 2.5
          }
        }
      }
    } else if (target.kind === 'monster' && near(target.home, source, 12)) {
      target._aggro = this.time + 5
      target.target = source.id
    }
    amount = damageAmount(this, source, target, amount, penetration, ctx)
    if (target.kiteField && !trueDamage) amount *= 1 - heroes[8].skills[2].reduction[target.ranks[2] - 1]
    amount *= ctx.maskDamage ?? source.maskDamage ?? 1
    if (target.maskTime) amount *= Math.max(1.4, 2 - Math.floor(target.ownerBonusHp / 80) * 0.02)
    const strike = amount > 0 ? Math.max(1, Math.round(amount)) : 0
    const guard = target.field ? blockStarHit(target, strike) : 0
    const barriers = target.kind === 'hero' ? defense.absorb(target, ctx.type, strike - guard) : 0
    const covered = Math.min(target.shield, strike - guard - barriers)
    target.shield -= covered
    const absorbed = covered + guard + barriers
    // Keep reporting full hits on the practice target, including at one health.
    let value = target.dummy ? strike - absorbed : Math.min(target.hp, strike - absorbed)
    if (source.kind === 'hero') value = execute(source, target, value)
    target.hp = target.dummy ? Math.max(1, target.hp - value) : target.hp - value
    const fields = {
      src: source.id,
      target: target.id,
      x: target.x,
      y: target.y,
      targetTeam: target.team,
      targetKind: target.kind,
      targetType: target.type,
    }
    // A projectile can outlive its source in byId.
    const hit = { ...fields, value, absorbed }
    if (source.type === 7 && ctx.kind === 'spell' && ctx.slot === 3) hit.skill = ctx.slot
    if (source.type === 5) {
      if (ctx.kind === 'attack' && ctx.slot === 0) hit.skill = 0
      if (ctx.kind === 'spell' && (ctx.slot === 1 || ctx.slot === 2)) hit.skill = ctx.slot
      if (ctx.kind === 'spell' && ctx.burn) hit.skill = -1
    }
    this.emit('damage', hit, source)
    // An on-hit effect may itself deal lethal damage. Only its own packet earns the kill.
    const fatal = !target.hp && !(target.kind === 'hero' && target.owner == null && source.kind !== 'core' && defense.revive(this, target))
    onDamage(this, source, target, value, ctx)
    vamp(this, source, target, value, ctx)
    if (fatal) {
      if (target.kind === 'hero' && target.owner != null) dismiss(this, this.byId.get(target.owner), true)
      else if (source.kind === 'hero' && source.owner != null)
        this.death(this.byId.get(source.owner), target, { ...fields, src: source.owner })
      else this.death(source, target, fields)
    }
    return value
  }

  gainXp(h, amount) {
    if (h.dummy || h.level === maxLevel) return
    h.xp += amount
    // Keep fractional shares until payout. Ignore only floating point drift.
    while (h.level < maxLevel && h.xp + 1e-7 >= h.nextXp) {
      h.xp = Math.max(0, h.xp - h.nextXp)
      h.nextXp = xpFor(++h.level)
      if (h.level === maxLevel) h.xp = 0
      h.points++
      progression.level(this, h)
      train(h)
      recalculate(h)
    }
  }

  death(source, target, fields) {
    const farm = target.kind === 'monster' || target.kind === 'minion'
    this.emit('death', { ...fields, gold: source.kind === 'hero' && farm ? target.gold : undefined }, source)
    if (target.kind === 'hero') {
      cancelAttack(target)
      target._castLock = 0
      target.sweep = 0
      target._windup = null
      if (target.type === 6) resetTide(target)
      if (target.type === 7) resetStars(target)
      if (target.type === 8) resetKite(target, true)
      if (target.type === 9) resetSilk(this, target)
      delete target.buffs.fracture
      target._bladeUntil = 0
      target._life++
      onDeath(this, target)
      target.d++
      target._diedAt = this.time
      target.respawn = Math.min(31, 5 + target.level + Math.floor(this.time / 44))
      if (target._landingAt > this.time) target.respawn += target._landingAt - this.time
      target._input = freshInput()
      target.recall = target.shield = target.stun = target._slowTime = target._slow = 0
      target.root = target.tideSlow = 0
      target._haste = target._hasteTime = 0
      target.target = null
      delete target.buffs.blue
      delete target.buffs.red
      delete target.buffs.ghost
      delete target.buffs.exhaust
      delete target.buffs.ignite
      delete target.buffs.cleanse
      recalculate(target)
      // A tower or monster can finish an enemy who was recently damaged by a hero.
      const attackers = [...target._hitBy].reverse().filter(([, t]) => this.time - t <= 8)
      const killer = this.byId.get(attackers[0]?.[0])
      const bounty = killer ? 50 * Math.min(5, Math.max(0, target._streak - 1)) : 0
      let gold = 0
      target._streak = target._multiKill = 0
      if (killer) {
        this.kills[killer.team]++
        killer.k++
        killer._streak++
        const chained = killer._multiKill < 5 && this.time - killer._lastKill <= 10 + 1e-7
        killer._multiKill = chained ? killer._multiKill + 1 : 1
        killer._lastKill = this.time
        // Closing a level gap and ending a streak pay higher rewards.
        const gap = clamp(killer.level - target.level, 4)
        gold = 145 + bounty - gap * 23
        killer.gold += gold
        onKill(this, killer, target)
        for (const [id] of attackers.slice(1)) {
          const assistant = this.byId.get(id)
          assistant.a++
          onKill(this, assistant, target, true)
          assistant.gold += 65 - gap * 10
        }
      }
      target._hitBy.clear()
      const credited = killer ?? source
      shareKillXp(this, credited.team, target, attackers)
      const allies = this.heroes.filter((h) => h.team === target.team)
      this.emit('kill', {
        ...fields,
        src: credited.id,
        sourceKind: credited.kind,
        firstBlood: !!killer && this.kills[0] + this.kills[1] === 1,
        multiKill: killer?._multiKill ?? 0,
        streak: killer?._streak ?? 0,
        ace: allies.length > 1 && allies.every((h) => !h.hp),
        bounty,
        gold,
      }, credited)
      return
    }
    onKill(this, source, target)
    if (structure(target)) {
      this.emit('tower', fields)
      if (target.kind !== 'inhibitor') {
        for (const h of this.heroes) if (h.team === source.team) h.gold += 72
      }
      if (target.kind === 'core') this.winner = source.team
      return
    }
    if (target.kind === 'monster') {
      const { respawn } = camps[target.type]
      const { gold } = target
      shareMonsterXp(this, source, target)
      if (source.kind === 'hero') source.cs++
      const isBoss = epic(target.type)
      if (isBoss) {
        this.epicAt[target.type] = this.time + respawn
        this.emit('boss', fields)
      }
      for (const h of this.heroes) {
        if (h.team !== source.team) continue
        if (isBoss || h === source) {
          h.gold += gold
          if (target.type !== 'small') h.buffs[target.type] = isBoss ? 90 : 65
          recalculate(h)
        } else if (h.hp && near(h, target, 10)) h.gold += 20
      }
      this.after(respawn, () => this.spawnMonster(target.home))
      return
    }
    shareMinionXp(this, source, target)
    if (sharedLastHit(this, source, target)) return
    for (const h of this.heroes) {
      if (h.team !== source.team) continue
      if (h === source) {
        h.cs++
        h.gold += target.gold
      } else if (h.hp && near(h, target, 14)) h.gold += 2
    }
  }

  attack(u, target) {
    u.target = target.id
    if (u.attackCd > 0) return
    u.angle = Math.atan2(target.y - u.y, target.x - u.x)
    u.attackCd = u.interval
    u._faceUntil = this.time + 0.25
    if (u.kind === 'tower') {
      // Keep the bolt's original travel time rounded to three 50 ms steps.
      const flight = 0.15
      this.emitAttack(u, target, flight)
      const life = target._life
      let amount = u.atk
      u._ramp = u._last === target.id ? Math.min(4, u._ramp + 1) : 0
      u._last = target.id
      if (target.kind === 'hero') amount *= (1 + 0.25 * u._ramp) * (1 + Math.min(0.45, this.time / 800))
      if (target.kind === 'minion') amount = towerHit(u, target)
      this.after(flight, () => {
        if (target._life === life) this.damage(u, target, amount, target.kind === 'minion')
      })
      return
    }
    this.emitAttack(u, target)
    this.damage(u, target, u.atk)
    if (u.kind === 'monster' && epic(u.type)) {
      for (const h of this.heroes) {
        if (h !== target && h.hp && near(h, target, 3.2)) this.damage(u, h, u.atk * 0.5)
      }
    }
  }

  walk(u, dx, dy) {
    if (this.time >= u._faceUntil) u.angle = Math.atan2(dy, dx)
    const p = move(u, dx, dy, u.r)
    u.x = p.x
    u.y = p.y
  }

  approach(u, goal, dt, stopAt = 0) {
    const dx = goal.x - u.x,
      dy = goal.y - u.y
    const distance = Math.hypot(dx, dy)
    if (distance <= stopAt + 1e-7) return
    const step = Math.min(distance - stopAt, u.speed * (1 - u._slow) * dt) / distance
    this.walk(u, dx * step, dy * step)
  }

  buy(h, i, { automatic = false, buyParts = false } = {}) {
    if (!canShop(h)) return
    const bought = buyItem(h, i) ? [i] : buyParts ? buyComponents(h, i) : []
    if (!bought.length) return
    if (!automatic && !h.bot) h.auto = h._humanAuto = false
    recalculate(h)
    for (const value of bought) this.emit('buy', { src: h.id, x: h.x, y: h.y, value })
  }

  sell(h, i) {
    if (!canShop(h) || !sellItem(h, i)) return
    h.auto = h._humanAuto = false
    recalculate(h)
    this.emit('sell', { src: h.id, x: h.x, y: h.y, value: i })
  }

  heroTarget(h, priority, chase) {
    const range = h.range + rangeTolerance
    let best = null,
      score = Infinity
    for (const u of this.units) {
      if (u.team === h.team || !u.hp || u.locked || u.untargetable || u.kind === 'keg') continue
      const distance = Math.sqrt(attackDistanceSq(h, u)) - u.r
      if (distance > range + (chase ? 3.5 : 0) || !this.visible(h.team, u)) continue
      const group = structure(u) ? 'tower' : u.kind === 'hero' ? 'hero' : 'minion'
      const rank = group === priority ? 0 : group === 'hero' ? 1 : group === 'minion' ? 2 : 3
      const value = (distance > range ? 100 : 0) + rank * 10 + u.hp / u.maxHp + distance * 0.045
      if (value < score) {
        score = value
        best = u
      }
    }
    return best
  }

  tickStatus(h, dt) {
    for (const key in h.buffs) {
      h.buffs[key] = remaining(h.buffs[key], dt)
      if (!h.buffs[key]) {
        delete h.buffs[key]
        recalculate(h)
      }
    }
    if (h._hasteTime) {
      h._hasteTime = remaining(h._hasteTime, dt)
      if (!h._hasteTime) {
        h._haste = 0
        recalculate(h)
      }
    }
    if (h.type === 5) tickArtisan(h, dt)
    h._castLock = remaining(h._castLock, dt)
  }

  updateHero(h, dt) {
    this.tickStatus(h, dt)
    const cmd = h._input
    if (!canShop(h)) h._undo.length = 0
    if (cmd.undo) {
      if (canShop(h) && undoItem(h)) {
        h.auto = h._humanAuto = false
        recalculate(h)
      }
      delete cmd.undo
    }
    if (cmd.sell !== undefined) {
      this.sell(h, cmd.sell)
      delete cmd.sell
    }
    if (cmd.buy !== undefined) {
      this.buy(h, cmd.buy.id, cmd.buy)
      delete cmd.buy
    } else if (h.auto && canShop(h) && this.frame % 5 === h.id % 5) {
      const id = nextPurchase(h)
      if (id != null) this.buy(h, id, { automatic: true })
    }
    tickEquipment(this, h, dt, inFountain(h))
    if (cmd.useItem) {
      const use = cmd.useItem
      delete cmd.useItem
      if (h.items[use.slot] === use.id) useItem(this, h, use.slot, use)
    }
    if (!h.hp) {
      h.respawn = remaining(h.respawn, dt)
      if (!h.respawn) {
        Object.assign(h, spawnPoint(h.id), {
          hp: h.maxHp,
          mana: h.maxMana,
          angle: h.team ? Math.PI * 0.75 : -Math.PI * 0.25,
        })
        this.emit('spawn', { src: h.id, x: h.x, y: h.y })
      }
      return
    }
    const fountain = inFountain(h) && !heroes[h.type].energy
    h.mana = Math.min(h.maxMana, h.mana + (fountain ? h.maxMana * 0.35 : h.manaRegen) * dt)
    if (h._puppet) {
      const p = h._puppet
      this.tickStatus(p, dt)
      if (isDoll(p)) {
        p.level = h.level
        p.ownerBonusHp = h.maxHp - h.baseHp
        p.mana = h.mana
      } else {
        p.mana = Math.min(p.maxMana, p.mana + p.manaRegen * dt)
      }
      tickPuppetEquipment(this, p, dt)
      if (near(p, map.spawns[1 - h.team], map.fountainRadius))
        this.damage(this.cores[1 - h.team], p, p.maxHp * 0.65 * dt, true)
    }
    if (h.bot && !h.dummy && (this.frame - h.id) % decisionFrames[h.difficulty] === 0 &&
        (h.puppetId != null || (!h.airborne && !h.untargetable))) this.input(h.id, think(this, h))
    if (!h.backlash) this.act(h.puppetId == null ? h : h._puppet, dt)
  }

  act(h, dt) {
    const cmd = h._input
    if (h.dummy || h.airborne || h.untargetable) {
      cmd.recall = false
      return
    }
    const { priority, casts, ward: location } = cmd
    if (cmd.recall && !h.recall && !h.stun && !h.root && !h._dash && !h._windup) h.recall = 4
    cmd.recall = false
    cmd.ward = null
    if (location && !h.wardCd && !h.stun) vision.useTrinket(this, h, location)
    // A chase carries movement and a target in one order. Drop both before
    // walking so stale packets cannot carry the attacker into hidden brush.
    const chosen = cmd.target < 0 ? vision.wardTarget(this, h, cmd.target) : this.byId.get(cmd.target)
    if (cmd.target != null && (!chosen || chosen.locked || !canAttack(h, chosen) || !this.visible(h.team, chosen))) {
      cmd.target = null
      cmd.attack = false
      cmd.x = cmd.y = 0
    }
    const { x, y } = cmd
    const moving = !!x || !!y
    const attacking = cmd.attack || cmd.tapUntil >= this.time - 1e-7
    const aimTarget = attacking ? (cmd.target ?? h.target) : null
    h.target = null
    if (h.stun) {
      // Only dispels survive stun. Hero skills still reserve their cast time.
      for (const [slot, aim] of casts) {
        if (h.cd[slot] || (slot < 4 && h._castLock)) continue
        casts.delete(slot)
        const dx = aim.ground ? aim.x - h.x : aim.x
        const dy = aim.ground ? aim.y - h.y : aim.y
        if (cast(this, h, slot, dx, dy, !aim.ground) && slot < 4) h._castLock = castTime(h.type, slot)
      }
      return
    }
    if (h.binding) {
      this.castOrders(h, dt, aimTarget)
      return
    }
    if (moving || attacking || casts.size || location) h.recall = 0
    if (h.recall) {
      h.recall = remaining(h.recall, dt)
      if (!h.recall) {
        h.gear.recalledAt = this.time
        this.emit('recall', { src: h.id, x: h.x, y: h.y })
        Object.assign(h, spawnPoint(h.id))
      }
      return
    }
    // Plant before a windup or dash. An old move must not turn a close
    // skillshot or put an already confirmed unit lock outside cast range.
    const castFirst = moving && casts.size && [...casts].some(([slot, aim]) => {
      const def = skillFor(h, slot)
      return aim.target != null || def.windup || def.dashSpeed
    })
    if (castFirst && this.castOrders(h, dt, aimTarget)) return
    const chase = !h.bot && cmd.target != null && attacking
    const inRange = cmd.target != null && attackDistanceSq(h, chosen) <= (h.range + chosen.r + rangeTolerance) ** 2
    // A joystick retreat can cross the range boundary in this very step.
    const tap = moving && attacking && cmd.target == null && !h.attackCd && !h._castLock &&
      this.heroTarget(h, priority, false)
    // Cast recovery reserves the next attack, never a ground move. A movement
    // order can already turn the hero while the released effect travels.
    if (moving && !h._swing && !tap && !(inRange && (chase || !h.attackCd)) && !h._dash && !h._kiteFlight && !h.root && !h._windup) {
      // Follow live positions on open ground. Leave detours to the route
      // supplied by the client, and never walk through a target on cooldown.
      if (chase && clearLine(h, chosen, h.r)) this.approach(h, chosen, dt, h.range + chosen.r)
      else if (cmd.moveTo) this.approach(h, cmd.moveTo, dt)
      else {
        const distance = (dt * h.speed * (1 - h._slow)) / Math.max(1, Math.hypot(x, y))
        this.walk(h, x * distance, y * distance)
      }
    }
    if (!castFirst && this.castOrders(h, dt, aimTarget)) return
    if (h._castLock || h._dash || h._windup) return
    if (h._swing && advanceAttack(this, h)) return
    if (!attacking) return
    if (!h.attackCd) cmd.tapUntil = 0
    if (cmd.target != null) {
      if (attackDistanceSq(h, chosen) <= (h.range + chosen.r + rangeTolerance) ** 2) beginAttack(this, h, chosen)
      return
    }
    const target = tap || this.heroTarget(h, priority, !moving)
    if (!target) return
    if (attackDistanceSq(h, target) <= (h.range + target.r + rangeTolerance) ** 2) beginAttack(this, h, target)
    else if (!h.root && !h._kiteFlight) this.approach(h, target, dt)
  }

  castOrders(h, dt, aimTarget) {
    const { casts } = h._input
    for (const [skill, aim] of casts) {
      const def = skillFor(h, skill)
      if (aim.hitBy != null) {
        // The key must be within the buffer of the actual hit. Once the hit
        // opens the recast it follows the normal cooldown and cast locks.
        if (this.time > aim.hitBy + 1e-7) {
          casts.delete(skill)
          continue
        }
        if (recastPending(h, skill, this.time)) continue
        delete aim.hitBy
      }
      if (aim.second !== !!def.second) {
        casts.delete(skill)
        continue
      }
      if (aim.placement) {
        if (casts.get(1) === aim.placement) continue
        const lamp = this.byId.get(aim.placement.lampId)
        if (!lamp || !inside(lamp, aim, def.radius)) {
          casts.delete(skill)
          continue
        }
        aim.target = lamp.id
        delete aim.placement
      }
      // Losing sight cancels the original lock even partway through a dash,
      // before another hero ability is allowed to start.
      const unit = aim.target != null && resolveTarget(this, h, def, aim.target)
      if (aim.target != null && (!canTargetSpell(h, def, unit) || !this.visible(h.team, unit) || h.mana < manaCost(h, skill))) {
        casts.delete(skill)
        continue
      }
      if (skill < 4 && (h._castLock || h._windup)) continue
      if (h._dash && skill < 4 && !def.second && def.target !== 'ally') continue
      if (aim.chase && !inside(unit, h, def.range)) {
        if (h.root || h._dash || h._windup) continue
        const step = pathfind(h, unit, h.r)[0]
        if (!step) {
          casts.delete(skill)
          continue
        }
        this.approach(h, step, dt)
        if (!inside(unit, h, def.range)) return true
      }
      if (h.cd[skill] > 0) continue
      casts.delete(skill)
      h.target = aimTarget
      // A cursor pins a world point. Resolve its direction after movement and
      // any earlier dash. Stick gestures and bot requests are relative.
      const dx = aim.ground ? aim.x - h.x : aim.x
      const dy = aim.ground ? aim.y - h.y : aim.y
      const success = cast(this, h, skill, dx, dy, !aim.ground, aim.target)
      h.target = null
      if (!success) continue
      if (aim.lampCast != null) aim.lampId = h.lastLamp
      // Only a movement summoner spell interrupts a basic attack.
      if (skill >= 4 && !def.blink) return false
      cancelAttack(h)
      if (skill < 4) h._castLock = castTime(h.type, skill, def.second, isDoll(h))
      return true
    }
    return false
  }

  updateMonster(u, dt) {
    let target = this.byId.get(u.target)
    if (target?.untargetable) return
    if (!target?.hp || !near(u.home, target, 12) || !near(u, u.home, 8.5) || u._aggro <= this.time) {
      u.target = null
      u.hp = Math.min(u.maxHp, u.hp + Math.ceil(dt * 0.17 * u.maxHp))
      if (!u.root && !near(u, u.home, 0.05)) this.approach(u, u.home, dt)
      return
    }
    if (near(u, target, u.range + target.r)) this.attack(u, target)
    else if (!u.root) this.approach(u, target, dt)
  }

  updateTower(s) {
    // Inhibitors and cores require an escort after their defenders fall, but never fire.
    if (s.kind !== 'tower') {
      const blocked = s.kind === 'core'
        ? this.structures.some(t => t.team === s.team && t.tier === 4 && t.hp)
        : this.structures.some(t => t.team === s.team && t.tier === 3 && t.lane === s.lane && t.hp)
      s.locked = blocked || !this.units.some(u =>
        u.kind === 'minion' && u.team !== s.team && u.hp && near(s, u, baseSiegeRadius))
      return
    }
    // Breaching any lane exposes both guards. Each tower still needs a local escort.
    const blocked = s.tier === 4
      ? !this.inhibitors.some(t => t.team === s.team && !t.hp)
      : this.structures.some(t => t.team === s.team && t.kind === 'tower' && t.hp && t.lane === s.lane && t.tier < s.tier)
    const focus = this.time < s._focusUntil ? s._focus : null
    const escortRange = s.tier === 4 ? baseSiegeRadius : s.range + 2
    let best = null,
      score = Infinity,
      wave = false
    for (const u of this.units) {
      if (!u.hp || u.dummy || u.untargetable || u.team !== 1 - s.team || structure(u) || u.kind === 'keg') continue
      const d = dist2(s, u)
      if (u.kind === 'minion' && d <= escortRange ** 2) wave = true
      if (d > (s.range + u.r) ** 2) continue
      // Keep shooting the same soldier. Choose siege units first on the next lock.
      const rank = u.id === focus ? -2 : u.kind === 'hero' ? (u.id === s.target ? 3 : 4)
        : u.id === s.target ? -1 : troops[u.type].towerRank
      const value = rank * 200 + d
      if (value < score) {
        score = value
        best = u
      }
    }
    s.locked = blocked || !wave
    if (best) this.attack(s, best)
    else {
      s.target = null
      s._last = null
    }
  }

  callForHelp(ally, attacker) {
    protectChampion(this, ally, attacker)
  }

  updateMinion(u, dt) {
    const target = minionTarget(this, u)
    const changed = u.target !== (target?.id ?? null)
    if (changed) {
      u.target = target?.id ?? null
      u._chaseUntil = this.time + 4
    }
    const disabled = u.stun || u.airborne
    const inRange = target && inside(target, u, u.range + (u._releaseAt && !changed ? 0.4 : 0))
    if (u._releaseAt && (changed || disabled || !inRange)) {
      u._releaseAt = 0
      u.attackCd = 0
    }
    if (disabled) return
    if (inRange) minionAttack(this, u, target)
    else if (u.root) return
    else if (target) this.approach(u, target, dt)
    else marchMinion(this, u, dt)
  }

  // Deflect the line around obstacles without stopping every soldier behind one.
  separate(u) {
    let dx = 0,
      dy = 0
    for (const other of this.units) {
      if (!other.hp || other === u || other.airborne || other.untargetable || other._dash) continue
      const building = structure(other)
      const soldiers = u.kind === 'minion' && other.kind === 'minion'
      const crossing = (u.kind === 'hero' && other.kind === 'minion') ||
        (u.kind === 'minion' && other.kind === 'hero')
      if (crossing && (u.dummy || other.dummy)) continue
      if (!building && u.kind !== other.kind && !crossing) continue
      const r = (u.r + other.r) * (building ? 0.92 : soldiers ? 1.05 : 0.86)
      const d2 = dist2(u, other)
      if (d2 >= r * r) continue
      if (!building && (u.items?.includes(3046) || other.items?.includes(3046) || u.buffs?.ghost || other.buffs?.ghost || ghosted(u, this.time) || ghosted(other, this.time))) continue
      const d = Math.sqrt(d2)
      const x = d ? (u.x - other.x) / d : u.id < other.id ? 1 : -1
      const y = d ? (u.y - other.y) / d : 0
      const push = (r - d) * (building ? 1 : soldiers ? 0.5 : 0.21)
      // A queued soldier at the back of a fight steps out to the side.
      const behind = (crossing || (soldiers && u.team === other.team)) &&
        x * Math.cos(u.angle) + y * Math.sin(u.angle) < -0.5
      const slide = (building && u.kind !== 'monster') || behind ? Math.min(0.19, push) : 0
      const side = x * Math.sin(u.angle) - y * Math.cos(u.angle) > 1e-5 ? 1 : -1
      dx += push * x - slide * y * side
      dy += push * y + slide * x * side
    }
    if (Math.abs(dx) + Math.abs(dy) > 1e-5) Object.assign(u, move(u, dx, dy, u.r))
  }

  tick(dt = 0.05) {
    if (this.winner !== null) return
    this.events = []
    const second = Math.floor(this.time)
    this.time = Math.round((this.time + dt) * 1000) / 1000
    if (this.reveals.length) this.reveals = this.reveals.filter((r) => r.until > this.time + 1e-7)
    this.frame++
    const actors = this.units.filter(u => u.kind === 'hero' && (u.owner == null || u.hp))
    for (const h of actors) h.now = this.time
    if (this.time >= this.nextWave) this.spawnWave()
    if (Math.floor(this.time) !== second) {
      for (const h of this.heroes) h.gold += 3
    }
    for (const u of this.units) {
      if (u.kind === 'hero') u._attackOvershoot = u.attackCd > 0 ? Math.max(0, dt - u.attackCd) : 0
      u.attackCd = remaining(u.attackCd, dt)
      if (u.kind === 'hero' && u.owner == null) vision.tickTrinket(this, u, dt)
      u.stun = remaining(u.stun, dt)
      u.airborne = remaining(u.airborne, dt)
      u._shieldTime = remaining(u._shieldTime, dt)
      u._slowTime = remaining(u._slowTime, dt)
      if (!u._shieldTime) u.shield = 0
      if (u.tideSlow) u.tideSlow = remaining(u.tideSlow, dt * u._decay)
      u._slow = Math.max(u._slowTime ? u._fixedSlow : 0, u.tideSlow || 0)
    }
    tickKicks(this, dt)
    for (const h of actors) {
      for (let i = 0; i < h.cd.length; i++) h.cd[i] = remaining(h.cd[i], dt)
      if (h.type === 6 && h.hp) tickTide(this, h, dt)
      if (h.type === 8) tickKite(this, h, dt)
      if (h.type === 7 && h.hp) tickStars(this, h, dt)
      else h.untargetable = remaining(h.untargetable, dt)
    }
    for (const h of this.heroes) if (h.type === 9) tickSilk(this, h, dt)
    tickKegs(this)
    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (this.timers[i].time > this.time + 1e-7) continue
      const [task] = this.timers.splice(i, 1)
      task.callback()
    }
    // The release frame belongs to both casts. Consume instant orders while
    // the windup still holds the hero, then free the slot for a buffered cast.
    for (const h of actors) {
      if (!h._windup || h._windup.until > this.time + 1e-7) continue
      if (!h.airborne && h._input.casts.size) this.castOrders(h, dt, h._input.target)
      const { release } = h._windup
      h._windup = null
      release()
    }
    for (const s of this.structures) if (s.hp) this.updateTower(s)
    // Alternate which side acts first so mirrored fights aren't always awarded to blue.
    const reverse = this.frame % 2
    for (let i = 0; i < this.heroes.length; i++) {
      const h = this.heroes[reverse ? this.heroes.length - 1 - i : i]
      this.updateHero(h, dt)
      if (!h.hp) continue
      if (h.dummy) {
        if (this.time - h._combat >= 5) h.hp = h.maxHp
      } else if (inFountain(h)) {
        h.hp = Math.min(h.maxHp, h.hp + Math.ceil(h.maxHp * 0.25 * dt))
      } else if (near(h, map.spawns[1 - h.team], map.fountainRadius)) {
        this.damage(this.cores[1 - h.team], h, h.maxHp * 0.65 * dt, true)
      }
    }
    // Scan after both teams have placed wards and moved, regardless of seat order.
    for (const u of this.units) if (u.root) u.root = Math.max(0, round(u._rootUntil - this.time))
    vision.scanWards(this)
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[reverse ? this.units.length - 1 - i : i]
      if (!u.hp) continue
      if (u.kind === 'minion') {
        if (u._sideBonus) updateSideSpeed(u, this.time)
        this.updateMinion(u, dt)
      }
      if (u.kind === 'monster' && !u.stun && !u.airborne) this.updateMonster(u, dt)
    }
    this.units = this.units.filter((u) => {
      if (u.hp && !structure(u) && u.kind !== 'keg' && !u.recall && !u.airborne && !u.untargetable && !u._dash && !u._kiteFlight && !u.root) this.separate(u)
      if (u.hp || (u.kind === 'hero' && u.owner == null)) return true
      this.byId.delete(u.id)
      return false
    })
    for (const h of actors) if (h.kite) syncKite(this, h)
  }

  snapshot(team) {
    const units = []
    const wards = vision.wardSnapshot(this, team)
    for (const u of this.units) {
      const hidden = u.team !== team && !this.visible(team, u)
      if (hidden && (u.kind !== 'hero' || u.owner != null)) continue
      if (u.kind === 'hero' && u.owner != null && !u.hp) continue
      const state = {
        id: u.id,
        kind: u.kind,
        type: u.type,
        team: u.team,
        x: hidden ? -1 : round(u.x),
        y: hidden ? -1 : round(u.y),
        angle: hidden ? 0 : round(u.angle),
        r: u.r,
        hp: u.hp,
        maxHp: u.maxHp,
        range: u.range,
        target: hidden ? null : u.target,
        lane: u.lane,
        tier: u.tier,
        locked: u.locked,
        airborne: !hidden && u.airborne ? round(u.airborne) : undefined,
        root: !hidden && u.root ? round(u.root) : undefined,
        tideMark: !hidden ? u.tideMark : undefined,
        tideSlow: !hidden && u.tideSlow ? round(u.tideSlow) : undefined,
        ringSlow: !hidden && u.hp && u._slowTime && u._ringSlowUntil > this.time
          ? round(Math.min(u._slowTime, u._ringSlowUntil - this.time)) : undefined,
      }
      if (u.kind === 'minion' || u.kind === 'monster' || u.kind === 'hero') {
        state.level = u.level
        state.armor = round(resistance(u, false))
        state.mr = round(resistance(u, true))
        state.atk = round(u.atk)
        state.interval = Math.round(u.interval * 10000) / 10000
      }
      if (u.kind === 'keg') {
        Object.assign(state, { owner: u.owner, born: u.born, decay: u.decay, nextDecay: u.nextDecay, expires: u.expires, lit: u.lit })
      }
      if (u.kind === 'hero') {
        if (u.owner != null) {
          Object.assign(state, { owner: u.owner, binding: round(u.binding), maskTime: round(u.maskTime) })
          if (u.team === team) Object.assign(state, {
            leash: round(u.leash), ownerBonusHp: u.ownerBonusHp, maskDamage: u.maskDamage,
          })
          if (isDoll(u)) state.recast = u.recast.map(round)
        } else if (u.type === 9 && u.team === team) Object.assign(state, {
          puppetId: u.puppetId, maskTarget: u.maskTarget, shards: u.shards, backlash: round(u.backlash),
        })
        if (u.type === 7 || u.type === 8) {
          // The double and the anchor have their own visibility.
          const seen = p => p && (u.team === team || this.inSight(team, p))
          const point = p => ({ x: round(p.x), y: round(p.y) })
          state.recast = u.recast.map(round)
          if (u.type === 8) Object.assign(state, {
            kite: seen(u.kite) ? point(u.kite) : null,
            kiteField: seen(u.kiteField) ? point(u.kiteField) : null,
            kiteAxis: !hidden && seen(u.kite) ? u.kiteAxis : undefined,
            dashing: !hidden && !!u._kiteFlight,
            kiteTime: round(u.kiteTime), kiteShards: u.kiteShards, kiteEmpower: round(u.kiteEmpower),
            kiteMarks: u.team === team ? Array.from(u._kiteMarks, ([target, mark]) =>
              this.visible(team, target) ? { id: target.id, sources: mark.sources } : null).filter(Boolean) : undefined,
            swapRecharge: round(u.swapRecharge),
            swaps: u.swaps, weaveCd: round(u.weaveCd),
          })
          else Object.assign(state, {
            returning: u.returning,
            anchor: seen(u.anchor) ? point(u.anchor) : null,
            field: seen(u.field) ? { ...point(u.field), time: round(u.field.time), guard: u.field.guard } : null,
            stars: u.stars, starTime: round(u.starTime), empower: round(u.empower),
          })
        }
        if (u.type === 6) {
          Object.assign(state, {
            recast: u.recast.map(round), qTarget: hidden ? null : u.qTarget, dashing: !hidden && !!u._dash,
            flurry: u.flurry, flurryTime: round(u.flurryTime),
          })
          if (u.team === team && (u._windup || u._wave)) {
            const pending = [0, 1].filter(i => recastPending(u, i, this.time))
            if (pending.length) state.recastPending = pending
          }
        }
        if (u.type === 5) Object.assign(state, {
          charges: u.charges, recharge: round(u.recharge), burnCd: round(u.burnCd),
          silver: u.silver, upgrades: u.upgrades.slice(),
        })
        Object.assign(state, {
          hidden,
          name: u.name,
          bot: u.bot,
          canPlaceDummy: u.team === team && this.canPlaceDummy(u) ? true : undefined,
          canRefill: u.team === team ? this.canRefill(u) : undefined,
          auto: u.auto,
          autoLearn: u.autoLearn,
          ranks: u.ranks.slice(),
          spells: u.spells.slice(),
          points: u.points,
          mana: round(u.mana),
          maxMana: u.maxMana,
          manaRegen: round(u.manaRegen),
          hpRegen: round(u.hpRegen * received(u) * (wounded(u) ? 0.6 : 1)),
          baseAtk: round(u.baseAtk),
          baseHp: u.baseHp,
          xp: Math.floor(u.xp + 1e-7),
          nextXp: u.nextXp,
          gold: u.gold,
          cs: u.cs,
          canShop: u.team === team && canShop(u),
          items: u.items.slice(),
          stacks: u.stacks.slice(),
          sizePct: u.gearStats.sizePct || undefined,
          untargetable: hidden ? 0 : round(u.untargetable),
          ...(u.team === team && {
            progress: u.items.map(id => progression.counter(u, id)),
            canUndo: canShop(u) && u._undo.length > 0,
            gearCd: Object.fromEntries(Object.entries(u.gearCd).map(([id, time]) => [id, round(time)])),
            bootsUnlocked: u.bootsUnlocked, brokenArmguard: u.brokenArmguard,
            jungleDone: u.jungleDone, jungleTreats: u.jungleTreats, supportDone: u.supportDone,
            supportGold: u.supportGold, midPoints: u.midPoints == null ? undefined : Math.floor(u.midPoints),
            abilityHaste: u.abilityHaste, basicHaste: u.basicHaste, ultHaste: u.ultHaste, summonerHaste: u.summonerHaste,
          }),
          cd: u.cd.map(round),
          ...(u.team === team && vision.trinketSnapshot(u)),
          recall: hidden ? 0 : round(u.recall),
          respawn: round(u.respawn),
          k: u.k,
          d: u.d,
          a: u.a,
          shield: u.shield + defense.shields(u),
          stun: round(u.stun),
          buffs: Object.fromEntries(Object.entries(u.buffs).map(([key, t]) => [key, round(t)])),
          crit: u.crit,
          ap: round(u.ap),
          lifesteal: round(u.lifesteal),
          attackCd: round(u.attackCd),
          windup: !hidden && u._swing ? round(u._swing.release - this.time) : undefined,
          windupTotal: !hidden && u._swing ? u._swing.duration : undefined,
          castLock: !hidden && u._castLock ? round(u._castLock) : undefined,
          speed: round(u.speed * (1 - u._slow)),
          cdr: u.cdr,
        })
      }
      units.push(state)
    }
    const events = this.events
      .filter((e) => {
        if (e.kind === 'kiteShard') return this.inSight(team, e) && this.inSight(team, { x: e.tx, y: e.ty })
        if (e.targetTeam === team) return true
        if (['kill', 'boss', 'tower', 'rain', 'sun'].includes(e.kind)) return true
        if (e.kind === 'cast' && e.type === 5 && e.skill === 2) return true
        // Damage coordinates belong to the victim, even for our own projectiles.
        if (e.kind === 'damage' || e.kind === 'death' || e.kind === 'weave')
          return this.inSight(team, e) || this.visible(team, this.byId.get(e.target))
        if (e.team === team) return true
        if (e.kind === 'buy' || e.kind === 'sell' || e.kind === 'sweep') return false
        // A visible departure does not grant sight of a landing point in fog.
        if ((e.kind === 'kite' || (e.kind === 'cast' && (e.type === 8 || e.type === 9 || (e.type === 7 && e.skill === 0)))) &&
            !this.inSight(team, { x: e.tx, y: e.ty })) return false
        // A neutral camp may still be fighting an enemy hidden from this team.
        if (e.kind === 'attack' && e.team === 2 && this.byId.get(e.target)?.team !== team &&
            !this.inSight(team, { x: e.tx, y: e.ty })) return false
        return this.inSight(team, e)
      })
      .map((e) => {
        if (e.kind === 'kill' && e.targetTeam !== team && !this.inSight(team, e))
          return { ...e, x: -1, y: -1 }
        if (e.kind === 'cast' && e.type === 5 && e.skill === 2 && e.team !== team && !this.inSight(team, e))
          return { ...e, x: e.tx, y: e.ty }
        return { ...e, x: round(e.x), y: round(e.y) }
      })
    const reveals = this.reveals
      .filter((r) => r.team === team)
      .map(({ x, y, brush, radius }) => radius
        ? { x: round(x), y: round(y), radius }
        : { x: round(x), y: round(y), brush })
    const epics = {
      dragon: round(Math.max(0, this.epicAt.dragon - this.time)),
      titan: round(Math.max(0, this.epicAt.titan - this.time)),
    }
    return { time: this.time, winner: this.winner, units, wards, reveals, events, epics, kills: this.kills.slice() }
  }
}
