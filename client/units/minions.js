import { brass, gleam, gold, ink, pearl, rig, teams } from './mesh.js'

const sides = [-1, 1]

const steel = 0x9fa7ab, iron = 0x495670
function knight(s,p) {
  // Tabard over mail, a kite shield and an open ridge along the helmet.
  s.profile([
    [.243,.219,p.glaze],[.278,.217,gold],[.32,.214,p.cloth],[.49,.163,p.glaze],
    [.51,.191,brass],[.552,.193,gold],[.567,.183,ink],[.715,.228,iron],
    [.807,.231,steel],[.875,.177,p.roof],[.908,.173,gold],
  ],8)
  s.loft([
    [0,.214,.173,0,gleam],[0,.299,.196,.114,p.cloth,.027],
    [0,.547,.183,.106,p.glaze,.048],[0,.696,.221,.12,p.cloth,.024],
    [0,.842,.152,.124,p.glaze,.063],
  ],4)
  s.loft([
    [0,.185,-.411,.227,p.roof,.048],[0,.227,-.405,.236,gold,.061],
    [0,.493,-.286,.244,p.cloth,.12],[0,.866,-.128,.216,p.glaze,.091],
  ],6)
  s.profile([
    [.849,.165,iron],[.912,.19,steel],[.991,.211,ink],
    [1.083,.218,ink],[1.096,.252,brass],[1.122,.256,gleam],
    [1.165,.237,steel],[1.268,.193,pearl],[1.306,.075,steel],
  ],10)
  for (const k of sides) {
    s.stem([.023*k,1.03,.211],[.147*k,1.053,.159],.025,p.spark,.027,p.shine,4)
    s.loft([
      [.079*k,.839,.169,0,iron],[.125*k,.948,.146,.079,steel],
      [.173*k,1.019,.088,.062,pearl],
    ],5)
    s.profile([
      [.607,.154,iron],[.657,.174,steel],[.699,.177,p.roof],
      [.742,.194,gold],[.771,.201,gleam],[.886,.168,p.cloth],[.94,.093,p.glaze],
    ],7,.217*k,0)
  }
  s.loft([
    [0,.857,.23,0,brass],[0,1.106,.249,.048,gold],[0,1.215,.175,.053,gleam],
    [0,1.291,.063,.058,gold],[0,1.237,-.169,0,brass],
  ],5,true)
  s.loft([
    [0,1.239,0,.046,brass],[0,1.358,.056,.063,gleam],[0,1.448,-.028,.084,p.cloth],
    [0,1.382,-.265,.105,p.cloth],[0,1.223,-.408,.084,p.glaze],[0,1.147,-.566,0,p.roof],
  ],7,true)
  s.orb(-.274,.594,.074,.133,.165,.144,iron)
  s.profile([
    [.182,0,brass],[.513,.253,gold,.101],[.786,.226,gleam,.078],[.909,0,gold],
  ],6,-.313,.261)
  s.profile([
    [.236,0,p.glaze],[.516,.209,p.cloth,.089],[.749,.181,p.glaze,.061],[.842,0,p.roof],
  ],6,-.313,.3)
  s.profile([[.285,0,brass],[.608,.083,gleam,.052],[.812,0,gold]],4,-.313,.372)
}

function foot(s) {
  s.profile([
    [-.382,.092,ink,.134],[-.334,.109,iron,.155],[-.264,.097,steel,.137],
    [-.248,.089,brass,.114],[-.169,.089,iron,.107],[-.067,.102,steel,.11],[.044,.083,ink],
  ],6,0,.034)
}

function swordArm(s,p) {
  s.loft([
    [.039,-.005,0,.103,steel],[.067,-.152,.048,.091,ink],[.081,-.138,.132,.107,iron],
    [.081,-.117,.181,.114,gold],[.079,-.114,.215,.098,steel],
  ],6,true)
  s.orb(.08,-.092,.225,.087,.092,.094,ink)
  s.stem([.08,-.227,.191],[.08,.056,.263],.028,brass)
  s.stem([-.078,.047,.261],[.232,.047,.261],.033,gold)
  s.orb(.08,.038,.264,.064,.053,.042,p.shine,6)
  s.loft([
    [.08,.052,.262,.062,iron,.045],[.08,.153,.282,.093,steel,.049],
    [.088,.598,.377,.072,pearl,.039],[.118,.761,.455,0,p.spark],
  ],4)
}

