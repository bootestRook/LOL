import { MathUtils, Vector3 } from 'three'
import { makeRig } from './rig.js'
import { marionette, poses } from './poses.js'

const { clamp, damp, lerp, smoothstep: ease } = MathUtils
const tau = Math.PI * 2
const nock = new Vector3()
const axis = new Vector3()
const pivot = new Vector3()
export const contact = .372
const strideLength = 2.8
const runRate = 14

// The server owns the impact frame. A moving target can extend the flight
// beyond the original estimate, so hold the heel out until the hit arrives.
export function actionProgress(motion, time, unit, running) {
  const p = clamp((time - motion.start) / motion.duration, 0, 1)
  if (motion.released) {
    if (running && motion.duration > .14 && p < 1) {
      // Shorten only the remaining recovery without skipping poses mid-step.
      motion.duration = .14
      motion.start = time - p * motion.duration
    }
    return lerp(contact, 1, p)
  }
  if (unit.type === 6 && motion.skill === 0 && motion.second)
    return unit.dashing ? contact * p * (2 - p) : 1
  return p
}

// E is already on the ground when its recovery starts. Q holds the palm
// steady through release, then snaps back. W opens out from the heal frame.
function lanternPhase(skill, t) {
  if (skill === 1) return Math.min(1, t / contact)
  if (skill === 0) {
    if (t < contact) return Math.min(contact, t * 1.6)
    return Math.min(1, contact + (t - contact) * 2)
  }
  if (skill === 3 && t > contact) return Math.min(1, contact + (t - contact) * 1.5)
  return t
}

// A lunge rolls onto the rear toe. Kicks first lift the knee, then extend.
function strikeStep(side, pitch, strike, t, reach) {
  const { sign, leg } = side
  const { target, pole } = leg
  if (strike === 'cross' || strike === 'front') {
    if (sign < 0) {
      // Roll the back heel around a fixed toe as the hip drives forward.
      const roll = (strike === 'cross' ? .71 : .42) * (.3 + .7 * reach)
        * ease(t, .15, .36) * (1 - ease(t, .51, .83))
      target.y += .239 * Math.sin(roll) - .14 * (1 - Math.cos(roll))
      target.z += .23 * (1 - Math.cos(roll)) + .14 * Math.sin(roll)
      return pitch + roll
    }
    if (strike === 'cross') {
      const step = ease(t, .035, .28) * (1 - ease(t, .63, .98))
      target.z += (.1 + .45 * reach) * step
      target.y += .31 * step * (1 - step)
      return pitch
    }
    // At point-blank range the bent knee leads instead of kicking past the target.
    const up = ease(t, .015, .205) * (1 - ease(t, .665, .977))
    const snap = ease(t, .21, contact) * (1 - ease(t, .46, .68))
    const hip = leg.upper.pivot()
    target.x = lerp(target.x, hip.x + .16 - .1 * snap, up)
    target.y = lerp(target.y, hip.y - .45 + .59 * snap, up)
    target.z = lerp(target.z, hip.z + .29 + (.45 + .43 * reach) * snap, up)
    pole.y += up * 1.55
    return lerp(pitch, .36 - 1.71 * snap, up)
  }
  if (strike === 'lunge') {
    const lead = ease(t, .02, .29) * (1 - ease(t, .69, .99))
    if (sign > 0) {
      target.z += .42 * lead
      target.y += .38 * lead * (1 - lead)
      return pitch
    }
    target.y += .056 * lead
    target.z += .055 * lead
    return pitch + .31 * lead
  }
  if (strike === 'orbit') {
    if (sign > 0) return pitch
    const lift = Math.sin(Math.PI * ease(t, .03, .92))
    target.y += .24 * lift
    target.z -= .15 * lift
    return pitch + .62 * lift
  }
  if (strike === 'slam') {
    const spread = ease(t, .04, .36) * (1 - ease(t, .53, .97))
    target.x += sign * .19 * spread
    target.z += (sign > 0 ? .23 : -.49) * spread
    pole.x += sign * .5 * spread
    return pitch
  }
  const up = ease(t, .05, .26) * (1 - ease(t, .56, .9))
  const out = ease(t, .2, contact) * (1 - ease(t, .46, .718))
  const hip = leg.upper.pivot()
  if (strike === 'flying' && sign === 1) {
    target.x = lerp(target.x, hip.x + .18, up)
    target.y = lerp(target.y, hip.y - .58, up)
    target.z = lerp(target.z, hip.z - .63, up)
    return lerp(pitch, 1.23, up)
  }
  if (sign > 0) return pitch
  const round = strike === 'round'
  target.x = lerp(target.x, hip.x + sign * (.23 + (round ? .91 : -.18) * out), up)
  target.y = lerp(target.y, hip.y - .46 + .66 * out, up)
  target.z = lerp(target.z, hip.z + .19 + (round ? -.11 : .94) * out, up)
  pole.x += sign * .27 * up
  pole.y += up * 1.25
  return lerp(pitch, .29 - (round ? .48 : 1.72) * out, up)
}

