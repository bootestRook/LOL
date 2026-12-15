import { MathUtils, Vector3 } from 'three'
import { makeRig } from './rig.js'
import { poses } from './poses.js'

const { damp, lerp, smoothstep: ease } = MathUtils
const tau = Math.PI * 2
const nock = new Vector3()
const axis = new Vector3()
const pivot = new Vector3()

// Leave room for the striking fist on the ground. For each kick, lift
// the knee before extending the leg, keeping the other foot planted
// through contact except when both legs are airborne.
function strikeStep(side, pitch, strike, t) {
  const { sign, leg } = side
  const { target, pole } = leg
  if (strike === 'slam') {
    const spread = ease(t, .04, .36) * (1 - ease(t, .53, .97))
    target.x += sign * .19 * spread
    target.z += (sign > 0 ? .23 : -.49) * spread
    pole.x += sign * .5 * spread
    return pitch
  }
  const up = ease(t, .05, .26) * (1 - ease(t, .56, .9))
  const out = ease(t, .2, .372) * (1 - ease(t, .46, .718))
  const hip = leg.upper.pivot()
  if (strike === 'flying' && sign === 1) {
    target.x = lerp(target.x, hip.x + .18, up)
    target.y = lerp(target.y, hip.y - .58, up)
    target.z = lerp(target.z, hip.z - .63, up)
    return lerp(pitch, 1.23, up)
  }
  if (sign !== (strike === 'front' ? 1 : -1)) return pitch
  const round = strike === 'round'
  const high = strike === 'flying'
  target.x = lerp(target.x, hip.x + sign * (.23 + (round ? .91 : -.18) * out), up)
  target.y = lerp(target.y, hip.y - .46 + (high || round ? .66 : .34) * out, up)
  target.z = lerp(target.z, hip.z + .19 + (round ? -.11 : .94) * out, up)
  pole.x += sign * .27 * up
  pole.y += up * 1.25
  return lerp(pitch, .29 - (round ? .48 : 1.72) * out, up)
}

// In the planted interval the heel travels backwards at ground speed.
// The return path matches its velocity at both ends before the next stride.
function step(side, phase, stride, flight, hover, type, strike, t) {
  const { sign, leg, toes } = side
  const foot = leg.end.rest
  const swing = Math.max(0, (phase - .3) / .7)
  const arc = Math.sin(Math.PI * swing) * stride
  const travel = phase < .3 ? .15 - phase
    : -.15 + .3 * ease(swing, 0, 1) - .7 * swing * (1 - swing) * (1 - 2 * swing)
  const spacing = type === 3 ? .105 : type === 2 ? -.068 : type === 6 ? .079 : .025
  const stance = (type === 4 ? -.138 : .169) * sign
  const width = lerp(Math.abs(foot.x) + spacing, Math.abs(leg.upper.rest.x) * .88, stride)
  const z = lerp(foot.z + stance, travel * 2.8, stride)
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
  if (strike) pitch = strikeStep(side, pitch, strike, t)
  leg.solve(.012 + stride * .028)
  const hook = strike === 'round' && sign < 0 ? ease(t, .1, .33) * (1 - ease(t, .53, .92)) : 0
  leg.end.absolute(pitch, sign * (.124 - stride * .111) - hook * 1.39, -.34 * hook)
  toes.relative(-arc * Math.max(.28 - swing, 0) * 2)
}