function wizard(s,p) {
  // Robed coven attendant. Layering a cowl over a deep shadow makes the
  // glowing eyes legible even in a dense wave of infantry.
  s.profile([
    [.04,.153,p.roof],[.111,.297,p.glaze],[.164,.291,gold],[.196,.277,p.cloth],
    [.494,.187,p.glaze],[.572,.214,brass],[.604,.206,gold],[.626,.182,ink],
    [.749,.228,p.cloth],[.853,.255,p.glaze],[.926,.244,gold],
  ],9)
  for (const k of sides) {
    s.loft([
      [.164*k,.073,-.341,0,gold],[.112*k,.238,-.263,.146,p.cloth,.077],
      [.091*k,.54,-.199,.131,p.glaze,.106],[.174*k,.859,-.107,.116,p.cloth],
    ],5)
    s.stem([.111*k,.773,0],[.299*k,.633,.138],.109,p.glaze,.127,p.cloth)
    s.stem([.299*k,.633,.138],[.339*k,.649,.194],.137,brass,.131,gold)
    s.orb(.34*k,.679,.191,.069,.081,.106,ink)
  }
  s.loft([
    [0,.126,.263,0,gleam],[0,.312,.232,.086,p.cloth,.047],
    [0,.576,.191,.071,brass,.047],[0,.797,.198,.105,p.cloth,.054],
  ],4)
  s.loft([
    [0,.763,0,.231,p.roof],[0,.82,0,.341,gold],[0,.861,0,.332,p.glaze],
    [0,.981,-.039,.299,p.cloth],[0,1.198,-.053,.281,p.cloth],
    [0,1.331,-.119,.219,p.glaze],[0,1.401,-.27,.121,p.cloth],[0,1.419,-.478,0,p.glaze],
  ],8)
  s.orb(0,1.058,.139,.208,.216,.139,ink,10)
  for (const k of sides) {
    s.loft([
      [.159*k,.863,.212,.04,brass],[.213*k,1.029,.172,.047,gold],
      [.149*k,1.206,.159,.05,gleam],[0,1.288,.164,.037,gold],
    ],5,true)
    s.orb(.082*k,1.061,.262,.034,.068,.028,p.spark,5)
  }
  s.orb(0,1.274,.18,.053,.073,.042,p.shine,5)
}

function staff(s,p) {
  s.stem([0,-.536,0],[0,.497,0],.026,brass,.037,gold)
  s.profile([[.385,.065,p.roof],[.476,.095,gold],[.527,.051,gleam]],6)
  s.profile([[.493,0,p.gem],[.656,.116,p.shine],[.803,0,p.spark]],5)
  for (const k of sides) {
    s.loft([
      [0,.407,0,.042,brass],[.115*k,.534,0,.049,gold],[.14*k,.772,0,0,gleam],
    ],5,true)
  }
}

function siege(s,p) {
  s.profile([
    [.19,.314,ink,.415],[.34,.438,iron,.54],[.413,.448,gold,.548],
    [.628,.404,p.cloth,.489],[.69,.343,p.glaze,.457],[.72,.329,steel,.47],
  ],8)
  s.profile([
    [.41,.35,p.roof,.241],[.623,.349,brass,.306],[.834,.313,steel,.273],
    [.99,.276,p.glaze,.23],[1.068,.238,p.cloth,.221],[1.097,.207,gold,.204],
  ],8,0,-.328)
  s.stem([0,.849,-.498],[0,1.527,-.617],.037,brass,.024,gleam,5)
  s.loft([
    [0,1.427,-.576,.15,p.cloth,.023],[-.227,1.413,-.685,.139,p.glaze,.024],
    [-.43,1.382,-.715,0,gold],
  ],4,true)
  for (const k of sides) {
    s.loft([
      [.275*k,.505,.028,.137,ink,.339],[.363*k,.783,.088,.107,steel,.236],
      [.384*k,.839,.079,.114,gold,.21],[.413*k,1.081,.041,0,pearl],
    ],6)
    s.profile([[.317,0,brass],[.529,.115,p.cloth],[.66,0,gold]],4,.161*k,.429)
  }
}

