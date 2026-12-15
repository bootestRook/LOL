import { brass, gleam, gold, ink, light, pearl } from './mesh.js'

const sides = [-1,1]
const jade = 0x206274, scale = 0x359792, fins = 0x1c3346
const flame = light(0x59efd2), eyes = light(0xffb127), bone = 0xcfb886

function dragonBody(s) {
  // Coiled tail with a dorsal ridge, muscular hindquarters, and broad
  // overlapping plates protecting the underside of the arched neck.
  const spine = [
    [-1.141,.233,1.64,0,flame],[-1.756,.266,1.127,.183,scale],
    [-1.849,.29,.088,.261,jade],[-1.414,.344,-1.043,.341,scale],
    [-.391,.407,-1.625,.415,jade],[.418,.592,-1.194,.481,scale],
    [.188,.785,-.742,.616,jade],[0,.939,-.408,.788,scale],
    [0,1.089,.121,.864,jade],[0,1.592,.304,.69,scale],
    [0,1.974,.131,.512,jade],[0,2.172,.354,.449,scale],
  ]
  s.loft(spine,10,true)
  spine.slice(1,-1).forEach(([x,y,z,r],i)=>{
    const prev=spine[i],next=spine[i+2]
    const dx=prev[0]-next[0],dz=prev[2]-next[2]
    s.loft([
      [x,y+r*.48,z,.43*r,fins],[x,y+r*.97,z,.33*r,jade],
      [x+.25*dx,y+r*1.674,z+.25*dz,0,flame],
    ],5,true)
  })
  for (let i=0;i<6;++i) {
    const h=.516+i*.216, z=.61+.216*Math.sin(.53*i)
    s.profile([
      [h-.245,0,brass],[h+.039,.52-.029*i,bone,.252],[h+.119,.477-.023*i,pearl,.23],
    ],6,0,z)
  }
  for (const k of sides) {
    s.orb(.724*k,.71,-.641,.546,.694,.664,jade)
    s.loft([
      [k*.583,1.661,.162,.306,scale],[k*1.006,1.15,.009,.327,jade],
      [k*1.103,.676,.267,.197,scale],[k*.959,.356,.808,.183,fins],
      [k*.973,.179,1.01,.193,scale],
    ],7,true)
    for (const dir of sides) {
      const z=dir===1 ? 1.027 : -.403, x=(dir===1 ? .973 : 1.123)*k
      s.orb(x,.201,z,.28,.189,.27,scale)
      for (let i=-1;i<=1;++i) {
        s.loft([
          [x+.127*i,.191,z+.088,.106,scale],[x+.181*i,.155,z+.223,.094,pearl],
          [x+.204*i,.019,z+.409,0,bone],
        ],5,true)
      }
    }
  }
}

function dragonFace(s) {
  s.orb(0,.125,-.044,.667,.609,.664,jade,10)
  s.orb(0,.104,.381,.537,.404,.496,scale)
  s.loft([
    [0,.011,.349,.416,jade],[0,.054,.786,.31,scale],
    [0,.113,1.064,.338,jade],[0,.067,1.214,.226,fins],
  ],8,true)
  s.stem([0,-.242,.206],[0,-.242,1.116],.304,ink,.218,0x531933)
  s.orb(0,-.374,.734,.314,.147,.573,bone)
  for (const k of sides) {
    for (let i=-1;i<=2;++i) {
      const x=(.491-.05*Math.abs(i))*k, y=.049+.22*i
      s.loft([
        [x,y,.114,.196,fins],[x*1.317,y*1.19,-.147,.191,jade],
        [x*1.694,y*1.492,-.536,0,scale],
      ],5,true)
    }
    s.loft([
      [.374*k,.366,-.181,.236,ink],[.532*k,.621,-.396,.189,bone],
      [.696*k,.797,-.713,.141,brass],[.724*k,1.107,-.938,.079,bone],
      [.64*k,1.316,-1.016,0,pearl],
    ],7,true)
    s.orb(.403*k,.181,.582,.162,.144,.124,fins)
    s.orb(.399*k,.195,.653,.098,.076,.081,eyes)
    s.orb(.397*k,.196,.728,.024,.06,.025,ink,5)
    s.loft([
      [.169*k,.193,.719,.051,fins],[.433*k,.321,.582,.126,jade],
      [.643*k,.409,.179,.108,scale],[.791*k,.614,.053,0,flame],
    ],5,true)
    s.orb(.164*k,.369,1.064,.073,.063,.086,ink,6)
    for (let j=0;j<3;j++) {
      const z=.529+j*.219
      s.stem([.258*k,-.059,z],[.29*k,-.292-j*.041,z-.046],.069,bone,0,pearl)
    }
    s.stem([.236*k,-.361,.786],[.331*k,-.14,.834],.07,pearl,0,bone)
    s.loft([
      [.138*k,-.374,.814,.111,bone],[.208*k,-.509,.667,.087,brass],
      [.179*k,-.698,.412,0,pearl],
    ],5,true)
  }
  s.loft([[0,.333,.552,.159,fins],[0,.647,.251,.122,scale],[0,1.009,-.039,0,flame]],5)
}