function blendPose(profile, action, frame, progress, skill, run, drive, breath, recall, stun) {
  const charge = ease(progress, 0, .155)
  const strike = ease(progress, .155, .372)
  const follow = ease(progress, .382, .663)
  const weight = charge * (1 - ease(progress, .663, 1))
  for (let i = 0; i < frame.length; i++) {
    let v = lerp(profile.idle[i], profile.run[i], run)
    if (action && weight) {
      const a = lerp(action[0][i], action[1][i], strike)
      v = lerp(v, lerp(a, action[2][i], follow), weight)
    }
    frame[i] = v
  }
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

export function animate(model, relic, type, team) {
  const rig = makeRig(model)
  const { hips, spine, chest, neck, head, sides } = rig
  const profile = poses[type]
  const frame = new Float32Array(profile.idle.length)
  const exit = frame.slice()
  const phase = 1.29 * type + 2.31 * team
  const mage = type === 2
  const fighter = type === 6
  const blade = type === 0 || type === 5
  const holder = blade || type === 4 ? 1 : 0
  let run = 0, cycle = 0, wind = 0, delayed = 0
  let recall = 0, stun = 0
  let progress = 1, lastSkill, blend = 1, previousSpin = 0
  let nextKick = false, frontKick = false
  return (time, dt, state) => {
    const { moving, attack: t, skill, hit, unit } = state
    const clock = time + phase
    const breath = Math.sin(2.74 * clock)
    const sway = Math.sin(1.55 * clock)
    recall = damp(recall, unit?.recall > 0 ? 1 : 0, 10, dt)
    const controlled = unit?.stun > 0 || unit?.airborne > 0
    stun = damp(stun, controlled ? 1 : 0, 19, dt)
    run = damp(run, moving && !controlled && !unit?.recall ? 1 : 0, moving ? 14 : 19, dt)
    cycle = (cycle + dt * (unit?.speed ?? 6) / 2.8 * (.6 + .4 * run)) % 1
    const leap = (type === 1 && skill === 1) || (type === 3 && skill === 2)
    const flight = leap ? Math.sin(Math.PI * ease(t, .121, .702)) : 0
    if (fighter && skill === -1 && t < 1 && (lastSkill !== -1 || t < progress)) {
      frontKick = nextKick
      nextKick = !nextKick
    }
    let strike
    if (fighter && t < 1) {
      if (skill === 2) strike = 'round'
      if (skill === 0 && state.second) strike = 'flying'
      if (skill === 1 && !state.second) strike = 'slam'
      if (skill === -1 && frontKick) strike = 'front'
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
      previousSpin = model.parent.rotation.y % tau
      if (previousSpin > Math.PI) previousSpin -= tau
      blend = 0
    }
    progress = t
    lastSkill = skill
    const action = strike === 'front' ? profile.kick
      : state.second ? profile.recasts[skill] : profile.actions[skill + 1]
    const weight = blendPose(profile, action, frame, t, skill, run, drive, breath, recall, stun)
    if (blend < 1) {
      blend = Math.min(1, blend + dt / .06)
      for (let i = 0; i < frame.length; i++) frame[i] = lerp(exit[i], frame[i], ease(blend, 0, 1))
    }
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
    const hipYaw = turn * .27 - .22 * swing
    hips.translate(transfer, float + rise + .48 * airborne + breath * .009 - drop, .052 * weight)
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
      : strike === 'round' ? ease(t, .146, .84) * tau : 0
    model.parent.rotation.y = lerp(previousSpin, spin, ease(blend, 0, 1))
    if (fighter) {
      // Pivot around the supporting ankle rather than sliding it in a
      // circle. At impact the lateral heel points straight down the lane.
      const anchor = sides[0].leg.end.rest
      pivot.set(anchor.x + .079, 0, anchor.z + .169)
      model.parent.position.copy(pivot).applyQuaternion(model.parent.quaternion).negate().add(pivot)
    }
    wind = damp(wind, weight + Math.abs(pitch), 10, dt)
    delayed = damp(delayed, turn + .78 * swing, 8, dt)
    const cape = type === 3 ? Math.max(0, drop - .095) * 2.27 : 0
    drapery(rig, clock, run, swing, weight, wind, turn, delayed, breath, cape)
    const firing = type === 1 && (skill === -1 || skill === 0 || skill === 2)
    const draw = firing ? ease(t, .017, .211) * (1 - ease(t, .316, .408)) : 0
    if (!fighter) {
      relic.root.rotation.set(frame[10] + .038 * breath, frame[11] + .044 * sway,
        frame[12] + .051 * drive, 'YXZ')
      relic.update(time, dt, { ...state, draw })
    }
    for (let i = 0; i < 2; i++) {
      const side = sides[i]
      const { sign, shoulder, arm } = side
      const bias = i ? 7 : 4
      step(side, (cycle + i * .5) % 1, stride, rise, float, type, strike, t)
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
      if (!mage && !fighter && i === holder) {
        if (blade) axis.set(0, 0, 1)
        else axis.set(0, 1, 0)
        arm.hold(axis.applyQuaternion(relic.root.quaternion), blade ? run * (1 - weight) : 0)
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
    else relic.root.position.copy(sides[holder].arm.grip.position)
    if (mage) {
      relic.root.position.y += .37 + .062 * Math.sin(clock * 4.53)
      relic.root.position.x += .187 + .035 * breath
      relic.root.position.z += .034 + .237 * weight
    }
  }
}
