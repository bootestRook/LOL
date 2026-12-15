// Continuous mitered ledges around all four sides of the playable plateau.
// A lower belt of outcrops recedes into the mist behind the nearer treeline.
export function valley(map, batch, rand, pine, crag, bramble, stones) {
  const { size } = map
  const { at, face, lathe, surface } = batch
  const ridge = [0x192b35, 0x2a4246, 0x425852, 0x647762]
  for (let side = 0; side < 4; side++) {
    function position(d, t) {
      const along = d + t * (2 * d / size - 1)
      if (side === 0) return [along, -t]
      if (side === 1) return [size + t, along]
      if (side === 2) return [size - along, size + t]
      return [-t, size - along]
    }
    let prior
    for (let d = 0; d <= size; d += 2) {
      const corner = d === 0 || d === size
      const s = corner ? .5 : rand()
      const lip = 5.68 + 1.74 * s
      const depth = 5.4 + 4.47 * s
      const cliff = [
        [-.1,-.18,0x172331], [.53,.33,0x263a34], [lip - 1.59,.31,0x253e3e],
        [lip,.22 + s * 1.15,0x465d52], [lip + .19,-.43,0x455856],
        [lip - .36,-depth*.42,0x172832], [lip + .58,-depth*.48,0x42504b],
        [lip + .31,-depth,0x162a37], [lip + 2.3,-depth - .34,0x304647],
        [lip + 1.63,-26,0x122233],
      ].map(([t,z,color]) => [...position(d,t),z,color,.84 + .36 * s])
      if (prior) {
        at(...position(d,4))
        for (let i = 1; i < cliff.length; i++) {
          surface(i < 4 ? 6 : 1)
          face(prior[i-1], prior[i], cliff[i], cliff[i-1])
        }
      }
      prior = cliff
    }
    surface(0)
    // Buttresses are embedded in the vertical shelves, below the pine roots.
    for (let d = .2; d < size; d += 1.84 + rand() * 1.29) {
      const [x,y] = position(d,5.72 + rand() * 1.17)
      at(x,y)
      const radius = 1.44 + rand() * 1.69
      const height = 3.48 + rand() * 3.64
      crag(x,y,-5.64,radius,height,ridge,true)
      if (rand() < .56) {
        const [u,v] = position(d,7.76)
        crag(u,v,-14,radius,4.1 + rand() * 4.67,ridge,false)
      }
    }
    for (let row = 0; row < 2; row++) {
      for (let d = .4; d < size; d += 1.95 + rand() * 1.29) {
        const t = .98 + row * 2.85 + rand() * 1.42
        const [x, y] = position(d,t)
        const town = map.spawns.some(p => Math.hypot(p.x - x, p.y - y) < 24)
        at(x,y)
        if (row === 0) {
          if (town) continue
          crag(x,y,-.38,1.71 + rand() * .84,1.22 + rand() * 1.03,stones[1],true)
          bramble(x + .23,y + .32,.94,1.09)
        }
        const h = town ? 2.73 + rand() * 1.82 : 4.55 + row * 1.54 + rand() * 3.68
        // The near rim projects onto the bottom lane, so keep its crown low.
        const height = side === 2 ? Math.min(h,t * .99 + .64) : h
        pine(x,y,row ? .19 : .56,height,true)
        if (town || row && rand() < .65) {
          crag(x + .32,y + .44,-.35,1.67 + rand() * .77,1.37 + rand(),stones[1],true)
          bramble(x - .68, y + .22,.93,.76)
        }
      }
    }
    // The distant forest has simpler silhouettes. Its peaks remain below the
    // playable plane, so they cannot obscure the boundary at low camera angles.
    for (let d = .34; d < size; d += 3.19 + rand() * 2.33) {
      const t = 15.34 + rand() * 14.62
      const [x,y] = position(d,t)
      at(x,y)
      const radius = 4.33 + rand() * 3.99
      const top = -7.5 - rand() * 8.3
      surface(1)
      lathe(x,y,top,[[-19,radius*1.32,0x143143],[-7,radius,0x1d333b],
        [-1.49,radius*.71,0x254047],[0,radius*.57,0x345450]],8,rand()*6,.67)
      surface(2)
      for (let j = 0; j < 23; j++) {
        const r = rand() * radius * .62
        const a = j * 2.45 + rand()
        const h = 1.78 + rand() * 3.31
        const base = top - 1.65 * r / radius
        lathe(x+Math.cos(a)*r,y+Math.sin(a)*r,base,[[-2,h*.31,0x142e38],
          [h*.22,h*.25,0x1d393c],[h,0,0x326451]],4,a,.47)
      }
      surface(0)
    }
  }
}
