import { brass, gleam, gold, ink, pearl, rig, teams } from './mesh.js'
import { dragon, titan } from './epics.js'

const sides = [-1, 1]

function boar(part) {
  const hide=0x71503d, mane=0x463039, bone=0xe5cd9a, bristle=0x905745
  const body = part('boar', s => {
    s.orb(0,.607,-.135,.468,.476,.689,hide,10)
    s.orb(0,.718,.09,.484,.505,.462,mane,10)
    for (const k of sides) {
      for (let i=0;i<4;++i) {
        const z = .221-.208*i
        s.loft([
          [k*.166,.654,z,.211,hide],[k*.191,.978-.05*i,z-.043,.184,bristle],
          [k*.28,1.227-.071*i,z-.316,0,mane],
        ],5,true)
      }
    }
    for (let i=0; i<5;++i) {
      const z=.332-.184*i
      s.loft([
        [0,.866-.033*i,z,.137,mane],[0,1.161-.044*i,z-.084,.126,bristle],
        [0,1.465-.077*i,z-.322,0,0xe0c17b],
      ],5,true)
    }
    s.loft([[0,.66,-.665,.057,mane],[0,.895,-.897,.039,hide],[0,1.051,-.821,0,bristle]],6,true)
  })
  const head = part('snout', s => {
    s.orb(0,.077,0,.438,.453,.445,hide)
    s.loft([
      [0,.046,.218,.296,hide],[0,-.068,.406,.204,bristle],
      [0,-.105,.555,.173,0xb47462],[0,-.105,.617,.172,0xe49272],
    ],8,true)
    for (const k of sides) {
      s.orb(.064*k,-.071,.606,.036,.064,.033,ink,5)
      s.orb(.242*k,.113,.321,.089,.078,.077,ink,6)
      s.orb(.244*k,.111,.389,.039,.044,.025,gleam,5)
      s.loft([
        [.053*k,.119,.448,.079,bristle],[.261*k,.226,.287,.105,mane],
        [.462*k,.274,.181,0,hide],
      ],5,true)
      s.loft([
        [.191*k,-.175,.294,.089,brass],[.375*k,-.139,.489,.086,bone],
        [.443*k,.061,.505,.057,pearl],[.428*k,.206,.408,0,gleam],
      ],6,true)
      s.loft([
        [.242*k,.352,0,.135,mane],[.431*k,.402,-.031,.169,bristle],
        [.592*k,.592,-.144,0,mane],
      ],5,true)
    }
  },body)
  const hooves = sides.map(k=>part('trot'+k,s=>{
    for (const leg of sides) {
      const x=k*leg*.247,z=leg*.383
      s.profile([
        [0,.113,ink,.138],[.124,.104,mane,.128],[.193,.106,hide],
        [.37,.149,bristle],[.53,.161,mane],
      ],6,x,z)
    }
  }))
  return (t, dt, {moving,attack}) => {
    const hit = Math.sin(attack*Math.PI), trot=moving ? Math.sin(16*t) : 0
    body.position.y = .028*Math.sin(t*3)+.041*Math.abs(trot)
    head.position.set(0,.687-.14*hit,.357+.188*hit)
    head.rotation.x = -.152+.068*Math.sin(2.4*t)-.57*hit
    for(let j=0;j<2;j++) {
      const step=trot*sides[j]
      hooves[j].position.set(0,.12*Math.max(0,step),.113*step)
    }
  }
}

const beasts = {
  blue: { ...teams[0], hide: 0x8eb2c8, mane: 0x243957, snout: 0xd8eeef },
  red: { ...teams[1], hide: 0xa2422b, mane: 0x442635, snout: 0xd98239 },
}

