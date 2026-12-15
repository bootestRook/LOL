import { brass, gleam, gold, ink, light, rig, teams } from './mesh.js'
import { kegFuse } from '../../shared/data.js'

const ember = light(0xff5a18, 1.65)
const paper = light(0xffb439, 1.55)

function lantern(s, p) {
  // The broad enamel shoulder carries the team colour in the overhead view.
  s.profile([
    [.11,.077,p.cloth],[.24,.043,p.roof],[.27,.059,gleam],[.3,.054,gold],
    [.32,.21,p.roof],[.38,.354,p.cloth],[.39,.41,brass],[.44,.424,gleam],
    [.46,.4,ink],[.49,.405,0xd83413],[.59,.45,ember],[.74,.465,paper],
    [.86,.45,ember],[.95,.404,0xbc2914],[.97,.4,ink],[1,.45,gold],
    [1.03,.45,gleam],[1.045,.437,p.roof],[1.11,.29,p.shine],[1.12,.21,p.cloth],
    [1.14,.195,gold],[1.15,.15,gleam],[1.13,.119,ink],
  ])
  s.around(6, () => {
    s.loft([
      [0,.44,.39,.03,brass],[0,.59,.45,.025,ink],[0,.74,.466,.025,ink],
      [0,.86,.45,.025,ink],[0,.99,.399,.032,brass],
    ],4)
    s.profile([[.94,0,brass],[1.038,.072,gold],[1.115,0,gleam]],4,0,.427)
  })
}

function flame(s) {
  s.loft([
    [0,0,0,.074,ember],[0,.12,0,.151,paper],
    [.04,.21,0,.11,gleam],[-.022,.33,0,.061,paper],[-.049,.46,.047,0,ember],
  ],7)
  s.around(3, () => {
    s.loft([
      [0,.02,.04,0,ember],[0,.125,.115,.078,ember],
      [.052,.226,.166,.043,paper],[.108,.313,.137,0,gleam],
    ],5)
  })
}

export function keg(team) {
  return rig('keg/' + team, (part) => {
    const body = part('焰灯', s => lantern(s, teams[team]))
    const wick = part('灯芯', flame, body)
    wick.position.y = 1.1
    return (t, dt, { unit, combatTime, hit }) => {
      const arrival = Math.max(0, 1 - (combatTime-unit.born)/.2)
      const fuse = unit.lit ? Math.min(1, (combatTime-unit.lit.at)/kegFuse) : 0
      const bounce = Math.sin(arrival*6.28) * arrival
      body.position.y = .023*Math.sin(t*3.4) + .32*arrival**4
      body.rotation.y = .16 * Math.sin(t * 1.7)
      body.rotation.z = Math.sin(hit*6.28)*hit*.38 + fuse*.063*Math.sin(combatTime*58)
      const width = 1 - bounce*.14 + .16*fuse
      body.scale.set(width, 1 + bounce*.2 + .11*fuse, width)
      const ready = unit.hp === 1
      const size = unit.lit ? 1.6 : ready ? 1.16 : .58
      wick.rotation.y = t * (ready ? 5 : 2)
      wick.scale.set(size, size*.79 + .06 * Math.sin(t * 17), size)
    }
  })
}
