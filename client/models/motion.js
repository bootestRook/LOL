import { MathUtils, Vector3 } from 'three'
import { makeRig } from './rig.js'
import { poses } from './poses.js'

const { damp, lerp, smoothstep: ease } = MathUtils
const tau = Math.PI * 2
const nock = new Vector3()
const axis = new Vector3()

// In the planted interval the heel travels backwards at ground speed.
// The return path matches its velocity at both ends before the next stride.
function step(side, phase, stride, flight, hover, type) {
  const { sign, leg, toes } = side
  const foot = leg.end.rest
  const swing = Math.max(0, (phase - .3) / .7)
  const arc = Math.sin(Math.PI * swing) * stride
  const travel = phase < .3 ? .15 - phase
    : -.15 + .3 * ease(swing, 0, 1) - .7 * swing * (1 - swing) * (1 - 2 * swing)
  const spacing = type === 3 ? .105 : type === 2 ? -.068 : .025
  const stance = (type === 4 ? -.138 : .169) * sign
  const width = lerp(Math.abs(foot.x) + spacing, Math.abs(leg.upper.rest.x) * .88, stride)
  const z = lerp(foot.z + stance, travel * 2.8, stride)
  const pitch = arc * (1.37 - 1.66 * swing) + flight * .43 + (hover ? .71 : 0)
  const raise = arc * (.56 - .378 * swing) + flight * (1.29 + sign * .103)
  leg.target.set(width * sign, foot.y + raise + hover, z + flight * sign * .24)
  leg.pole.set(sign * (.34 - stride * .256), 0, 1)
  if (hover) {
    leg.target.x = sign * .068
    leg.target.z = sign < 0 ? .056 : -.29
    leg.target.y += sign < 0 ? .268 : .014
    leg.pole.x = -.25
  }
  leg.solve(.012 + stride * .028)
  leg.end.absolute(pitch, sign * (.124 - stride * .111), 0)
  toes.relative(-arc * Math.max(.28 - swing, 0) * 2)
}

function blendPose(profile, frame, progress, skill, run, drive, breath, recall, stun) {
  const action = profile.actions[skill + 1]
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
  const blade = type === 0 || type === 5
  const holder = blade || type === 4 ? 1 : 0
  let run = 0, cycle = 0, wind = 0, delayed = 0
  let recall = 0, stun = 0
  let progress = 1, lastSkill, blend = 1, previousSpin = 0
  return (time, dt, state) => {
    const { moving, attack: t, skill, hit, unit } = state
    const clock = time + phase
    const breath = Math.sin(2.74 * clock)
    const sway = Math.sin(1.55 * clock)
    recall = damp(recall, unit?.recall > 0 ? 1 : 0, 10, dt)
    stun = damp(stun, unit?.stun > 0 ? 1 : 0, 19, dt)
    run = damp(run, moving && !unit?.stun && !unit?.recall ? 1 : 0, moving ? 14 : 19, dt)
    cycle = (cycle + dt * (unit?.speed ?? 6) / 2.8 * (.6 + .4 * run)) % 1
    const leap = (type === 1 && skill === 1) || (type === 3 && skill === 2)
    const flight = leap ? Math.sin(Math.PI * ease(t, .121, .702)) : 0
    const stride = mage ? 0 : run * (1 - flight)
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
    const weight = blendPose(profile, frame, t, skill, run, drive, breath, recall, stun)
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
    const hipYaw = turn * .27 - .22 * swing
    hips.translate(transfer, float + rise + breath * .009 - drop, .052 * weight)
    hips.absolute(.16 * pitch, hipYaw, -.043 * swing)
    spine.relative(.43 * pitch, (turn - hipYaw) * .419, .52 * lean)
    chest.relative(.41 * pitch, (turn - hipYaw) * .581, .48 * lean)
    neck.relative(-.338 * pitch, -.367 * turn, -.318 * lean)
    const aimHigh = (type === 1 || type === 5) && skill === 2
    head.absolute(-.052 - .05 * run + .014 * breath - .201 * recall + .33 * stun
      - (aimHigh ? .544 : .042) * weight, .153 * turn + .051 * sway,
      -.05 * lean + .021 * breath + .148 * stun * Math.sin(time * 16))
    const spin = type === 0 && skill === 1 ? ease(t, .129, .858) * tau : 0
    model.parent.rotation.y = lerp(previousSpin, spin, ease(blend, 0, 1))
    wind = damp(wind, weight + Math.abs(pitch), 10, dt)
    delayed = damp(delayed, turn + .78 * swing, 8, dt)
    const cape = type === 3 ? Math.max(0, drop - .095) * 2.27 : 0
    drapery(rig, clock, run, swing, weight, wind, turn, delayed, breath, cape)
    const firing = type === 1 && (skill === -1 || skill === 0 || skill === 2)
    const draw = firing ? ease(t, .017, .211) * (1 - ease(t, .316, .408)) : 0
    relic.root.rotation.set(frame[10] + .038 * breath, frame[11] + .044 * sway,
      frame[12] + .051 * drive, 'YXZ')
    relic.update(time, dt, { ...state, draw })
    for (let i = 0; i < 2; i++) {
      const side = sides[i]
      const { sign, shoulder, arm } = side
      const bias = i ? 7 : 4
      step(side, (cycle + i * .5) % 1, stride, rise, float, type)
      const counterswing = i !== holder && !mage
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
      if (mage) {
        arm.end.relative(i ? .33 : -.61, i ? -.41 : 1.04, i ? -.15 : .21)
        arm.grip.pivot()
      }
      if (!mage && i === holder) {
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
    relic.root.position.copy(sides[holder].arm.grip.position)
    if (mage) {
      relic.root.position.y += .37 + .062 * Math.sin(clock * 4.53)
      relic.root.position.x += .187 + .035 * breath
      relic.root.position.z += .034 + .237 * weight
    }
  }
}
