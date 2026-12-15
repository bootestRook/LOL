import { map, move, brushAt, pathfind } from '../shared/map.js'
import { heroes, items, recommend, canLearn, salePrice, firstWaveAt, waveInterval, castBuffer, castTime, defaultSpells, skillFor, manaCost, upgradeCost, upgrades } from '../shared/data.js'
import { canAttack, canTargetSpell, inside } from '../shared/aim.js'
import { learnKeg, tickArtisan, tickKegs } from './lanterns.js'
import { waveStats, laneTroops } from './waves.js'
import { brushReveal, visionRadius, ward, wardLocation } from '../shared/vision.js'
import { cast, resolveTarget } from './abilities.js'
import { initTide, resetTide, tickTide } from './tide.js'
import { tickKicks } from './kick.js'
import { advanceAttack, beginAttack, cancelAttack } from './attacks.js'
import { think, decisionFrames } from './bots.js'

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
const near = (a, b, r) => dist2(a, b) <= r * r
const structure = (u) => u.kind === 'tower' || u.kind === 'core'
const epic = (type) => type === 'dragon' || type === 'titan'
const clamp = (n, limit) => Math.max(-limit, Math.min(limit, n))
const remaining = (n, dt) => (n > dt + 1e-7 ? n - dt : 0)
const round = (n) => Math.round(n * 100) / 100
// Both endpoints are sent to the client to the nearest 0.01 metre.
const rangeTolerance = Math.SQRT2 / 100
const freshInput = () => ({ x: 0, y: 0, attack: false, priority: 'hero', casts: new Map() })
const maxLevel = 18
const xpFor = (level) => (level === maxLevel ? 0 : 78 + 21 * level)
const inFountain = (h) => near(h, map.spawns[h.team], 5.5)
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

// Get a complete basic kit early, then prioritise each role's most useful skills.
const learnOrder = [
  [1, 0, 3],
  [0, 3, 1],
  [0, 1, 3],
  [0, 3, 1],
  [0, 1, 3],
  [0, 1, 3],
  [0, 1, 3],
]
const defaultPriority = [2, 0, 1, 3]
const priorityOrder = [defaultPriority, [2, 0, 3, 1], defaultPriority, defaultPriority, [2, 1, 0, 3], defaultPriority, [2, 0, 3, 1]]

function learn(h, index) {
  if (!canLearn(h, index)) return
  h.ranks[index]++
  if (h.type === 5 && index === 1) learnKeg(h)
  h.points--
}

function train(h) {
  while (h.autoLearn && h.points) {
    const first = learnOrder[h.type].find((i) => !h.ranks[i])
    const index = first ?? priorityOrder[h.type].find((i) => canLearn(h, i))
    if (index === undefined) break
    learn(h, index)
  }
}

// The first ten IDs stay bound to seats for the whole match, including during reconnects.
function spawnPoint(id) {
  const team = Math.floor(id / 5)
  const offset = (id % 5) - 2
  const sign = team ? -1 : 1
  const p = map.spawns[team]
  return { x: p.x + 2.35 * offset * sign, y: p.y - 1.3 * Math.abs(offset) * sign }
}

function recalculate(h) {
  const def = heroes[h.type]
  const stats = (key) => h.items.reduce((total, i) => total + (items[i][key] || 0), 0)
  const baseHP = def.hp * (1 + 0.062 * (h.level - 1))
  h.baseHp = Math.round(baseHP)
  const newMax = Math.round((baseHP + stats('hp')) * (h.buffs.titan ? 1.12 : 1))
  if (h.hp > 0) h.hp = Math.max(1, Math.min(newMax, h.hp + Math.max(0, newMax - h.maxHp)))
  h.maxHp = newMax
  const maxMana = def.energy ? def.mana : def.mana + 22 * (h.level - 1) + stats('mana')
  h.mana = Math.min(maxMana, h.mana + Math.max(0, maxMana - h.maxMana))
  h.maxMana = maxMana
  h.manaRegen = def.energy ? def.manaRegen : def.manaRegen + 0.16 * (h.level - 1) + (h.buffs.blue ? 6 : 0)
  const base = def.atk * (1 + 0.06 * (h.level - 1))
  h.baseAtk = Math.round(base)
  h.crit = stats('crit')
  h.ap = stats('ap')
  h.spellblade = h.items.some((i) => items[i].spellblade)
  const atk = base + stats('atk')
  h.atk = Math.round(atk * (h.buffs.dragon ? 1.1 : 1) * (h.buffs.red ? 1.1 : 1))
  h.speed = (def.speed + stats('speed') + (h.buffs.blue ? 0.5 : 0)) * (1 + h._haste)
  h._attackSpeed = stats('haste') + 0.012 * (h.level - 1)
  h.interval = def.interval / (1 + h._attackSpeed + (h.flurry ? 0.4 : 0))
  h.cdr = Math.min(0.4, stats('cdr') + (h.buffs.blue ? 0.15 : 0))
  h.armor = stats('armor')
  h.lifesteal = stats('lifesteal')
}

