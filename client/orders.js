import { brushAt, clearLine, pathfind } from '../shared/map.js'
import { attackDistanceSq, canAttack, distSq, inside } from '../shared/aim.js'

const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y)
const attackable = (me, u) => u?.hp > 0 && !u.hidden && !u.locked && canAttack(me, u)

// Move, attack and attack-move persist until arrival, a new order or loss of vision.
// The server resolves all damage, speed, collision and range checks.
export function createOrders(input, getMe, getUnits) {
  let route = [],
    goal,
    lock,
    sweep = false,
    followStrike = false,
    idle = 'auto'
  let previous = { x: 0, y: 0, attack: false, target: null, priority: null }
  let lastProgress,
    best,
    lastGoal,
    lastMe,
    nextTick = 0
  function send(x = 0, y = 0, target = null, priority = null, extra) {
    x = Math.round(x * 1000) / 1000
    y = Math.round(y * 1000) / 1000
    const attack = target != null || !!priority
    if (
      (!extra || extra.moveTo) && !previous.cast &&
      extra?.moveTo?.x === previous.moveTo?.x &&
      extra?.moveTo?.y === previous.moveTo?.y &&
      x === previous.x &&
      y === previous.y &&
      attack === previous.attack &&
      target === previous.target &&
      priority === previous.priority
    )
      return
    previous = { x, y, attack, target, priority, ...extra }
    input(previous)
  }
  function clear() {
    route = []
    goal = lastGoal = lock = null
    sweep = false
    followStrike = false
    idle = 'auto'
  }
  function stop(hold = false, extra) {
    clear()
    if (extra?.cast) idle = 'cast'
    else if (!hold) idle = 'stop'
    else if (extra?.stop) idle = 'guard'
    // The first authoritative recall snapshot takes one network round trip.
    if (extra?.recall) nextTick = performance.now() + 250
    send(0, 0, null, null, extra)
  }
  function routeTo(me, point) {
    // Leave room for 0.01-unit rounding at wall contacts.
    route = pathfind(me, point, 0.59)
    lastGoal = { x: point.x, y: point.y }
    best = Infinity
    lastProgress = performance.now()
  }
  function follow(me, now, target) {
    while (route.length > 1 && clearLine(me, route[1], 0.59)) {
      route.shift()
      best = Infinity
    }
    while (route.length) {
      const wp = route[0],
        d = distance(me, wp)
      const final = route.length === 1 && !target
      if (d < best - 0.06 || me.stun || me.root || me.airborne || me.dashing) {
        best = d
        lastProgress = now
      }
      if (d < (final ? 0.01 : 0.38) || now - lastProgress > 850) {
        route.shift()
        best = Infinity
        if (route.length && now - lastProgress > 850) routeTo(me, route.at(-1))
        continue
      }
      // The host clips the last step at the actual click, even if the next
      // snapshot is late. Keep full speed on short sidesteps.
      send((wp.x - me.x) / d, (wp.y - me.y) / d, target?.id, null, final ? { moveTo: wp } : undefined)
      return
    }
    clear()
    send()
  }
  function nearbyTarget(me, units, newOrder) {
    let best,
      nearest = Infinity
    for (const u of units) {
      // Hitting a lantern changes its detonation timing. Only a direct order may target one.
      if (u.kind === 'keg' || u.kind === 'ward' || !attackable(me, u) || (!sweep && u.team === 2)) continue
      const fromHero = attackDistanceSq(me, u)
      if (fromHero > (me.range + u.r + 1e-7) ** 2) continue
      // A fresh attack-move click can retarget. Between clicks keep the
      // chosen enemy while visible and in range, even as units cross.
      if (u.id === previous.target && (!sweep || !newOrder)) return u
      const d = sweep ? distSq(goal, u) : fromHero
      if (d < nearest) {
        nearest = d
        best = u
      }
    }
    return best
  }
  function attack(id) {
    // Fighting pauses a route, so the stuck timer should restart on the next step.
    best = Infinity
    send(0, 0, id)
  }
  // Q2 can be buffered before there is a marked target. Only a confirmed
  // landing can replace an earlier route. A newer manual order always wins.
  function cast(spell) {
    followStrike = getMe().type === 6 && spell.skill === 0 && !!spell.second
    input({ cast: spell })
  }
  function landStrike(id) {
    if (!followStrike) return
    followStrike = false
    const me = getMe()
    const victim = getUnits().find(u => u.id === id)
    if (!me.hp || victim?.kind !== 'hero' || !attackable(me, victim) || !inside(victim, me, me.range)) return
    clear()
    idle = 'strike'
    attack(id)
  }
  function update(joy, priority, force = false, newOrder = false) {
    const now = performance.now()
    const me = getMe()
    if (!me?.hp) return
    // Re-evaluate range on the first render of a fresh snapshot.
    if (!force && now < nextTick && (me === lastMe || previous.recall)) return
    lastMe = me
    nextTick = now + 25
    // A server-side spell chase owns movement until the next manual order.
    // The next packet must go through even for a click at the hero's feet.
    if (idle === 'cast') return
    // A second finger can tap a lantern while the stick is held. Moving
    // the stick or pressing an attack button again clears that explicit lock.
    if (lock == null && (joy || priority)) {
      followStrike = false
      // Releasing a touch attack must not replace the tap with a mouse guard target.
      idle = 'stop'
      return send(joy?.x, joy?.y, null, priority)
    }
    if (idle === 'stop' || (followStrike && me.dashing && me.qTarget != null)) return send()
    const units = getUnits()
    const target = lock == null ? null : units.find((u) => u.id === lock)
    if (lock != null && !attackable(me, target)) clear()
    if (!goal && lock == null) {
      if (me.recall) return
      // Walking into brush should not reveal us. H explicitly orders guard duty.
      if (idle === 'auto' && brushAt(me.x, me.y) !== -1) return send()
    }
    // Keep the committed swing even if a nearer unit arrives or the victim steps
    // outside range. A new click wins immediately, including before the next snapshot.
    if (
      me.windup > 0 && previous.target != null && me.target === previous.target &&
      (!newOrder || lock === me.target) &&
      units.some((u) => u.id === me.target && attackable(me, u))
    ) return attack(me.target)
    // Stay on the landed champion only while in reach. Do not chase a
    // kicked target or start hitting bystanders when the target is gone.
    if (idle === 'strike') {
      const victim = units.find(u => u.id === previous.target)
      if (attackable(me, victim) && inside(victim, me, me.range)) return
      return stop()
    }
    if (lock != null) {
      if (attackDistanceSq(me, target) <= (me.range + target.r + 1e-7) ** 2) return attack(lock)
      if (!route.length || distance(target, lastGoal) > 0.4) routeTo(me, target)
      return follow(me, now, target)
    }
    if (!goal || sweep) {
      const enemy = nearbyTarget(me, units, newOrder)
      if (enemy) return attack(enemy.id)
    }
    if (!goal) return send()
    if (!route.length) routeTo(me, goal)
    follow(me, now)
  }
  function issue(point, target, attackMove, continuous) {
    if (continuous && goal && sweep === attackMove && distance(goal, point) < 0.05) return
    clear()
    if (target) lock = target.id
    else {
      goal = point
      sweep = attackMove
    }
    update(null, null, true, !continuous)
  }
  return {
    issue, clear, stop, update, cast, landStrike,
    switchActor() {
      clear()
      previous = { x: 0, y: 0, attack: false, target: null, priority: null }
      nextTick = 0
    },
    destination: () => (goal ? route.at(-1) ?? goal : null),
    attackTarget: () => previous.target,
  }
}