function dragonWing(s,k) {
  const wrist=[.934*k,1.338,.319]
  const ribs=[
    [2.079*k,1.776,-.843],[2.009*k,.419,-.262],
    [1.687*k,-.431,.021],[.913*k,-.69,-.091],[0,-.491,-.465],
  ]
  s.loft([
    [0,0,0,.234,jade],[.629*k,.241,-.391,.161,fins],
    [.79*k,.882,-.016,.112,scale],[...wrist,.154,jade],
    [.791*k,1.67,.303,0,bone],
  ],7,true)
  for (const [i,rib] of ribs.entries()) {
    const first=i===0
    s.stem(wrist,rib,first ? .139 : .081,first ? jade : fins,.039,scale)
    s.stem(rib,[rib[0]+.073*k,rib[1]+(first ? .231 : -.163),rib[2]-.066],.088,bone,0,pearl)
    if (first) continue
    const prev=ribs[i-1]
    const fold = wrist.map((v,j)=>v*.215+(rib[j]+prev[j])*.3925)
    s.membrane(wrist,prev,fold,0x15314c,0x4fc7a5)
    s.membrane(wrist,fold,rib,0x102a42,0x329b95)
  }
}

export function dragon(part) {
  const body=part('drake',dragonBody)
  const head=part('crown',dragonFace)
  const wings=sides.map(k=>part('wing'+k,s=>dragonWing(s,k)))
  return (t,dt,{attack})=>{
    const bite=Math.sin(attack*Math.PI)
    body.scale.y=1+.028*Math.sin(t*2.7)
    head.position.set(.124*Math.sin(t*1.5),2.237+.086*Math.sin(t*2.7)-.273*bite,.573+.36*bite)
    head.rotation.y=.144*Math.sin(1.5*t)
    head.rotation.x=-.126+.081*Math.sin(t*1.75)+.374*bite
    for (let i=0;i<2;i++) {
      const k=sides[i]
      wings[i].position.set(.442*k,1.517,.026)
      wings[i].rotation.z=k*(.051*Math.sin(t*2.65)-.032+.263*bite)
      wings[i].rotation.y=k*(.103*Math.sin(t*2.65)-.038+.181*bite)
    }
  }
}

const basalt = 0x424866, rock = 0x726886, purple = 0x6232c6
const runes = light(0xf265ff), amethyst = 0xab59ff