function award(h, gold, xp) {
  h.gold += gold
  if (h.level === maxLevel) return
  h.xp += xp
  while (h.level < maxLevel && h.xp >= h.nextXp) {
    h.xp -= h.nextXp
    h.nextXp = xpFor(++h.level)
    if (h.level === maxLevel) h.xp = 0
    h.points++
    train(h)
    recalculate(h)
  }
}

const camps = {
  small: { hp: 580, atk: 45, r: 0.7, spawn: 0, respawn: 45, gold: 62, xp: 80 },
  red: { hp: 1120, atk: 68, r: 1.1, spawn: 0, respawn: 65, gold: 100, xp: 128 },
  blue: { hp: 1120, atk: 68, r: 1.1, spawn: 0, respawn: 65, gold: 100, xp: 128 },
  dragon: { hp: 3900, atk: 155, r: 2, spawn: 75, respawn: 100, gold: 92, xp: 105 },
  titan: { hp: 5800, atk: 210, r: 2, spawn: 140, respawn: 135, gold: 120, xp: 140 },
}

const troops = {
  melee: { interval: 0.8, range: 1.1, r: 0.4, gold: 48, xp: 36 },
  ranged: { interval: 1.5, range: 5.5, r: 0.4, gold: 42, xp: 33 },
  cannon: { interval: 1, range: 3, r: 0.5, gold: 75, xp: 58 },
  super: { interval: 1 / 0.85, range: 1.7, r: 0.64, gold: 75, xp: 58 },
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
      const { name, hero: type, bot, lane = id % 5, difficulty = 1, spells = defaultSpells } = seat
      const def = heroes[type]
      const h = this.add({
        ...spawnPoint(id),
        team: Math.floor(id / 5),
        kind: 'hero',
        type,
        name,
        bot,
        lane,
        difficulty,
        spells,
        auto: bot,
        autoLearn: bot,
        _humanAuto: false,
        _humanLearn: false,
        _input: freshInput(),
        _castLock: 0,
        _swing: null,
        _life: 0,
        hp: def.hp,
        mana: def.mana,
        maxMana: def.mana,
        _haste: 0,
        _hasteTime: 0,
        range: def.range,
        r: 0.6,
        level: 1,
        xp: 0,
        nextXp: xpFor(1),
        gold: 500,
        cs: 0,
        items: [],
        cd: [0, 0, 0, 0, 0, 0],
        ward: null,
        wardCd: 0,
        ranks: [0, 0, 0, 0],
        points: 1,
        recall: 0,
        respawn: 0,
        buffs: {},
        k: 0,
        d: 0,
        a: 0,
        _streak: 0,
        _multiKill: 0,
        _lastKill: 0,
        _hitBy: new Map(),
        _combat: -10,
      }, id)
      if (type === 5) Object.assign(h, {
        charges: 0, recharge: 0, burnCd: 0, silver: 0, upgrades: upgrades.map(() => false),
      })
      if (type === 6) initTide(h)
      recalculate(h)
      train(h)
      this.heroes.push(h)
    }
    const towers = map.towers.map((t) =>
      this.add({
        ...t,
        kind: 'tower',
        type: t.tier,
        r: 1.4,
        range: 8.5,
        hp: 3000 + 1800 * t.tier,
        atk: 160 + 38 * t.tier,
        interval: 0.95,
        locked: true,
      }),
    )
    this.cores = map.cores.map((p, team) =>
      this.add({
        ...p,
        team,
        kind: 'core',
        type: 0,
        r: 2.4,
        range: 9.5,
        hp: 8900,
        atk: 330,
        interval: 0.9,
        locked: true,
      }),
    )
    this.structures = [...towers, ...this.cores]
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
    const def = camps[type]
    const factor = 1 + Math.min(this.time / 490, 1.5)
    this.add({
      x: home.x,
      y: home.y,
      home,
      kind: 'monster',
      team: 2,
      type,
      angle: type === 'dragon' ? -Math.PI / 4 : (3 * Math.PI) / 4,
      hp: Math.round(def.hp * factor),
      atk: Math.round(def.atk * factor),
      interval: 1.2,
      r: def.r,
      range: def.r + 1.3,
      speed: 4.2,
      _aggro: 0,
    })
  }

  spawnWave() {
    this.wave++
    this.nextWave += waveInterval
    const stats = waveStats(this.wave)
    for (let team = 0; team < 2; team++) {
      const titan = this.heroes.some((h) => h.team === team && h.buffs.titan)
      // The high-ground tower is this map's final lane objective.
      const breached = new Set(this.structures
        .filter((s) => s.team !== team && s.tier === 3 && !s.hp)
        .map((s) => s.lane))
      for (let lane = 0; lane < 3; lane++) {
        const path = team ? map.lanes[lane].slice().reverse() : map.lanes[lane]
        const types = laneTroops(stats.hasCannon, breached, lane)
        const angle = Math.atan2(path[1].y - path[0].y, path[1].x - path[0].x)
        // Leave a gap between hitboxes, even for two adjacent super minions.
        let offset = 10.5
        for (const type of types) {
          const def = troops[type]
          offset -= def.r
          this.add({
            kind: 'minion',
            type,
            team,
            lane,
            _path: path,
            _step: 1,
            x: path[0].x + offset * Math.cos(angle),
            y: path[0].y + offset * Math.sin(angle),
            angle,
            hp: stats[type].hp,
            atk: stats[type].atk * (titan ? 1.3 : 1),
            interval: def.interval,
            r: def.r,
            range: def.range,
            speed: stats.speed,
          })
          offset -= def.r + 0.1
        }
      }
    }
  }

  setBot(id, bot) {
    const h = this.byId.get(id)
    if (this.winner !== null || h?.kind !== 'hero' || h.bot === bot) return
    h.bot = bot
    h._input = freshInput()
    cancelAttack(h)
    h.auto = bot || h._humanAuto
    h.autoLearn = bot || h._humanLearn
    train(h)
    h.recall = 0
    h.target = null
    delete h._brain
  }

  input(id, data) {
    const h = this.byId.get(id)
    if (this.winner !== null || h?.kind !== 'hero' || !data) return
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
    if (Number.isInteger(data.buy) && items[data.buy]) cmd.buy = data.buy
    if (Number.isInteger(data.sell) && items[data.sell]) cmd.sell = data.sell
    if (!h.hp) return
    if (data.stop === true || data.recall === true) {
      cancelAttack(h)
      Object.assign(cmd, freshInput(), {
        recall: data.recall === true,
        tapUntil: 0,
        ward: null,
        target: null,
      })
      if (data.stop) h.recall = 0
      return
    }
    if (Number.isFinite(data.x) || Number.isFinite(data.y) || typeof data.attack === 'boolean' ||
        Number.isInteger(data.target) || data.target === null) cancelPursuit(cmd)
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
    if (!h.wardCd && !h.airborne && Number.isFinite(point?.x) && Number.isFinite(point?.y)) {
      cancelPursuit(cmd)
      cmd.ward = { x: point.x, y: point.y }
    }
    const s = data.cast
    const aim = s?.ground ?? s
    if (
      s &&
      Number.isInteger(s.skill) &&
      s.skill >= 0 &&
      s.skill < h.cd.length &&
      !h.airborne &&
      (!h.stun || skillFor(h, s.skill).dispel) &&
      h.cd[s.skill] <= castBuffer + 1e-7 &&
      Number.isFinite(aim.x) &&
      Number.isFinite(aim.y)
    ) {
      // At most one entry per skill. A second press updates aim without changing order.
      const limit = s.ground ? map.size * 2 : map.size
      const order = { x: clamp(aim.x, limit), y: clamp(aim.y, limit), ground: !!s.ground }
      const def = skillFor(h, s.skill)
      order.second = !!def.second
      if (def.target && !h.bot) {
        const point = order.ground ? order : order.x || order.y ? { x: h.x + order.x, y: h.y + order.y } : null
        const pending = cmd.ward && { id: h.id, ...wardLocation(h, cmd.ward) }
        const unit = resolveTarget(this, h, def, s.target, point, pending)
        if (!canTargetSpell(h, def, unit) || !this.visible(h.team, unit)) return
        if ((s.skill < 4 && !h.ranks[s.skill]) || h.mana < manaCost(h, s.skill)) return
        order.target = unit.id
        order.chase = !inside(unit, h, def.range)
        if (order.chase) {
          // An in-range cast or tap leaves the player's current move intact.
          // Do not take it over if the target just crossed the edge in transit.
          if (s.chase === false) return
          cancelAttack(h)
          Object.assign(cmd, { x: 0, y: 0, attack: false, target: null, tapUntil: 0 })
        }
      }
      cancelPursuit(cmd)
      cmd.casts.set(s.skill, order)
    }
  }

  after(delay, callback) {
    this.timers.push({ time: this.time + delay, callback })
  }

  emit(kind, fields) {
    const source = this.byId.get(fields.src)
    this.events.push({ id: ++this.eventId, kind, team: source?.team, type: source?.type, ...fields })
  }

  emitAttack(source, target, flight) {
    const { x, y } = source
    const brush = brushAt(x, y)
    if (brush !== -1 && target.team !== 2 && target.team !== source.team) {
      this.reveals.push({ team: target.team, x, y, brush, until: this.time + brushReveal.duration })
    }
    this.emit('attack', { src: source.id, target: target.id, x, y, tx: target.x, ty: target.y, flight })
  }

  reveal(team, { x, y }, radius, seconds) {
    this.reveals.push({ team, x, y, radius, until: this.time + seconds })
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
      if (unit.ward && observes(unit.ward, p, ward.radius, brush)) return true
      if (unit.hp && observes(unit, p, visionRadius(unit), brush)) return true
    }
    return false
  }

  visible(team, unit) {
    if (!unit || unit.hp <= 0) return false
    if (team === unit.team || structure(unit)) return true
    if (this.heroes.some(h => h.team === team && h.type === 6 &&
      (h.qTarget === unit.id || h._echo.includes(unit)))) return true
    return this.inSight(team, unit)
  }

  shield(unit, amount, duration) {
    if (!unit.hp || structure(unit)) return
    unit.shield = Math.max(unit.shield, Math.round(amount))
    unit._shieldTime = Math.max(unit._shieldTime, duration)
  }

  slow(unit, fraction, duration) {
    if (!unit.hp || structure(unit) || epic(unit.type)) return
    unit._fixedSlow = Math.max(unit._slowTime ? unit._fixedSlow : 0, fraction)
    unit._slow = Math.max(unit._fixedSlow, unit.tideSlow || 0)
    unit._slowTime = Math.max(unit._slowTime, unit.buffs?.cleanse ? duration * 0.35 : duration)
  }

  haste(unit, fraction, duration) {
    if (!unit.hp || unit.kind !== 'hero') return
    unit._haste = Math.max(unit._haste, fraction)
    unit._hasteTime = Math.max(unit._hasteTime, duration)
    recalculate(unit)
  }

  stun(unit, duration) {
    if (!unit.hp || structure(unit) || epic(unit.type)) return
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

  heal(source, target, amount) {
    if (target.hp <= 0 || structure(target) || !(amount > 0)) return 0
    const value = Math.min(Math.round(target.buffs?.ignite ? amount * 0.6 : amount), target.maxHp - target.hp)
    if (value > 0) {
      target.hp += value
      this.emit('heal', { src: source.id, target: target.id, x: target.x, y: target.y, value })
    }
    return value
  }

  damage(source, target, amount, trueDamage = false, penetration = 0) {
    if (this.winner !== null || target.hp <= 0 || target.locked || target.kind === 'keg' || !(amount > 0)) return 0
    if (target.kind === 'hero') {
      target.recall = 0
      target._combat = this.time
      if (source.kind === 'hero') {
        source._combat = this.time
        target._hitBy.delete(source.id)
        target._hitBy.set(source.id, this.time)
        for (const s of this.structures) {
          if (s.team === target.team && s.hp && near(s, source, s.range + source.r)) {
            s._focus = source.id
            s._focusUntil = this.time + 2.5
          }
        }
      }
    } else if (target.kind === 'monster' && near(target.home, source, 12)) {
      target._aggro = this.time + 5
      target.target = source.id
    }
    if (!trueDamage) amount *= (source.buffs?.exhaust ? 0.65 : 1) * (1 - (target.armor || 0) * (1 - penetration))
    const strike = Math.max(1, Math.round(amount))
    const absorbed = Math.min(target.shield, strike)
    target.shield -= absorbed
    const value = Math.min(target.hp, strike - absorbed)
    target.hp -= value
    const fields = {
      src: source.id,
      target: target.id,
      x: target.x,
      y: target.y,
      targetTeam: target.team,
      targetKind: target.kind,
      targetType: target.type,
    }
    this.emit('damage', { ...fields, value, absorbed })
    if (!target.hp) this.death(source, target, fields)
    return value
  }

  death(source, target, fields) {
    const farm = target.kind === 'monster' ? camps[target.type] : troops[target.type]
    this.emit('death', { ...fields, gold: source.kind === 'hero' ? farm?.gold : undefined })
    if (target.kind === 'hero') {
      cancelAttack(target)
      target._castLock = 0
      target._windup = null
      if (target.type === 6) resetTide(target)
      target._bladeUntil = 0
      target._life++
      target.d++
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
        award(killer, gold, 74 - gap * 15)
        for (const [id] of attackers.slice(1)) {
          const assistant = this.byId.get(id)
          assistant.a++
          award(assistant, 65 - gap * 10, 40 - gap * 7)
        }
      }
      target._hitBy.clear()
      const credited = killer ?? source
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
      })
      return
    }
    if (structure(target)) {
      this.emit('tower', fields)
      for (const h of this.heroes) if (h.team === source.team) award(h, 72, 65)
      if (target.kind === 'core') this.winner = source.team
      return
    }
    if (target.kind === 'monster') {
      const { gold, xp, respawn } = camps[target.type]
      if (source.kind === 'hero') source.cs++
      const isBoss = epic(target.type)
      if (isBoss) {
        this.epicAt[target.type] = this.time + respawn
        this.emit('boss', fields)
      }
      for (const h of this.heroes) {
        if (h.team !== source.team) continue
        if (isBoss || h === source) {
          award(h, gold, xp)
          if (target.type !== 'small') h.buffs[target.type] = isBoss ? 90 : 65
          recalculate(h)
        } else if (h.hp && near(h, target, 10)) award(h, 20, 32)
      }
      this.after(respawn, () => this.spawnMonster(target.home))
      return
    }
    const def = troops[target.type]
    for (const h of this.heroes) {
      if (h.team !== source.team || !h.hp) continue
      if (h === source) {
        h.cs++
        award(h, def.gold, def.xp)
      } else if (near(h, target, 14)) award(h, 5, def.xp)
    }
  }

  attack(u, target) {
    u.target = target.id
    if (u.attackCd > 0) return
    u.angle = Math.atan2(target.y - u.y, target.x - u.x)
    u.attackCd = u.interval
    u._faceUntil = this.time + 0.25
    this.emitAttack(u, target)
    let amount = u.atk
    if (structure(u)) {
      u._ramp = u._last === target.id ? Math.min(4, u._ramp + 1) : 0
      u._last = target.id
      if (target.kind === 'hero') amount *= (1 + 0.25 * u._ramp) * (1 + Math.min(0.45, this.time / 800))
    } else if (u.kind === 'minion') {
      if (structure(target) || target.kind === 'hero') amount *= 0.5
    }
    this.damage(u, target, amount)
    if (u.kind === 'monster' && epic(u.type)) {
      for (const h of this.heroes) {
        if (h !== target && h.hp && near(h, target, 3.2)) this.damage(u, h, amount * 0.5)
      }
    }
  }

  walk(u, dx, dy) {
    if (this.time >= u._faceUntil) u.angle = Math.atan2(dy, dx)
    const p = move(u, dx, dy, u.r)
    u.x = p.x
    u.y = p.y
  }

  approach(u, goal, dt) {
    const dx = goal.x - u.x,
      dy = goal.y - u.y
    const step = Math.min(1, (u.speed * (1 - u._slow) * dt) / (Math.hypot(dx, dy) || 1))
    this.walk(u, dx * step, dy * step)
  }

  buy(h, i) {
    const item = items[i]
    if (!canShop(h) || !item || h.items.length >= 6 || h.items.includes(i) || h.gold < item.cost) return
    h.gold -= item.cost
    h.items.push(i)
    recalculate(h)
    this.emit('buy', { src: h.id, x: h.x, y: h.y, value: i })
  }

  sell(h, i) {
    if (!canShop(h) || !h.items.includes(i)) return
    if (items[i].spellblade) h._bladeUntil = 0
    h.items.splice(h.items.indexOf(i), 1)
    h.auto = h._humanAuto = false
    h.gold += salePrice(i)
    recalculate(h)
    this.emit('sell', { src: h.id, x: h.x, y: h.y, value: i })
  }

  heroTarget(h, priority, chase) {
    let best = null,
      score = Infinity
    for (const u of this.units) {
      if (u.team === h.team || !u.hp || u.locked || u.kind === 'keg') continue
      const distance = Math.sqrt(dist2(h, u)) - u.r
      if (distance > h.range + (chase ? 3.5 : 0) || !this.visible(h.team, u)) continue
      const group = structure(u) ? 'tower' : u.kind === 'hero' ? 'hero' : 'minion'
      const rank = group === priority ? 0 : group === 'hero' ? 1 : group === 'minion' ? 2 : 3
      const value = (distance > h.range ? 100 : 0) + rank * 10 + u.hp / u.maxHp + distance * 0.045
      if (value < score) {
        score = value
        best = u
      }
    }
    return best
  }

  updateHero(h, dt) {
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
    h.wardCd = remaining(h.wardCd, dt)
    const cmd = h._input
    if (cmd.sell !== undefined) {
      this.sell(h, cmd.sell)
      delete cmd.sell
    }
    if (cmd.buy !== undefined) {
      this.buy(h, cmd.buy)
      delete cmd.buy
    } else if (h.auto && canShop(h) && h.items.length < 6 && this.frame % 5 === h.id % 5) {
      this.buy(
        h,
        recommend(h.type).find((i) => !h.items.includes(i)),
      )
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
    if (h.airborne) {
      cmd.recall = false
      return
    }
    if (h.bot && (this.frame - h.id) % decisionFrames[h.difficulty] === 0) this.input(h.id, think(this, h))
    const { priority, casts, ward: location } = cmd
    if (cmd.recall && !h.recall && !h.stun && !h.root && !h._dash && !h._windup) h.recall = 4
    cmd.recall = false
    cmd.ward = null
    if (location && !h.wardCd && !h.stun) {
      h.ward = { id: h.id, ...wardLocation(h, location), remaining: ward.duration }
      h.wardCd = ward.cooldown
    }
    // A chase carries movement and a target in one order. Drop both before
    // walking so stale packets cannot carry the attacker into hidden brush.
    const chosen = cmd.target != null ? this.byId.get(cmd.target) : null
    if (cmd.target != null && (!chosen || !canAttack(h, chosen) || !this.visible(h.team, chosen))) {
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
      for (const slot of casts.keys()) {
        if (h.cd[slot] || (slot < 4 && h._castLock)) continue
        casts.delete(slot)
        if (cast(this, h, slot) && slot < 4) h._castLock = castTime(h.type, slot)
      }
      return
    }
    if (moving || attacking || casts.size || location) h.recall = 0
    if (h.recall) {
      h.recall = remaining(h.recall, dt)
      if (!h.recall) {
        this.emit('recall', { src: h.id, x: h.x, y: h.y })
        Object.assign(h, spawnPoint(h.id))
      }
      return
    }
    const ready = !h.attackCd && chosen?.hp && !chosen.locked && near(h, chosen, h.range + chosen.r + rangeTolerance)
    // Cast recovery reserves the next attack, never a ground move. A movement
    // order can already turn the hero while the released effect travels.
    if (moving && !h._swing && !ready && !h._dash && !h.root && !h._windup) {
      const distance = (dt * h.speed * (1 - h._slow)) / Math.max(1, Math.hypot(x, y))
      this.walk(h, x * distance, y * distance)
    }
    if (this.castOrders(h, dt, aimTarget)) return
    if (h._castLock || h._dash || h._windup) return
    if (h._swing && advanceAttack(this, h)) return
    if (!attacking) return
    if (!h.attackCd) cmd.tapUntil = 0
    if (cmd.target != null) {
      if (!chosen.locked && near(h, chosen, h.range + chosen.r + rangeTolerance)) beginAttack(this, h, chosen)
      return
    }
    const target = this.heroTarget(h, priority, !moving)
    if (!target) return
    if (near(h, target, h.range + target.r)) beginAttack(this, h, target)
    else if (!h.root) this.approach(h, target, dt)
  }

  castOrders(h, dt, aimTarget) {
    const { casts } = h._input
    for (const [skill, aim] of casts) {
      const def = skillFor(h, skill)
      if (aim.second !== !!def.second) {
        casts.delete(skill)
        continue
      }
      if (skill < 4 && (h._castLock || h._windup)) continue
      if (h._dash && skill < 4 && !def.second && def.target !== 'ally') continue
      // Check the original unit even during cooldown buffering. Losing sight
      // ends this order permanently, without walking to its last known point.
      if (aim.target != null) {
        const unit = resolveTarget(this, h, def, aim.target)
        if (!canTargetSpell(h, def, unit) || !this.visible(h.team, unit) || h.mana < manaCost(h, skill)) {
          casts.delete(skill)
          continue
        }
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
      // Only a movement summoner spell interrupts a basic attack.
      if (skill >= 4 && !def.blink) return false
      cancelAttack(h)
      if (skill < 4) h._castLock = castTime(h.type, skill, def.second)
      return true
    }
    return false
  }

  updateMonster(u, dt) {
    let target = this.byId.get(u.target)
    if (!target?.hp || !near(u.home, target, 12) || !near(u, u.home, 8.5) || u._aggro <= this.time) {
      u.target = null
      u.hp = Math.min(u.maxHp, u.hp + Math.ceil(dt * 0.17 * u.maxHp))
      if (!near(u, u.home, 0.05)) this.approach(u, u.home, dt)
      return
    }
    if (near(u, target, u.range + target.r)) this.attack(u, target)
    else this.approach(u, target, dt)
  }

  updateTower(s) {
    // A minion escort and a clear preceding tier are both required to siege.
    const blocked =
      s.kind === 'core'
        ? !this.structures.some((t) => t.team === s.team && t.tier === 3 && !t.hp)
        : this.structures.some((t) => t.team === s.team && t.hp && t.lane === s.lane && t.tier < s.tier)
    const focus = this.time < s._focusUntil ? s._focus : null
    let best = null,
      score = Infinity,
      wave = false
    for (const u of this.units) {
      if (!u.hp || u.team !== 1 - s.team || structure(u) || u.kind === 'keg') continue
      const d = dist2(s, u)
      if (u.kind === 'minion' && d <= (s.range + 2) ** 2) wave = true
      if (d > (s.range + u.r) ** 2) continue
      const rank = u.id === focus ? -1 : u.kind === 'minion' ? 0 : 1
      const value = rank * 200 + (u.id === s.target ? -100 : 0) + d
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

  // Only a basic hit on a champion calls nearby lane minions off their wave.
  // A projectile may land after its owner has already disappeared.
  callForHelp(ally, attacker) {
    if (!this.visible(ally.team, attacker)) return
    for (const u of this.units) {
      if (u.kind !== 'minion' || u.team !== ally.team || !u.hp || !near(u, ally, 8)) continue
      if (!near(u, attacker, 7.2 + attacker.r)) continue
      const current = this.byId.get(u.target)
      if (current && structure(current)) continue
      u._focus = attacker.id
      u._focusUntil = this.time + 2
    }
  }

  updateMinion(u, dt) {
    const focus = this.time < u._focusUntil ? u._focus : null
    let best = null,
      score = Infinity
    for (const v of this.units) {
      if (v.team !== 1 - u.team || !v.hp || v.locked || v.kind === 'keg') continue
      const d = dist2(u, v)
      if (d > (7.2 + v.r) ** 2 || !this.visible(u.team, v)) continue
      if (v.id === focus) {
        best = v
        break
      }
      const rank = v.kind === 'minion' ? 0 : structure(v) ? 1 : 2
      const value = d + rank * 42 - (v.id === u.target ? 9 : 0)
      if (value < score) {
        score = value
        best = v
      }
    }
    // A stun pauses actions, not loss of sight or the call-for-help timer.
    u.target = best?.id ?? null
    if (u.target !== focus) u._focus = null
    if (u.stun) return
    if (best) {
      if (near(u, best, u.range + best.r)) this.attack(u, best)
      else this.approach(u, best, dt)
      return
    }
    const path = u._path
    if (u._step < path.length - 1 && near(u, path[u._step], 2.5)) u._step++
    this.approach(u, path[u._step], dt)
  }

  // Gently separate clustered allies and slide mobile units off raised building
  // bases. The slight tangent avoids a dead stop on a centre-line approach.
  separate(u) {
    let dx = 0,
      dy = 0
    for (const other of this.units) {
      if (!other.hp || other === u || other.airborne || other._dash || (!structure(other) && other.kind !== u.kind)) continue
      const building = structure(other)
      if (!building && (u.buffs?.ghost || other.buffs?.ghost)) continue
      const r = (u.r + other.r) * (building ? 0.92 : 0.86)
      const d2 = dist2(u, other)
      if (d2 >= r * r) continue
      const d = Math.sqrt(d2)
      const x = d ? (u.x - other.x) / d : u.id < other.id ? 1 : -1
      const y = d ? (u.y - other.y) / d : 0
      const push = (r - d) * (building ? 1 : 0.21)
      const slide = building && u.kind !== 'monster' ? Math.min(0.19, push) : 0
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
    if (this.time >= this.nextWave) this.spawnWave()
    if (Math.floor(this.time) !== second) {
      for (const h of this.heroes) award(h, 3, 2)
    }
    for (const u of this.units) {
      if (u.kind === 'hero') u._attackOvershoot = u.attackCd > 0 ? Math.max(0, dt - u.attackCd) : 0
      u.attackCd = remaining(u.attackCd, dt)
      if (u.ward) {
        u.ward.remaining = remaining(u.ward.remaining, dt)
        if (!u.ward.remaining) u.ward = null
      }
      u.stun = remaining(u.stun, dt)
      u.airborne = remaining(u.airborne, dt)
      u._shieldTime = remaining(u._shieldTime, dt)
      u._slowTime = remaining(u._slowTime, dt)
      if (!u._shieldTime) u.shield = 0
      if (u.tideSlow) u.tideSlow = remaining(u.tideSlow, dt * u._decay)
      u._slow = Math.max(u._slowTime ? u._fixedSlow : 0, u.tideSlow || 0)
    }
    tickKicks(this, dt)
    for (const h of this.heroes) {
      for (let i = 0; i < h.cd.length; i++) h.cd[i] = remaining(h.cd[i], dt)
      if (h.type === 6 && h.hp) tickTide(this, h, dt)
    }
    tickKegs(this)
    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (this.timers[i].time > this.time + 1e-7) continue
      const [task] = this.timers.splice(i, 1)
      task.callback()
    }
    // The release frame belongs to both casts. Consume instant orders while
    // the windup still holds the hero, then free the slot for a buffered cast.
    for (const h of this.heroes) {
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
      if (inFountain(h)) {
        h.hp = Math.min(h.maxHp, h.hp + Math.ceil(h.maxHp * 0.25 * dt))
      } else if (near(h, map.spawns[1 - h.team], 5.5)) {
        this.damage(this.cores[1 - h.team], h, h.maxHp * 0.65 * dt)
      } else if (this.time - h._combat > 5 && this.frame % 5 === 0) {
        h.hp = Math.min(h.maxHp, h.hp + Math.ceil(h.maxHp * 0.0025))
      }
    }
    for (const h of this.heroes) if (h.root) h.root = Math.max(0, round(h._rootUntil - this.time))
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[reverse ? this.units.length - 1 - i : i]
      if (!u.hp || u.airborne) continue
      if (u.kind === 'minion') this.updateMinion(u, dt)
      if (u.kind === 'monster' && !u.stun) this.updateMonster(u, dt)
    }
    this.units = this.units.filter((u) => {
      if (u.hp && !structure(u) && u.kind !== 'keg' && !u.recall && !u.airborne && !u._dash && !u.root) this.separate(u)
      if (u.hp || u.kind === 'hero') return true
      this.byId.delete(u.id)
      return false
    })
  }

  snapshot(team) {
    const units = []
    const wards = []
    for (const u of this.units) {
      if (u.team === team && u.ward) wards.push({ ...u.ward, remaining: round(u.ward.remaining) })
      const hidden = u.team !== team && !this.visible(team, u)
      if (hidden && u.kind !== 'hero') continue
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
      }
      if (u.kind === 'keg') {
        Object.assign(state, { owner: u.owner, born: u.born, decay: u.decay, nextDecay: u.nextDecay, expires: u.expires })
      }
      if (u.kind === 'hero') {
        if (u.type === 6) Object.assign(state, {
          recast: u.recast.map(round), qTarget: hidden ? null : u.qTarget, dashing: !hidden && !!u._dash,
          flurry: u.flurry, flurryTime: round(u.flurryTime),
        })
        if (u.type === 5) Object.assign(state, {
          charges: u.charges, recharge: round(u.recharge), burnCd: round(u.burnCd),
          silver: u.silver, upgrades: u.upgrades.slice(),
        })
        Object.assign(state, {
          hidden,
          name: u.name,
          bot: u.bot,
          auto: u.auto,
          autoLearn: u.autoLearn,
          ranks: u.ranks.slice(),
          spells: u.spells.slice(),
          points: u.points,
          mana: round(u.mana),
          maxMana: u.maxMana,
          manaRegen: round(u.manaRegen),
          level: u.level,
          xp: u.xp,
          nextXp: u.nextXp,
          gold: u.gold,
          cs: u.cs,
          canShop: u.team === team && canShop(u),
          items: u.items.slice(),
          cd: u.cd.map(round),
          wardCd: u.team === team ? round(u.wardCd) : undefined,
          recall: hidden ? 0 : round(u.recall),
          respawn: round(u.respawn),
          k: u.k,
          d: u.d,
          a: u.a,
          shield: u.shield,
          stun: round(u.stun),
          buffs: Object.fromEntries(Object.entries(u.buffs).map(([key, t]) => [key, round(t)])),
          atk: u.atk,
          crit: u.crit,
          ap: u.ap,
          armor: round(u.armor),
          lifesteal: round(u.lifesteal),
          attackCd: round(u.attackCd),
          windup: !hidden && u._swing ? round(u._swing.release - this.time) : undefined,
          windupTotal: !hidden && u._swing ? u._swing.duration : undefined,
          castLock: !hidden && u._castLock ? round(u._castLock) : undefined,
          speed: round(u.speed * (1 - u._slow)),
          interval: round(u.interval),
          cdr: round(u.cdr),
        })
      }
      units.push(state)
    }
    const events = this.events
      .filter((e) => {
        if (e.targetTeam === team) return true
        if (['kill', 'boss', 'tower', 'rain', 'sun'].includes(e.kind)) return true
        if (e.kind === 'cast' && e.type === 5 && e.skill === 2) return true
        // Damage coordinates belong to the victim, even for our own projectiles.
        if (e.kind === 'damage' || e.kind === 'death') return this.inSight(team, e) || this.visible(team, this.byId.get(e.target))
        if (e.team === team) return true
        if (e.kind === 'buy' || e.kind === 'sell') return false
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