// In the planted interval the heel travels backwards at ground speed.
// The return path matches its velocity at both ends before the next stride.
function step(side, phase, stride, flight, hover, type, strike, t, reach, blend) {
  const { sign, leg, toes, stance } = side
  const foot = leg.end.rest
  const swing = Math.max(0, (phase - .3) / .7)
  const arc = Math.sin(Math.PI * swing) * stride
  const travel = phase < .3 ? .15 - phase
    : -.15 + .3 * ease(swing, 0, 1) - .7 * swing * (1 - swing) * (1 - 2 * swing)
  const spacing = type === 3 ? .105 : type === 2 ? -.068 : type === 6 ? .079 : .025
  const width = lerp(Math.abs(foot.x) + spacing, Math.abs(leg.upper.rest.x) * .88, stride)
  const z = lerp(foot.z + stance, travel * strideLength, stride)
  let pitch = arc * (1.37 - 1.66 * swing) + flight * .43 + (hover ? .71 : 0)
  const raise = arc * (.56 - .378 * swing) + flight * (1.29 + sign * .103)
  leg.target.set(width * sign, foot.y + raise + hover, z + flight * sign * .24)
  leg.pole.set(sign * (.34 - stride * .256), 0, 1)
  if (hover) {
    leg.target.x = sign * .068
    leg.target.z = sign < 0 ? .056 : -.29
    leg.target.y += sign < 0 ? .268 : .014
    leg.pole.x = -.25
  }
  if (strike) pitch = strikeStep(side, pitch, strike, t, reach)
  let hook = strike === 'round' && sign < 0 ? ease(t, .1, .33) * (1 - ease(t, .53, .92)) : 0
  if (side.exitFoot) {
    // When a move order cuts a swing short, bring the foot down with
    // the torso instead of snapping from a raised knee to a running step.
    if (blend < 1) {
      leg.target.lerp(side.exitFoot, 1 - blend)
      leg.pole.lerp(side.exitPole, 1 - blend)
      pitch = lerp(side.exitPitch, pitch, blend)
      hook = lerp(side.exitHook, hook, blend)
    }
    side.pitch = pitch
    side.hook = hook
  }
  leg.solve(.012 + stride * .028)
  leg.end.absolute(pitch, sign * (.124 - stride * .111) - hook * 1.39, -.34 * hook)
  toes.relative(-arc * Math.max(.28 - swing, 0) * 2)
}