function wheels(s,p) {
  for (const k of sides) {
    s.stem([.282*k,0,0],[.496*k,0,0],.328,ink,.318,p.roof,10)
    s.stem([.485*k,0,0],[.523*k,0,0],.33,brass,.296,gleam,10)
    s.stem([.52*k,0,0],[.538*k,0,0],.254,p.glaze,.23,p.cloth,8)
    s.stem([.533*k,0,0],[.61*k,0,0],.13,gold,.072,p.shine)
    for (const a of [0, Math.PI/3, 2*Math.PI/3]) {
      const y = .27*Math.sin(a), z = .27*Math.cos(a)
      s.stem([.529*k,y,z],[.529*k,-y,-z],.026,brass,.026,gold,4)
    }
  }
}

function emitter(s,p) {
  s.loft([
    [0,-.07,-.332,.182,brass],[0,-.035,-.14,.225,p.roof],[0,-.027,-.085,.24,gold],
    [0,.02,.16,.207,p.cloth],[0,.04,.263,.209,p.glaze],[0,.055,.315,.263,brass],
    [0,.074,.41,.263,gleam],[0,.084,.454,.217,p.roof],[0,.09,.47,.161,ink],
    [0,.11,.576,.113,p.shine],[0,.142,.721,0,p.spark],
  ],8,true)
}

export function minion(type, team) {
  const p = teams[team]
  return rig(type + team, (part, root) => {
    if (type === 'cannon') {
      const body = part('cart', s => siege(s,p))
      const wheel = part('wheels', s => wheels(s,p))
      const gun = part('emitter', s => emitter(s,p), body)
      wheel.position.y = .327
      return (t, dt, {moving,attack}) => {
        if (moving) wheel.rotation.x += 10 * dt
        body.position.y = .012 * Math.sin(t*(moving ? 21 : 4))
        const kick = Math.sin(attack*Math.PI)
        gun.position.set(0,.876+.046*kick,.04-.245*kick)
        gun.rotation.x = -.24*kick
      }
    }
    if (type === 'ranged') {
      const body = part('wizard', s => wizard(s,p))
      const wand = part('staff', s => staff(s,p), body)
      wand.position.set(.357,.656,.201)
      return (t, dt, {moving,attack}) => {
        const cast = Math.sin(attack*Math.PI)
        body.position.y = .075 + .058*Math.sin(t*4.4) + .075*cast
        body.rotation.x = moving ? .05 : -.057*cast
        wand.rotation.x = .061 + cast*1.14
      }
    }
    if (type === 'super') root.scale.setScalar(1.42)
    const body = part('knight', s => {
      knight(s,p)
      if (type === 'super') {
        for (const k of sides) {
          s.loft([
            [.22*k,.734,-.08,.127,brass,.129],[.326*k,.924,-.105,.172,gold,.153],
            [.398*k,.998,-.118,.16,gleam,.121],[.439*k,1.155,-.16,.104,p.shine,.078],
            [.51*k,1.377,-.211,0,p.spark],
          ],6)
        }
      }
    })
    const arm = part('sword', s => swordArm(s,p), body)
    arm.position.set(.25,.677,0)
    const feet = sides.map(() => part('boot', foot))
    return (t, dt, {moving,attack}) => {
      const step = moving ? Math.sin(15*t) : 0
      const swing = Math.sin(attack*Math.PI)
      body.position.y = .04*Math.abs(step) + .011*Math.sin(4.75*t)
      body.rotation.z = -.08*step
      body.rotation.y = -.69*swing
      arm.rotation.x = .04+.13*step+1.28*swing
      arm.rotation.z = -.42+.49*swing
      for (let i=0; i<2; ++i) {
        feet[i].position.set(.103*sides[i], .39+.076*Math.abs(step),0)
        feet[i].rotation.x = .725*step*sides[i]
      }
    }
  })
}