function beastHead(s,p,fire) {
  s.orb(0,.017,-.074,.601,.645,.508,p.mane,10)
  for (const k of sides) {
    for (let i=0;i<5;++i) {
      const y = i*.219-.436, x=(.448-.071*Math.abs(i-2))*k
      s.loft([
        [x,y,.157,.187,p.mane],[x*1.33,y+.01,.015,.197,p.gem],
        [x*1.76,y+(.47*y),-.425,.132,p.cloth],
        [x*1.87,y+.76*y+(fire ? .253 : 0),fire ? -.69 : -.899,0,p.shine],
      ],5,true)
    }
    if (fire) {
      s.loft([
        [.319*k,.263,.038,.17,p.mane],[.46*k,.532,0,.218,p.hide],
        [.617*k,.895,-.201,0,p.mane],
      ],5)
      s.loft([
        [.338*k,.401,.16,.106,p.glaze,.073],[.46*k,.501,.172,.103,p.cloth,.057],
        [.599*k,.811,-.073,0,p.shine],
      ],4)
    } else {
      // Asymmetric tines along the two frozen antlers.
      s.loft([
        [.272*k,.335,.122,.151,p.roof],[.445*k,.546,.009,.143,p.gem],
        [.735*k,.651,-.274,.12,p.shine],[.849*k,.924,-.639,0,p.spark],
      ],6,true)
      s.stem([.555*k,.589,-.109],[.423*k,1.024,-.017],.092,p.shine,0,p.spark)
      s.stem([.69*k,.653,-.232],[.966*k,.772,-.112],.076,p.shine,0,p.spark)
      s.loft([
        [.408*k,.214,.083,.16,p.mane],[.676*k,.324,.145,.148,p.hide],
        [.976*k,.482,-.068,0,p.snout],
      ],6,true)
    }
  }
  s.orb(0,.08,.114,.474,.512,.406,p.hide,10)
  s.loft([
    [0,-.037,.212,.328,p.hide],[0,-.086,.457,.213,p.snout],
    [0,-.14,.708,.175,p.snout],[0,-.099,.78,.133,p.mane],
  ],8,true)
  s.orb(0,-.284,.431,.211,.139,.253,p.mane)
  for (const k of sides) {
    s.orb(.216*k,.124,.442,.127,.098,.07,ink)
    s.orb(.196*k,.121,.498,.057,.047,.033,p.spark,6)
    s.loft([
      [.047*k,.135,.463,.054,p.roof],[.246*k,.239,.377,.092,p.mane],
      [.564*k,.355,.166,0,p.glaze],
    ],5,true)
    s.loft([
      [.171*k,-.04,.403,.096,p.snout],[.324*k,-.151,.174,.17,p.hide],
      [.561*k,-.261,.074,0,p.snout],
    ],5,true)
    if (fire) s.stem([.142*k,-.175,.588],[.173*k,-.416,.628],.059,pearl,0,gleam)
  }
  s.orb(0,-.077,.784,.124,.084,.087,ink,6)
  s.profile([[.205,0,p.mane],[.406,.144,p.gem],[.604,0,p.shine]],4,0,.336)
  s.profile([[.291,0,p.gem],[.407,.081,p.shine],[.536,0,p.spark]],4,0,.414)
}

function beast(part,type) {
  const p = beasts[type], fire = type === 'red'
  const body = part('beast', s => {
    s.orb(0,.764,-.19,.532,.594,.924,p.hide)
    s.orb(0,.773,.411,.651,.627,.539,p.mane)
    s.stem([0,.754,-.128],[0,.754,.03],.591,brass,.615,gleam,10)
    for (const k of sides) {
      for (let i=0;i<4;i++) {
        const z=.09-.189*i,h=1.294-.024*i
        s.loft([
          [.179*k,h-.351,z,.172,p.mane],[.201*k,h-.055,z-.022,.165,p.gem],
          [.34*k,h+.13,z-.393,0,p.shine],
        ],5,true)
      }
    }
  })
  const head = part('mask', s => beastHead(s,p,fire), body)
  const tail = part('tail', s => {
    s.loft([
      [0,0,0,.136,p.hide],[0,.168,-.359,.144,p.mane],[.06,.371,-.569,.176,p.mane],
      [.238,.644,-.694,.221,p.gem],[.41,.924,-.739,.178,p.cloth],[.534,1.114,-.884,0,p.shine],
    ],6,true)
  }, body)
  tail.position.set(0,.788,-.742)
  const paws = sides.map(k => part('stride' + k, s => {
    for (const dir of sides) {
      const x = k*dir*.363, z = dir*.479
      s.loft([
        [x,-.634,z,.183,p.mane],[x,-.431,z,.196,p.hide],[x,-.394,z,.23,brass],
        [x,-.317,z,.224,gold],[x,-.29,z,.218,p.mane],[x,0,z,.23,p.hide],
      ],6)
      s.orb(x,-.61,z+.042,.237,.181,.298,p.hide,6)
      for (let j=-1; j<=1; ++j) {
        s.stem([x+j*.105,-.58,z+.243],[x+j*.134,-.73,z+.375],.061,pearl,0,gleam)
      }
    }
  }))
  return (t, dt, {moving,attack}) => {
    const lunge = Math.sin(attack*Math.PI)
    const gait = moving ? Math.sin(12*t) : 0
    body.position.y = .037*Math.sin(t*3.2) + .064*Math.abs(gait)
    head.position.set(0,1.224+.123*lunge,.479+.366*lunge)
    head.rotation.x = -.137+.075*Math.sin(3*t)+.461*lunge
    tail.rotation.y = .84*Math.sin(3*t)
    for (let i=0;i<2;++i) {
      paws[i].position.set(0,.792+.105*Math.max(0,gait*sides[i]),.209*gait*sides[i])
    }
  }
}

export function monster(type) {
  if (type === 'small') return rig(type,boar)
  if (type === 'dragon') return rig(type,dragon)
  if (type === 'titan') return rig(type,titan)
  return rig(type,part => beast(part,type))
}