function blendPose(profile, action, frame, progress, skill, run, drive, breath, recall, stun, basic, offhand) {
  // A chained cut starts at the previous cut's follow-through. Extend
  // the grip through each contact, then draw it back for the next one.
  const chain = action?.length > 3
  const beat = chain ? progress * (action.length - 1) : 0
  const from = Math.floor(beat)
  // Let the hips lead the fist, then hold contact for the first ~30 ms
  // of recovery. The server's windup still owns the exact impact frame.
  const load = basic ? .203 : .155
  const strike = chain ? ease(beat - from, 0, 1) : ease(progress, load, contact)
  const follow = chain ? 0 : ease(progress, basic ? .46 : .382, .663)
  const weight = chain ? ease(progress, 0, .065) * (1 - ease(progress, .935, 1))
    : ease(progress, 0, load) * (1 - ease(progress, .663, 1))
  for (let i = 0; i < frame.length; i++) {
    let v = lerp(profile.idle[i], profile.run[i], run)
    if (action && weight) {
      const a = lerp(action[from][i], action[from + 1][i], strike)
      // Leave the blade trailing in a sprint during a left-hand cast.
      const pose = lerp(a, action[2][i], follow)
      v = lerp(v, offhand && i >= 7 ? lerp(pose, profile.run[i], run) : pose, weight)
    }
    frame[i] = v
  }
  if (chain) frame[9] += 1.6 * strike * (1 - strike) * weight
  frame[0] += .018 * breath + .22 * stun - .09 * recall
  frame[1] += drive * .161 + .026 * breath
  frame[2] += .033 * drive
  frame[3] += .119 * stun + .028 * recall
  if (!action && weight) {
    const blink = skill === 4
    frame[0] += (blink ? .398 : -.148) * weight
    frame[3] += (blink ? .18 : .074) * weight
    for (let i = 4; i <= 7; i += 3) {
      frame[i] = lerp(frame[i], blink ? .58 : .71, weight)
      frame[i + 1] = lerp(frame[i + 1], blink ? -.44 : .4, weight)
      frame[i + 2] = lerp(frame[i + 2], blink ? -.41 : .29, weight)
    }
  }
  return weight
}

function drapery(rig, t, run, swing, force, wind, turn, delayed, breath, cape) {
  rig.hair.relative(.26 * run + .09 * wind + .049 * breath, -.108 * delayed, .033 * Math.sin(t * 3.2))
  rig.hairEnd.relative(.31 * run + .12 * wind + .072 * Math.sin(t * 4.1 - .61), -.212 * delayed, -.109 * swing)
  rig.cloth.relative(.426 * run + .251 * wind + .04 * breath + cape, -.26 * turn, .06 * swing)
  rig.clothEnd.relative(.24 * run + .098 * Math.sin(t * 4.15), -.17 * delayed, .09 * swing)
  for (const side of rig.sides) {
    const { sign, skirt, hem } = side
    const s = swing * sign
    skirt.relative(.16 * run + .23 * s + .036 * breath + cape, -.13 * turn,
      sign * (.021 + .105 * run + .143 * force))
    hem.relative(.19 * run + .165 * wind - .073 * s, -.14 * delayed,
      sign * (.032 + .069 * Math.sin(t * 3.9 + sign)))
  }
}

