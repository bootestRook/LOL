import * as THREE from 'three'
import { brass, gleam, gold, ink, teams, rig, crystal as polished } from './mesh.js'

const quarter = Math.PI / 2

function mask(alpha) {
  const pixels = new Uint8Array(64 * 64 * 4).fill(255)
  for (let i = 0; i < 4096; i++) {
    const x = (i % 64 - 31.5) / 32, y = ((i >> 6) - 31.5) / 32
    pixels[4 * i + 3] = Math.round(255 * alpha(x, y))
  }
  const t = new THREE.DataTexture(pixels, 64, 64)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

const plane = new THREE.PlaneGeometry(1, 1).rotateX(-quarter)
const shadowMaterial = new THREE.MeshBasicMaterial({
  transparent: true, color: 0x132636, depthWrite: false,
  map: mask((x, y) => {
    const base = Math.hypot(x + .22, y - .22)
    const s = Math.max(-.22, Math.min(.32, (x - y) / 2))
    const cast = Math.hypot(x - s, y + s)
    return .52 * (1 - THREE.MathUtils.smoothstep(base, .34, .74)) +
      .33 * (1 - THREE.MathUtils.smoothstep(cast, .28, .51))
  }),
})
const falloff = mask((x, y) => Math.pow(Math.max(0, 1 - Math.hypot(x, y)), 2))
const glowMaterials = teams.map(p => new THREE.SpriteMaterial({
  map: falloff, color: p.glow, blending: THREE.AdditiveBlending, depthWrite: false,
}))

function groundShadow(root, size) {
  const shadow = new THREE.Mesh(plane, shadowMaterial)
  shadow.position.set(.11*size,.018,.11*size)
  shadow.scale.setScalar(size)
  root.add(shadow)
}

const sides = [-1,1]
const midStone = 0x848982, blade = 0xe1e3d3

// The octagonal stonework and its recessed enamel seams are shared by the
// watchmen on the lanes and the larger arcane vault in each fortress.
function terrace(s,p,radius) {
  const r=radius
  s.profile([
    [0,r*.99,ink],[.084,r,p.slate],[.14,r*.965,p.stone],[.16,r*.925,midStone],
    [.172,r*.906,p.slate],[.227,r*.893,ink],[.267,r*.898,brass],
    [.306,r*.881,gold],[.321,r*.795,ink],[.394,r*.806,p.slate],
    [.458,r*.764,p.stone],[.466,r*.704,midStone],[.47,r*.669,ink],
  ],16)
  s.around(8,i=>{
    s.profile([
      [.07,r*.241,p.slate,.19*r],[.18,r*.24,midStone,.178*r],
      [.219,r*.214,i%2 ? p.stone : midStone,.147*r],
    ],4,0,.812*r,Math.PI/4)
    s.profile([[.16,0,brass],[.277,r*.065,gold],[.414,0,gleam]],4,0,.896*r)
    s.orb(0,.284,.929*r,.037*r,.053,.022*r,p.shine,5)
  })
}

function faceplate(s,p) {
  const z=-.304
  // Carved steel great helm, ridged crown, illuminated eye slit.
  s.profile([
    [3.06,.244,ink],[3.3,.361,p.slate],[3.43,.378,ink],
    [3.618,.436,ink],[3.655,.483,brass],[3.707,.472,gold],
    [3.891,.436,midStone],[4.049,.358,p.stone],[4.178,.129,blade],
  ],10,0,z)
  for (const k of sides) {
    s.loft([
      [.057*k,3.517,.101,.041,p.spark],[.27*k,3.575,.041,.063,p.shine],
      [.423*k,3.597,-.178,0,p.gem],
    ],4,true)
    s.loft([
      [.076*k,3.055,.164,0,p.slate],[.201*k,3.303,.067,.177,p.stone,.184],
      [.263*k,3.449,.017,.152,blade,.153],[.422*k,3.47,-.158,0,gold],
    ],5)
    s.loft([
      [.389*k,3.419,-.308,.134,brass],[.447*k,3.68,-.332,.157,gold],
      [.631*k,3.896,-.512,.114,gleam],[.79*k,4.259,-.66,0,gold],
    ],4,true)
    s.orb(.452*k,3.665,-.272,.105,.132,.112,p.glaze,6)
  }
  s.loft([
    [0,3.025,.203,0,brass],[0,3.379,.151,.107,gold,.13],
    [0,3.68,.172,.085,gleam,.091],[0,3.975,.104,.154,gold,.102],
    [0,4.25,-.216,.06,gleam,.112],[0,4.28,-.639,0,brass],
  ],4,true)
  s.profile([[3.659,0,p.gem],[3.875,.082,p.shine,.066],[4.102,0,p.spark]],4,0,.175)
}

function wing(s,k,p) {
  for (let i=0;i<3;++i) {
    const x=.643+i*.201
    const endX=k*(1.056+.239*i), tipY=4.281-.282*i
    s.loft([
      [.5*k,2.58,-.665,.155,p.slate],[k*x,3.131,-.706,.237,midStone,.163],
      [k*(x+.137),tipY-.46,-.805,.212,p.stone,.165],[endX,tipY,-1,0,blade],
    ],4)
    s.loft([
      [.53*k,2.65,-.514,.075,brass],[k*(x+.12),tipY-.479,-.66,.092,gold,.039],
      [endX,tipY,-.994,0,gleam],
    ],4)
  }
}

function arms(s,k,p) {
  // Inset shoulder plates and overlapping stone gauntlet segments.
  const x=.824*k
  s.profile([
    [2.547,.254,p.slate],[2.66,.461,midStone],[2.75,.531,brass],[2.821,.555,gold],
    [2.855,.515,ink],[3.014,.48,p.slate],[3.135,.603,brass],[3.202,.596,gleam],
    [3.228,.579,p.glaze],[3.424,.492,p.cloth],[3.536,.354,p.stone],[3.571,.241,midStone],
  ],8,x,-.143)
  s.profile([
    [3.537,.243,brass],[3.6,.212,gold],[3.64,.157,p.gem],[3.715,0,p.shine],
  ],6,x,-.143)
  s.loft([
    [x,3.007,.216,.319,midStone],[.977*k,2.4,.429,.301,p.slate],
    [.876*k,2.269,.64,.307,gold],[.661*k,2.269,.891,.357,brass],
    [.517*k,2.352,.984,.348,p.stone],[.438*k,2.4,1.074,.269,midStone],
  ],7,true)
  s.loft([
    [.833*k,2.432,.814,.242,p.slate],[.729*k,2.542,.817,.242,p.stone],
    [.529*k,2.687,.904,0,blade],
  ],4)
  for (let j=-1;j<=1;++j) {
    const a = (.381+.111*j)*k
    s.loft([
      [a,2.212,1.118,.091,p.slate],[a,2.394,1.281,.092,midStone],
      [a,2.544,1.307,.087,p.stone],[a,2.626,1.276,.061,blade],
    ],5,true)
  }
  s.loft([
    [.555*k,2.457,1.014,.123,p.slate],[.612*k,2.619,.909,.094,p.stone],
    [.59*k,2.769,.916,.063,blade],
  ],5,true)
}

function sentinel(s,p) {
  terrace(s,p,1.463)
  s.profile([
    [.45,1.081,p.slate],[.591,1.022,midStone],[.649,1.027,p.stone],
    [.706,.971,ink],[.764,.932,p.glaze],[.817,.936,p.shine],[.881,.889,ink],
    [1.736,.654,p.slate],[1.781,.704,p.stone],[1.85,.763,brass],[1.943,.763,gold],
    [1.987,.684,ink],[2.571,.747,midStone,.557],[2.949,.919,p.stone,.56],
    [3.021,.716,gold,.517],[3.193,.514,ink,.412],
  ],10,0,-.112)
  s.around(8,i=>{
    s.loft([
      [0,.301,.912,.316,p.slate,.319],[0,.648,.844,.328,p.stone,.345],
      [0,.764,.881,.303,midStone,.31],[0,1.662,.596,.243,p.stone,.204],
      [0,1.784,.646,.24,gold,.156],
    ],4,false,Math.PI/4)
    if (i%2) s.loft([
      [0,.732,1.113,0,p.gem],[0,1.046,1.021,.078,p.shine,.063],
      [0,1.511,.841,0,p.gem],
    ],4)
  })
  s.loft([
    [0,.98,1.116,0,gleam],[0,1.362,.963,.421,p.cloth,.123],
    [0,1.794,.85,.335,p.glaze,.131],[0,1.934,.801,.374,brass,.106],
    [0,1.989,.768,.371,gold,.131],[0,2.085,.639,.289,p.slate,.122],
  ],4,false,Math.PI/4)
  s.loft([[0,1.18,1.109,0,gold],[0,1.486,1.026,.125,gleam],[0,1.721,.962,0,brass]],4)
  for (const k of sides) {
    wing(s,k,p)
    arms(s,k,p)
  }
  faceplate(s,p)
}

function vault(s,p) {
  terrace(s,p,2.487)
  s.profile([
    [.364,1.85,p.slate],[.493,1.847,midStone],[.57,1.802,p.stone],
    [.602,1.734,p.slate],[.693,1.686,ink],[.704,1.66,p.glaze],
    [.844,1.674,p.shine],[.867,1.707,brass],[.955,1.69,gold],
    [1,1.63,ink],[1,1.479,midStone],[1.154,1.307,p.stone],
    [1.187,1.24,p.glaze],[1.232,1.17,p.shine],[1.21,.897,p.gem],
    [1.386,.669,p.spark],[1.446,.628,p.glaze],[1.523,.527,p.shine],
  ],16)
  s.around(8,i=>{
    const tall = i%2, top = tall ? 3.114 : 1.817
    s.profile([
      [.157,.524,p.slate,.571],[.417,.517,midStone,.536],[.531,.466,p.stone,.503],
      [.64,.39,p.slate,.462],[.728,.412,brass,.49],[.79,.419,gold,.49],
      [top-.778,.33,midStone,.418],[top-.577,.377,p.stone,.442],
      [top-.471,.361,brass,.427],[top-.425,.369,gold,.431],
      [top-.366,.329,p.glaze,.387],[top-.099,.191,p.cloth],[top,0,p.spark],
    ],4,0,1.902,Math.PI/4)
    s.loft([
      [0,.762,2.22,0,brass],[0,top-.627,2.214,.186,gold,.102],
      [0,top-.423,2.214,0,gleam],
    ],4)
    if (tall) {
      s.profile([[.942,0,p.gem],[2.244,.109,p.shine],[2.471,0,p.spark]],4,0,2.264)
      for (const k of sides) {
        s.loft([
          [.362*k,.392,1.857,.217,p.slate],[.57*k,.964,1.801,.217,midStone],
          [.415*k,1.632,1.809,.182,p.stone],[.287*k,2.242,1.85,.113,gold],
          [.224*k,2.792,1.799,0,gleam],
        ],4)
      }
      s.loft([
        [0,1.199,1.572,.25,brass],[0,1.821,1.466,.221,gold],[0,2.179,1.226,.142,gleam],
        [0,2.43,.917,0,gold],
      ],4)
    }
  })
  s.arc(1.466,1.095,.038,gleam)
}

function orbit(s,p) {
  for (const tilt of [.548,-.548]) {
    s.arc(1.418,0,.035,gold,40,tilt)
    for (let i=0;i<8;++i) {
      const a=i*Math.PI/4, z=1.418*Math.cos(a), x=1.418*Math.sin(a)
      const yy=z*Math.sin(tilt), zz=z*Math.cos(tilt)
      s.profile([[yy-.162,0,p.gem],[yy,.11,p.shine],[yy+.221,0,p.spark]],4,x,zz)
    }
  }
}

function prism(s,p) {
  s.profile([
    [-1.017,0,p.spark],[-.48,.48,p.gem],[-.176,.524,p.glaze],
    [.261,.536,p.shine],[.474,.461,p.shine],[1.124,0,p.spark],
  ],6)
  s.around(6,i=>{
    s.loft([
      [0,-.937,.083,0,gleam],[0,-.456,.507,.067,brass],
      [0,-.19,.532,.053,gold],[0,.286,.545,0,gleam],
    ],4)
    if (i%2) s.loft([
      [0,.03,.629,0,p.gem],[0,.281,.698,.066,p.shine],[0,.666,.647,0,p.spark],
    ],4)
  })
  s.arc(.487,-.322,.042,gold,12)
}

export function inhibitor(team) {
  const p = teams[team]
  return rig('inhibitor' + team, (part, root) => {
    groundShadow(root, 5.8)
    const base = part('base', s => {
      terrace(s,p,1.5)
      s.profile([
        [.45,1.02,ink],[.49,.979,brass],[.526,.92,gold],[.53,.858,ink],
        [.54,.806,p.glaze],[.55,.75,p.shine],[.551,.684,p.gem],[.56,.57,ink],
        [.638,.51,brass],[.684,.49,gleam],[.692,.397,p.spark],
      ],16)
      // Four low, open claws leave the crystal visible from either base.
      s.around(4, () => {
        s.loft([
          [0,.36,1.04,.198,p.slate],[0,.59,.958,.176,midStone],
          [0,.724,.836,.131,brass],[0,.989,.628,.087,gold],[0,1.38,.523,0,gleam],
        ],5)
        s.loft([
          [0,.43,1.22,0,brass],[0,.63,1.077,.075,gleam],[0,.956,.752,0,gold],
        ],4)
      },Math.PI/4)
    })
    const crystal = part('prism', s => {
      s.profile([
        [.54,.143,p.glaze],[.94,.323,p.gem],[1.21,.406,p.cloth],
        [2.68,.436,p.glow],[2.81,.384,p.shine],[3.4,0,p.spark],
      ],6)
      // Alternate narrow glints and broader veins of light as the prism turns.
      s.around(6, i => {
        const glint = i%2 ? [0,2.24,.373,.146,p.shine,.019] : [0,1.695,.364,.078,p.spark,.019]
        s.loft([[-.064,1.21,.354,0,p.glow],glint,[.06,2.69,.379,0,p.shine]],4)
      },Math.PI/6)
    },base,polished)
    const glow = new THREE.Sprite(glowMaterials[team])
    glow.position.y = 1.94
    base.add(glow)
    return (t, dt, state, opacity) => {
      crystal.rotation.y = .29*t
      const pulse = (1+.075*Math.sin(2.7*t))*Math.max(0,1.25*opacity-.25)
      glow.visible = pulse > 0
      glow.scale.set(2.32*pulse,4.09*pulse,1)
    }
  })
}

export function shrine(core, team, guard) {
  const p = teams[team]
  return rig((core ? 'core' : guard ? 'guard' : 'tower') + team, (part, root) => {
    groundShadow(root, core ? 12 : 6.4)
    const base = part('base', s => {
      if (core) return vault(s,p)
      sentinel(s,p)
      if (guard) {
        // Twin gilded crests distinguish the last pair from the road towers.
        for (const k of sides) {
          s.loft([[k*.69,3.04,-.79,.19,brass],[k*1.06,4.1,-.88,.22,gold],
            [k*1.23,4.64,-.84,.09,gleam],[k*1.14,4.95,-.77,0,gold]], 5)
          s.orb(k*1.06,4.19,-.66,.094,.21,.081,p.spark,5)
        }
        s.arc(1.31,.64,.052,gleam)
      }
    })
    if (core) base.scale.setScalar(1.25)
    else base.scale.y = 1.16
    if (!core) base.rotation.y = team ? -.42 : .42
    const crystal = part('prism', s => prism(s,p), base, polished)
    const rings = core ? part('rings', s => orbit(s,p), base) : null
    const glow = new THREE.Sprite(glowMaterials[team])
    base.add(glow)
    return (t, dt, {attack}, opacity) => {
      const pulse = Math.sin(attack*Math.PI)
      crystal.position.set(0,(core ? 3.14 : 3.043) + .062*Math.sin(2.5*t) + .1*pulse, core ? 0 : 1.049)
      crystal.rotation.y = .61*t
      crystal.scale.setScalar((core ? 1.726 : .747)*(1+.124*pulse))
      if (rings) {
        rings.position.y = crystal.position.y
        rings.rotation.y = -.414*t
      }
      glow.position.copy(crystal.position)
      glow.visible = opacity > .2
      glow.scale.setScalar((core ? 5.6 : 2.81)*(1+.06*Math.sin(4*t)+.68*pulse)*Math.max(0,1.25*opacity-.25))
    }
  })
}