function colossus(s) {
  s.profile([
    [.546,.456,ink],[.976,.593,basalt],[1.137,.615,runes],[1.21,.662,ink],
    [1.566,.825,rock],[1.746,.967,ink],[2.14,1.171,basalt],
    [2.36,1.139,rock],[2.523,.86,ink],
  ],8)
  s.profile([
    [1.237,0,brass],[1.812,.664,gold,.354],[2.38,0,gleam],
  ],4,0,1.06)
  s.profile([
    [1.357,0,purple],[1.78,.475,amethyst,.227],[2.21,0,runes],
  ],4,0,1.29)
  s.profile([
    [2.12,.406,basalt],[2.337,.533,rock],[2.423,.539,ink],[2.573,.572,ink],
    [2.606,.617,gold],[2.723,.639,basalt],[3.071,.44,rock],[3.193,.221,basalt],
  ],6,0,.327)
  s.stem([0,2.531,.936],[0,3.02,.887],.106,brass,.066,gleam,4)
  s.loft([
    [0,2.595,.914,0,brass],[0,2.933,.897,.128,gold],
    [0,3.191,.485,.132,gleam],[0,3.207,-.079,0,brass],
  ],4,true)
  s.profile([[2.733,0,purple],[2.922,.092,runes],[3.122,0,purple]],4,0,.986)
  for (const k of sides) {
    s.loft([
      [.096*k,2.618,.849,.05,brass],[.417*k,2.803,.774,.129,gold],
      [.69*k,2.873,.582,0,gleam],
    ],4,true)
    s.loft([
      [.416*k,2.449,.761,.182,basalt],[.353*k,2.225,.911,.166,rock],
      [.213*k,2.131,1.164,0,ink],
    ],4,true)
    s.stem([.051*k,2.453,.967],[.361*k,2.536,.816],.057,runes,.091,runes,4)
    s.loft([
      [.412*k,2.498,.391,.227,ink],[.69*k,2.813,.377,.161,gold],
      [.838*k,3.218,.19,.136,brass],[.744*k,3.531,-.071,0,gleam],
    ],5,true)
    for (let i=0;i<3;i++) {
      const z=.465+i*.19
      s.loft([
        [k*.57,1.65,z,.261,ink],[k*.816,1.896,z-.05,.196,rock],
        [k*1.151,2.164,z-.241,0,basalt],
      ],4,true)
    }
    for (let j=0;j<3;++j) {
      const x=.221+.342*j
      s.loft([
        [k*.537,2.08,-.619,.416,basalt],
        [x*k,2.79,-.779,.371,purple],[(x+.163)*k,3.36-.143*j,-1.126,.25,amethyst],
        [(x+.327)*k,3.786-.142*j,-1.285,0,runes],
      ],5,true)
    }
    s.profile([
      [.104,.527,ink,.644],[.235,.513,basalt,.591],[.353,.422,rock,.531],
      [.463,.386,brass],[.552,.391,gold],[.567,.263,purple],[.956,.355,basalt],
    ],6,.486*k,0)
  }
}

function gauntlet(s) {
  s.orb(0,0,0,.629,.622,.666,basalt)
  s.profile([
    [.226,.672,ink],[.298,.69,gold],[.417,.665,brass],[.602,.546,rock],[.725,.319,basalt],
  ],6)
  s.profile([[.532,.277,purple],[.967,.213,amethyst],[1.343,0,runes]],5)
  s.around(5,()=>{
    s.loft([
      [0,.172,.531,.169,basalt],[0,.486,.538,.157,rock],
      [0,.658,.555,.098,purple],[0,.917,.738,0,runes],
    ],5)
    s.loft([
      [0,-.223,.557,0,brass],[0,.09,.676,.134,gold],
      [0,.285,.676,0,gleam],
    ],4)
    s.orb(0,.084,.736,.074,.114,.081,amethyst,5)
  })
  s.loft([
    [0,-.206,.013,.383,ink],[0,-.624,.16,.346,purple],[0,-.721,.213,.438,ink],
    [0,-.95,.315,.541,rock],[0,-1.068,.434,.567,brass],[0,-1.186,.481,.588,gleam],
    [0,-1.362,.566,.557,basalt],[0,-1.711,.608,.445,ink],
  ],6,true)
  for (let i=-1;i<=1;++i) {
    s.loft([
      [.296*i,-1.993,.847,.152,ink],[.313*i,-1.718,.901,.211,basalt],
      [.313*i,-1.471,.847,.191,rock],
    ],5)
    s.loft([
      [.282*i,-1.792,1.026,0,gold],[.297*i,-1.652,1.091,.105,brass,.081],
      [.294*i,-1.478,1.052,.102,gold,.078],[.279*i,-1.347,.984,0,gleam],
    ],4)
    s.loft([
      [.304*i,-1.11,.86,.124,rock],[.341*i,-.817,.781,.159,purple],
      [.442*i,-.44,.916,0,runes],
    ],5,true)
  }
}

export function titan(part) {
  const torso = part('colossus',colossus)
  const fists = sides.map(() => part('gauntlet',gauntlet))
  return (t, dt, {attack}) => {
    const slam = Math.sin(attack*Math.PI)
    torso.scale.y = 1+.015*Math.sin(t*2.5)-.09*slam
    torso.rotation.x = .085*slam
    torso.position.y = -.097 + .075*slam
    for (let i=0;i<2;++i) {
      fists[i].position.set(1.261*sides[i], 2.216+.072*Math.sin(t*2.5+i)+.217*slam, -.058)
      fists[i].rotation.z = sides[i]*(.141+.089*Math.sin(t*2.1))
      fists[i].rotation.x = -.097-1.319*slam
    }
  }
}