export function animate(model, relic, type, team, puppet = false) {
  const rig = makeRig(model)
  const { hips, spine, chest, neck, head, sides } = rig
  const profile = puppet ? marionette : poses[type]
  const frame = new Float32Array(profile.idle.length)
  const exit = frame.slice()
  const phase = 1.29 * type + 2.31 * team
  const mage = type === 2
  const fighter = type === 6
  const lead = sides[type === 4 ? 1 : 0]
  for (const side of sides) side.stance = (type === 4 ? -.138 : .169) * side.sign
  const planted = lead.leg.end.rest.z + lead.stance
  const exitHip = (fighter || type === 5) && new Vector3()
  if (exitHip) for (const side of sides) {
    side.exitFoot = new Vector3()
    side.exitPole = new Vector3()
  }
  const blade = type === 0 || type === 5 || type === 7
  const holder = blade || type === 4 || type === 8 || type === 9 ? 1 : 0
  let run = 0, cycle = 0, wind = 0, delayed = 0
  let recall = 0, stun = 0
  let progress = 1, lastSkill, blend = 1, previousSpin = 0
  let nextKick = false, frontKick = false, reach = 1, pushOff = 0, lastTarget
  let heatedCut = false
  return (time, dt, state) => {
    const { moving, skill, hit, unit } = state
    let t = type === 5 ? lanternPhase(skill, state.attack) : state.attack
    const clock = time + phase
    const breath = Math.sin(2.74 * clock)
    const sway = Math.sin(1.55 * clock)
    recall = damp(recall, unit?.recall > 0 ? 1 : 0, 10, dt)
    const controlled = unit?.stun > 0 || unit?.airborne > 0
    stun = damp(stun, controlled ? 1 : 0, 19, dt)
    const speed = unit?.speed ?? 6
    // Leave a standstill on the planted foot. Match its initial backward
    // velocity to the hero's speed as the running pose gains weight.
    if (moving && run < .02)
      cycle = (type === 4 ? .65 : .15) + (speed / runRate - planted) / strideLength
    run = damp(run, moving && !controlled && !unit?.recall ? 1 : 0, moving ? runRate : 19, dt)
    cycle = (cycle + dt * speed / strideLength * (.4 + .6 * run)) % 1
    const leap = (type === 1 && skill === 1) || (type === 3 && skill === 2)
    const flight = leap ? Math.sin(Math.PI * ease(t, .121, .702)) : 0
    const basic = fighter && skill === -1 && t < 1
    if (basic) {
      // Elapsed time can move backwards between repeated network samples.
      // A new target can restart the windup in the same network sample.
      const retarget = unit?.windup && lastTarget !== unit.target
      if (lastSkill !== -1 || progress === 1 || retarget || (t < contact && progress >= contact)) {
        frontKick = nextKick
        reach = 1
        pushOff = 0
      } else t = Math.max(t, progress)
      // Keep the last visible windup distance through impact. Cancelling
      // before release doesn't consume the next move in the combination.
      if (state.attackDistance != null) {
        reach = ease(state.attackDistance, .91, 2.32)
        pushOff = .16 * ease(state.attackDistance, 2.16, 2.62)
      }
      if (unit?.windup) lastTarget = unit.target
      else if (t >= contact) nextKick = !frontKick
    }
    let strike
    if (type === 5 && skill === -1 && t < 1) {
      // The hit spends the burn. Finish the step selected during windup
      // even though the cooldown has started by the next snapshot.
      if (t < contact || progress === 1 || lastSkill !== -1) heatedCut = !unit?.burnCd
      if (heatedCut) strike = 'lunge'
    }
    if ((type === 7 || type === 8) && skill === 3 && t < 1) strike = 'orbit'
    if (type === 7 && !state.second && (skill === 0 || skill === 2) && t < 1) strike = 'lunge'
    if (type === 8 && (skill === 0 || skill === 1 || (skill === 2 && state.second)) && t < 1) strike = 'lunge'
    if (puppet && t < 1) {
      if (skill === -1 || skill === 2) strike = 'lunge'
      if (skill === 1) strike = state.second ? 'slam' : 'orbit'
    }
    if (fighter && t < 1) {
      if (skill === 2) strike = 'round'
      if (skill === 0 && state.second) strike = 'flying'
      if (skill === 1 && !state.second) strike = 'slam'
      if (basic) strike = frontKick ? 'front' : 'cross'
    }
    const airborne = strike === 'flying' ? Math.sin(Math.PI * ease(t, .105, .85)) : 0
    const plant = strike ? ease(t, 0, .16) * (1 - ease(t, .72, 1)) : 0
    const stride = mage ? 0 : run * (1 - flight) * (1 - plant)
    const swing = Math.cos(cycle * tau + .48) * stride
    const drive = swing * (1 - ease(t, 0, .135) * (1 - ease(t, .67, 1)))
    if (progress < .96 && (t < progress || skill !== lastSkill || (t === 1 && progress < .65))) {
      // Crossfade from the actual pose on a combo or a cancelled swing,
      // including a direct transition back to running.
      exit.set(frame)
      if (exitHip) {
        // Always interpolate from the interrupted pose. Reusing the previous
        // render here collapses the transition at high refresh rates.
        exitHip.subVectors(hips.position, hips.rest)
        for (const side of sides) {
          side.exitFoot.copy(side.leg.end.position)
          side.exitPole.copy(side.leg.pole)
          side.exitPitch = side.pitch
          side.exitHook = side.hook
        }
      }
      previousSpin = model.parent.rotation.y % tau
      if (previousSpin > Math.PI) previousSpin -= tau
      blend = 0
    }
    progress = t
    lastSkill = skill
    const action = strike === 'front' ? profile.kick
      : state.second ? profile.recasts[skill] : profile.actions[skill + 1]
    const offhand = type === 5 && (skill === 0 || skill === 1)
    const weight = blendPose(profile, action, frame, t, skill, run, drive, breath, recall, stun, basic, offhand)
    const thrust = basic ? ease(t, .145, .37) * (1 - ease(t, .46, .795)) : 0
    if (strike === 'cross') frame[9] -= .28 * (1 - reach) * thrust
    blend = Math.min(1, blend + dt / (fighter ? .08 : .06))
    // A point-blank dash can land in one tick, before the usual crossfade ends.
    if (strike === 'flying') blend = Math.max(blend, Math.min(1, t / contact))
    const fade = ease(blend, 0, 1)
    if (fade < 1) for (let i = 0; i < frame.length; i++) frame[i] = lerp(exit[i], frame[i], fade)
    const pitch = frame[0] - hit * .119
    const turn = frame[1] + .035 * sway
    const lean = frame[2] + hit * .064
    const stepPhase = cycle % .5
    const dip = stepPhase < .3 ? .112 + .039 * Math.sin(Math.PI * stepPhase / .3)
      : .112 - .105 * Math.sin(Math.PI * (stepPhase - .3) / .2)
    const drop = lerp(frame[3] - (.041 * (1 - weight)), dip + weight * frame[3] * .43, stride)
    const float = mage ? .229 + .068 * Math.sin(clock * 2.67) + .17 * weight : 0
    const rise = flight * (type === 1 ? .54 : .71)
    const transfer = .042 * stride * Math.sin(tau * cycle + .56) + .012 * sway
      + (strike === 'front' ? -.174 : strike === 'round' ? .192 : 0) * plant
      + (strike === 'cross' ? .19 * thrust - .079 * weight : 0)
    const hipYaw = turn * (basic ? .47 : .27) - .22 * swing
    const advance = basic ? (.096 + reach * (frontKick ? .34 : .48) + pushOff) * thrust - .078 * weight
      : strike === 'lunge' ? .19 * plant : .052 * weight
    const height = float + rise + .48 * airborne + breath * .009 - drop
    if (exitHip && fade < 1) {
      hips.translate(lerp(exitHip.x, transfer, fade), lerp(exitHip.y, height, fade), lerp(exitHip.z, advance, fade))
    } else hips.translate(transfer, height, advance)
    hips.absolute(.16 * pitch, hipYaw, -.043 * swing)
    spine.relative(.43 * pitch, (turn - hipYaw) * .419, .52 * lean)
    chest.relative(.41 * pitch, (turn - hipYaw) * .581, .48 * lean)
    const spot = strike === 'round' ? ease(t, .11, .345) * (1 - ease(t, .46, .74)) : 0
    neck.relative(-.338 * pitch, -.367 * turn - .47 * spot, -.318 * lean)
    const aimHigh = (type === 1 || type === 5) && skill === 2
    head.absolute(-.052 - .05 * run + .014 * breath - .201 * recall + .33 * stun
      - (aimHigh ? .544 : .042) * weight, .153 * turn + .051 * sway - 1.03 * spot,
      -.05 * lean + .021 * breath + .148 * stun * Math.sin(time * 16))
    const spin = type === 0 && skill === 1 ? ease(t, .129, .858) * tau
      : strike === 'orbit' ? ease(t, .055, .933) * tau
      : strike === 'round' ? ease(t, .146, .84) * tau : 0
    model.parent.rotation.y = lerp(previousSpin, spin, fade)
    if (fighter || type === 7 || type === 8 || puppet) {
      // Pivot around the supporting ankle through the kick or circular cut.
      const anchor = sides[0].leg.end.rest
      pivot.set(anchor.x + (fighter ? .079 : .025), 0, anchor.z + .169)
      model.parent.position.copy(pivot).applyQuaternion(model.parent.quaternion).negate().add(pivot)
    }
    wind = damp(wind, weight + Math.abs(pitch), 10, dt)
    delayed = damp(delayed, turn + .78 * swing, 8, dt)
    const cape = type === 3 ? Math.max(0, drop - .095) * 2.27 : 0
    drapery(rig, clock, run, swing, weight, wind, turn, delayed, breath, cape)
    const firing = type === 1 && (skill === -1 || skill === 0 || skill === 2)
    const draw = firing ? ease(t, .017, .211) * (1 - ease(t, .316, .408)) : 0
    if (!fighter && !puppet) {
      relic.root.rotation.set(frame[10] + .038 * breath, frame[11] + .044 * sway,
        frame[12] + .051 * drive, 'YXZ')
      relic.update(time, dt, { ...state, draw })
    }
    for (let i = 0; i < 2; i++) {
      const side = sides[i]
      const { sign, shoulder, arm } = side
      const bias = i ? 7 : 4
      step(side, (cycle + i * .5) % 1, stride, rise, float, type, strike, t, reach, fade)
      const counterswing = fighter || (i !== holder && !mage)
      const pump = sign * drive * (counterswing ? .47 : .126)
      const lift = frame[bias + 1] + .025 * breath - .151 * pump + .52 * recall
      shoulder.relative(.017 * breath, -sign * .095 * frame[bias + 2], sign * (.141 * Math.max(0, lift) + .047 * hit))
      const goal = arm.target.set(frame[bias] * sign, lift, frame[bias + 2] - pump)
      if (type === 0 && i && (skill === 2 || skill === 3)) {
        // Sweep the blade clear of the shoulder on the way up from a sprint.
        const arc = Math.sin(Math.PI * ease(t, 0, .155)) * run
        goal.x -= .293 * arc
        goal.z += .455 * arc
      }
      goal.multiplyScalar(arm.length).add(arm.upper.pivot())
      if (i && draw) {
        // During the draw the right grip follows the nock exactly.
        nock.copy(relic.nock).applyQuaternion(relic.root.quaternion)
        nock.add(sides[0].arm.grip.position)
        goal.lerp(nock, draw)
      }
      arm.pole.set(sign * (.527 + .245 * weight), -.44 + .63 * draw * i, -1)
      if (i && firing) {
        arm.pole.x -= .82 * weight
        arm.pole.z += .71 * weight
      }
      arm.solve()
      if (fighter) {
        const guard = (1 - weight) * (1 - stride)
        arm.end.relative((i ? 0 : -.49) * guard, (i ? -.55 : 1.15) * guard, .32 * sign * guard)
        arm.grip.pivot()
      }
      if (mage) {
        arm.end.relative(i ? .33 : -.61, i ? -.41 : 1.04, i ? -.15 : .21)
        arm.grip.pivot()
      }
      if (type === 9) {
        // Curl the wrist so the strings descend from the fingertips.
        arm.end.relative(puppet ? .55 : i ? .66 : .09, i ? -.33 : .62, sign * .19)
        arm.grip.pivot()
      } else if (!mage && !fighter && i === holder) {
        if (blade) axis.set(0, 0, 1)
        else axis.set(0, 1, 0)
        arm.hold(axis.applyQuaternion(relic.root.quaternion), offhand ? run : blade ? run * (1 - weight) : 0)
      }
      if (side.sleeve) {
        // The cuff moves with the wrist. Let the silk below it hang free
        // and trail the forearm when lifting the hand or starting a run.
        const dx = (arm.end.position.x - arm.lower.position.x) / arm.b
        const dz = (arm.end.position.z - arm.lower.position.z) / arm.b
        side.sleeve.absolute(.64 * run + .29 * wind - .33 * dz, -.42 * delayed, .41 * dx)
        side.tip.absolute(.83 * run + .39 * wind + .109 * breath, -.68 * delayed, .17 * dx + .085 * sway)
      }
    }
    if (fighter) relic.update(time, dt, state, sides)
    else if (!puppet) relic.root.position.copy(sides[holder].arm.grip.position)
    if (mage) {
      relic.root.position.y += .37 + .062 * Math.sin(clock * 4.53)
      relic.root.position.x += .187 + .035 * breath
      relic.root.position.z += .034 + .237 * weight
    }
  }
}
