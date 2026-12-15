import { Float32BufferAttribute, Uint16BufferAttribute } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// The little doll and the independent actor share one lacquered figure.
// Each separate piece is turned around a single joint. Positions below
// are in the same bind space as the painter's skeleton.
export function marionetteGeometry(sculpture) {
  const ivory = 0xfff2dc, shadow = 0xc3886b, ink = 0x201223, black = 0x0c0412
  const gold = 0xe79439, glint = 0xffdc8d, wine = 0x610923, red = 0xd92034
  const wood = 0x56201c, amber = 0x9a3f21, copper = 0x8a451c
  const parts = []
  const joints = []
  function piece(bone, build) {
    const surface = sculpture()
    build(surface)
    const part = surface.finish()
    parts.push(part)
    joints.push({ bone, count: part.attributes.position.count })
  }

  piece('Head', ({ sweep, oval, jewel }) => {
    oval(0, 2.225, -.046, .182, .187, .18, ink, 0, 26)
    oval(0, 2.384, -.138, .109, .101, .104, black, 0, 18)
    oval(0, 2.329, -.085, .136, .032, .131, red, .04, 20)
    oval(0, 2.35, -.099, .117, .013, .127, gold, .04, 20)
    // Narrow chin, broad forehead and the raised nose of the porcelain mask.
    sweep(ivory, [[0, 2.027, .008, shadow], [0, 2.044, .047, ivory, .106],
      [0, 2.111, .114], [0, 2.181, .154], [0, 2.264, .162],
      [0, 2.335, .122], [0, 2.361, .051, glint]], .084, .72, 28, 3)
    sweep(ivory, [[0, 2.135, .008, shadow, .179], [0, 2.149, .019, ivory, .183],
      [0, 2.17, .013, ivory, .191], [0, 2.22, 0, ivory, .197]], .191, .69, 10)
    sweep(wine, [[-.032, 2.113, 0, red, .164], [0, 2.105, .008, wine, .168],
      [.032, 2.113, 0, red, .164]], .163, .75, 10, 4)
    jewel(0, 2.291, .196, .019, .036, .014, red, wine)
    for (const s of [-1, 1]) {
      sweep(gold, [[s*.016, 2.186, 0, gold, .198], [s*.067, 2.194, .032, glint, .184],
        [s*.112, 2.214, .024, gold, .164], [s*.149, 2.246, 0, gold, .127]], .18, .36, 10, 4)
      sweep(black, [[s*.021, 2.187, 0, ink, .202], [s*.065, 2.196, .023, black, .192],
        [s*.111, 2.217, .015, black, .17], [s*.146, 2.244, 0, ink, .136]], .19, .52, 10, 4)
      sweep(red, [[s*.009, 2.261, 0, red, .203], [s*.042, 2.297, .015, red, .19],
        [s*.096, 2.305, .026, red, .162], [s*.124, 2.32, .018, wine, .128],
        [s*.138, 2.347, 0, gold, .074]], .16, .35, 10, 4)
      sweep(gold, [[s*.002, 2.246, 0, gold, .204], [s*.046, 2.281, .005, gold, .201],
        [s*.092, 2.287, .008, glint, .175], [s*.143, 2.305, 0, gold, .117]], .19, .65, 8, 4)
      sweep(red, [[s*.057, 2.131, 0, red, .17], [s*.107, 2.156, .009, red, .151],
        [s*.151, 2.194, .014, wine, .116], [s*.17, 2.236, 0, red, .054]], .15, .55, 8, 4)
      sweep(gold, [[s*.152, 2.239, .009], [s*.171, 2.194, .019],
        [s*.174, 2.148, .005], [s*.18, 2.112, 0]], .021, 1, 10)
      jewel(s*.18, 2.116, .025, .019, .046, .016, red, wine)
    }
  })
  piece('Neck', ({ sweep }) =>
    sweep(wood, [[0,1.927,.06], [0,1.983,.069,gold], [0,2.003,.067], [0,2.11,.062]], -.026))
  piece('Chest', ({ sweep, oval, jewel }) => {
    sweep(red, [[0,1.594,.121,wine], [0,1.739,.153], [0,1.834,.201],
      [0,1.897,.21,wine], [0,1.953,.103,ink], [0,1.967,.086,gold]], -.012,.81,18)
    for (const s of [-1, 1]) {
      oval(s*.214,1.893,-.037,.079,.064,.073,ink)
      sweep(gold, [[s*.134,1.905,.026,wine], [s*.23,1.939,.017,gold],
        [s*.317,1.945,.025,red], [s*.385,1.982,0,gold]], -.035,2.8,10,3)
      for (const d of [0, .039])
        sweep(d ? gold : ink, [[s*(.104+d),1.959,.012,gold,.028], [s*(.086+d),1.897,d ? .005 : .036],
          [s*(.02+d),1.803,d ? .006 : .038], [s*(-.114+d),1.682,d ? .005 : .026,ink,.102]],
        s > 0 ? .152 : .14,.52,8,3)
    }
    jewel(0,1.795,.178,.027,.043,.017,gold,copper)
  })
  piece('Spine', ({ sweep, oval, jewel }) => {
    sweep(ink, [[0,1.431,.165], [0,1.48,.181,gold], [0,1.494,.176], [0,1.568,.16],
      [0,1.584,.164,gold], [0,1.602,.152,wine], [0,1.727,.154,red]], -.013,.83,18)
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * i / 4
      oval(.05*Math.sin(a),1.54+.05*Math.cos(a),.142,.016,.041,.021,gold,a)
    }
    jewel(0,1.54,.17,.035,.046,.025,red,wine)
  })
  piece('Hips', ({ sweep }) => {
    sweep(wine, [[0,1.064,.332,ink], [0,1.088,.328,gold], [0,1.121,.318,wine],
      [0,1.336,.24,red], [0,1.485,.177,ink]], -.041,.78,18)
    sweep(ink, [[0,1.45,.085,ink,.107], [0,1.29,.092,ink,.166], [0,1.096,.088,ink,.215],
      [0,.962,.039,gold,.232], [0,.902,0,wine,.23]], 0,.22,10)
  })
  piece('ClothBack', ({ sweep }) => {
    sweep(ink, [[0,.603,0,red,-.542], [0,.759,.359,gold,-.52], [0,.861,.423,wine,-.474],
      [0,1.215,.297,red,-.291], [0,1.449,.156,ink,-.092]], 0,.27,12,3)
  })
  for (const [side,s] of [['Left',1],['Right',-1]]) {
    piece('Hair', ({ sweep }) =>
      sweep(red, [[s*.064,2.334,.019,wine,-.11], [s*.163,2.348,.047,red,-.27],
        [s*.238,2.256,.043,wine,-.352], [s*.307,2.187,.034,red,-.418],
        [s*.409,2.23,0,gold,-.564]], -.1,.39,8,4))
    piece('Cloth'+side, ({ sweep }) => {
      sweep(wine, [[s*.146,1.467,.044,ink,.005], [s*.224,1.298,.103,red,.031],
        [s*.407,1.124,.156,wine,.058], [s*.585,1.107,.085,red,.009],
        [s*.689,1.182,0,gold,-.059]], 0,.96,12,4)
      sweep(gold, [[s*.176,1.421,0,gold,.094], [s*.237,1.33,.009,gold,.13],
        [s*.411,1.12,.014,glint,.212], [s*.535,1.127,.008,gold,.144],
        [s*.617,1.181,0,gold,.069]], .12,.78,6,4)
      sweep(red, [[s*.139,1.455,.024,wine,-.025], [s*.251,1.178,.096,red,-.122],
        [s*.429,.853,.13,wine,-.24], [s*.575,.74,.068,gold,-.43],
        [s*.645,.736,0,red,-.54]], 0,.47,10,3)
    })
    piece(side+'UpperArm', ({ sweep, oval }) => {
      oval(s*.27,1.898,-.04,.087,.087,.087,wood,0,14)
      oval(s*.27,1.898,.041,.036,.036,.023,gold)
      sweep(wood, [[s*.28,1.86,.059,copper], [s*.306,1.768,.051], [s*.3875,1.59,.043]], -.04)
      sweep(red, [[s*.285,1.842,.069,gold], [s*.304,1.8,.08,wine], [s*.365,1.643,.114,red],
        [s*.371,1.632,.121,gold], [s*.373,1.621,.128,ink]], -.04,1.19,14)
      sweep(wine, [[s*.298,1.78,.015,ink,-.06], [s*.285,1.636,.067,red,-.12],
        [s*.244,1.491,.075,wine,-.16], [s*.245,1.392,0,gold,-.23]], 0,.74,8,3)
    })
    piece(side+'LowerArm', ({ sweep, oval }) => {
      oval(s*.3875,1.59,-.04,.069,.069,.069,wood)
      sweep(wood, [[s*.394,1.576,.039,wood,-.036], [s*.431,1.512,.061,gold,-.006],
        [s*.439,1.492,.061,amber,0], [s*.517,1.35,.037,wood,.06],
        [s*.531,1.323,.049,gold,.07], [s*.55,1.29,.038,wood,.085]], 0,1,12)
    })
    piece(side+'Hand', ({ sweep, oval }) => {
      oval(s*.55,1.29,.085,.046,.046,.046,amber)
      sweep(ivory, [[s*.55,1.265,.035,gold], [s*.556,1.213,.039], [s*.556,1.17,.029,shadow]], .106,1.49)
      for (let f=0;f<4;f++) {
        const z = .067+f*.024
        sweep(ivory, [[s*.556,1.195,.014], [s*.565,1.144,.012,ivory,z+.005],
          [s*.542,1.072+.009*Math.abs(f-2),.006,shadow,z+.008]],z)
      }
      sweep(ivory, [[s*.546,1.236,.019], [s*.51,1.19,.016], [s*.494,1.146,.008,shadow]], .142)
    })
    piece(side+'UpperLeg', ({ sweep }) =>
      sweep(ink, [[s*.115,1.287,.102], [s*.144,1.03,.109], [s*.17,.827,.081,wine],
        [s*.171,.806,.08,gold], [s*.175,.742,.051,wood]], .014,1.1,14))
    piece(side+'LowerLeg', ({ sweep, oval }) => {
      oval(s*.175,.742,.005,.085,.085,.085,amber,0,12)
      oval(s*.175,.742,.07,.048,.048,.038,gold)
      sweep(wood, [[s*.175,.709,.053,wood,.005], [s*.187,.63,.079,gold,-.004],
        [s*.191,.594,.084,amber,-.011], [s*.205,.286,.051,wood,-.041],
        [s*.209,.252,.067,gold,-.047], [s*.212,.147,.046,ink,-.057]], 0,1,14)
    })
    piece(side+'Foot', ({ sweep, oval }) => {
      oval(s*.212,.147,-.057,.067,.067,.067,wood)
      sweep(ink, [[s*.212,.009,.06,gold,.039], [s*.212,.032,.074,ink,.04],
        [s*.212,.082,.074,wine,.043], [s*.212,.109,.061,red,.04]], 0,2.08,14)
      oval(s*.216,.079,.177,.042,.037,.053,gold)
    })
  }
  const geometry = mergeGeometries(parts)
  function bind(skeleton) {
    if (!geometry.attributes.skinIndex) {
      const indices = [], weights = []
      for (const { bone, count } of joints) {
        const index = skeleton.bones.findIndex(joint => joint.name === bone)
        for (let i = 0; i < count; i++) {
          indices.push(index, 0, 0, 0)
          weights.push(1, 0, 0, 0)
        }
      }
      geometry.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4))
      geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
    }
    return geometry
  }
  return { geometry, bind }
}
