import { Euler, Matrix4, Quaternion, Vector3 } from 'three'

const rotation = new Euler(0, 0, 0, 'YXZ')
const matrix = new Matrix4()
const lateral = new Vector3()
const up = new Vector3()
const front = new Vector3()
const offset = new Vector3()

// A joint's delta is an absolute rotation in the character's model space,
// relative to bind. Blender bone axes and roll differ across the five rigs.
class Joint {
  constructor(node, parent) {
    this.node = node
    this.parent = parent
    this.rest = node.getWorldPosition(new Vector3())
    this.bind = node.getWorldQuaternion(new Quaternion())
    this.position = this.rest.clone()
    this.delta = new Quaternion()
    this.offset = this.rest.clone()
    if (parent) this.offset.sub(parent.rest)
    else this.origin = node.position.clone()
  }

  translate(x, y, z) {
    this.position.copy(this.rest).add(offset.set(x, y, z))
    this.node.position.copy(this.origin).add(offset)
  }

  pivot() {
    const parent = this.parent
    if (parent) this.position.copy(this.offset).applyQuaternion(parent.delta).add(parent.position)
    return this.position
  }

  apply() {
    const q = this.node.quaternion
    if (this.parent) q.copy(this.parent.delta).multiply(this.parent.bind).invert()
    else q.identity()
    q.multiply(this.delta).multiply(this.bind)
  }

  relative(x = 0, y = 0, z = 0) {
    this.pivot()
    this.delta.setFromEuler(rotation.set(x, y, z))
    if (this.parent) this.delta.premultiply(this.parent.delta)
    this.apply()
  }

  absolute(x = 0, y = 0, z = 0) {
    this.pivot()
    this.delta.setFromEuler(rotation.set(x, y, z))
    this.apply()
  }
}

function frame(direction, axis, q) {
  up.copy(direction).negate()
  front.crossVectors(axis, up)
  return q.setFromRotationMatrix(matrix.makeBasis(axis, up, front))
}

const ahead = new Vector3(0, 0, 1)
function bindFrame(vector) {
  const direction = vector.clone().normalize()
  lateral.crossVectors(ahead, direction).normalize()
  return frame(direction, lateral, new Quaternion()).invert()
}
const unit = new Vector3()
const side = new Vector3()
const reach = new Vector3()
const aim = new Vector3()
const correction = new Quaternion()
const roll = new Quaternion()
const reverse = new Quaternion()
const identity = new Quaternion()

class Limb {
  constructor(upper, lower, end, grip) {
    this.upper = upper
    this.lower = lower
    this.end = end
    this.grip = grip
    this.a = lower.offset.length()
    const low = (grip ?? end).rest.clone().sub(lower.rest)
    this.b = low.length()
    this.length = this.a + this.b
    this.hiFrame = bindFrame(lower.offset)
    this.loFrame = bindFrame(low)
    this.target = new Vector3()
    this.pole = new Vector3()
  }

  // Exact two-link solve. The elbow or knee follows an authored bend plane,
  // avoiding twist when a raised arm crosses the vertical.
  solve(easing = .04) {
    const { upper, lower, a, b, target, pole } = this
    unit.subVectors(target, upper.pivot())
    // Ease through the last few centimetres instead of locking the knee
    // or elbow abruptly when a requested target passes full extension.
    const raw = Math.max(Math.abs(a - b) + .001, unit.length())
    const soft = this.length * easing
    const distance = raw < this.length - soft ? raw
      : this.length - soft * Math.exp((this.length - soft - raw) / soft)
    unit.normalize()
    side.copy(pole).addScaledVector(unit, -unit.dot(pole)).normalize()
    const along = (a * a - b * b + distance * distance) / (2 * distance)
    const height = Math.sqrt(Math.max(0, a * a - along * along))
    reach.copy(unit).multiplyScalar(along).addScaledVector(side, height)
    aim.copy(reach).normalize()
    // Both links rotate around one hinge. Deriving the second axis from
    // the upper arm alone would flip it as the forearm folds past 90°.
    lateral.crossVectors(side, unit)
    if (this.grip) lateral.negate()
    frame(aim, lateral, upper.delta).multiply(this.hiFrame)
    upper.apply()
    lower.pivot()
    aim.copy(unit).multiplyScalar(distance).sub(reach).normalize()
    frame(aim, lateral, lower.delta).multiply(this.loFrame)
    lower.apply()
    this.end.relative()
    if (this.grip) this.grip.pivot()
  }

  // In the bind pose the curled fingers surround the +Z axis. Share axial
  // rotation with the forearm, then seat the item between thumb and fingers.
  hold(axis, backhand) {
    const { lower, end, grip } = this
    front.copy(ahead).applyQuaternion(end.delta)
    correction.setFromUnitVectors(front, axis)
    correction.rotateTowards(identity, Math.max(0, correction.angleTo(identity) - 1.37))
    if (backhand > 0) {
      reverse.setFromUnitVectors(front, axis.negate())
      reverse.rotateTowards(identity, Math.max(0, reverse.angleTo(identity) - 1.37))
      correction.slerp(reverse, backhand)
    }
    unit.subVectors(grip.position, lower.position).normalize()
    const twist = correction.x * unit.x + correction.y * unit.y + correction.z * unit.z
    roll.setFromAxisAngle(unit, Math.atan2(twist, correction.w) * 1.4)
    lower.delta.premultiply(roll)
    lower.apply()
    end.pivot()
    end.delta.premultiply(correction)
    end.apply()
    grip.pivot()
  }
}

export function makeRig(model) {
  model.updateMatrixWorld(true)
  const joint = (name, parent) => new Joint(model.getObjectByName(name), parent)
  const hips = joint('Hips')
  const spine = joint('Spine', hips)
  const chest = joint('Chest', spine)
  const neck = joint('Neck', chest)
  const head = joint('Head', neck)
  const hair = joint('Hair', head)
  const hairEnd = joint('HairEnd', hair)
  const cloth = joint('ClothBack', hips)
  const clothEnd = joint('ClothBackEnd', cloth)
  const sides = ['Left', 'Right'].map((name, i) => {
    const shoulder = joint(name + 'Shoulder', chest)
    const arm = joint(name + 'UpperArm', shoulder)
    const forearm = joint(name + 'LowerArm', arm)
    const hand = joint(name + 'Hand', forearm)
    const grip = joint(name + 'Grip', hand)
    const cuff = model.getObjectByName(name + 'Sleeve')
    const sleeve = cuff && new Joint(cuff, forearm)
    const tip = sleeve && joint(name + 'SleeveEnd', sleeve)
    const thigh = joint(name + 'UpperLeg', hips)
    const shin = joint(name + 'LowerLeg', thigh)
    const foot = joint(name + 'Foot', shin)
    const toes = joint(name + 'Toes', foot)
    const skirt = joint('Cloth' + name, hips)
    const hem = joint('Cloth' + name + 'End', skirt)
    return {
      sign: i ? -1 : 1, shoulder, sleeve, tip, arm: new Limb(arm, forearm, hand, grip),
      leg: new Limb(thigh, shin, foot), toes, skirt, hem,
    }
  })
  return { hips, spine, chest, neck, head, hair, hairEnd, cloth, clothEnd, sides }
}
