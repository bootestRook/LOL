import * as THREE from 'three'

const tau = Math.PI * 2
const geometryCache = new Map()

// Every articulated part is a single indexed, vertex-coloured mesh. Bright
// facets are authored in linear light so they stay luminous in the shade.
export function light(hex, intensity = 2) {
  return new THREE.Color(hex).multiplyScalar(intensity)
}

export const brass = 0x805433, gold = 0xd8ae69, gleam = light(0xffdf9a, 1.21)
export const ink = 0x152131, pearl = 0xf5efd7
export const teams = [
  {
    stone: 0xbbbeb9, slate: 0x515565, roof: 0x163456, glaze: 0x24568e, cloth: 0x348cf1,
    gem: 0x1357c9, shine: light(0x39c7ff, 1.6), spark: light(0x92eeff), glow: 0x14aaff,
  },
  {
    stone: 0xbdb3a9, slate: 0x534957, roof: 0x441f34, glaze: 0x8c2833, cloth: 0xea3847,
    gem: 0xcf1c3d, shine: light(0xff5838, 1.75), spark: light(0xffcb93), glow: 0xff3528,
  },
]

class Sculpt {
  pos = []
  tint = []
  index = []
  turn = 0

  around(count, draw, offset = 0) {
    const start = this.turn
    for (let i = 0; i < count; ++i) {
      this.turn = start + offset + tau * i / count
      draw(i)
    }
    this.turn = start
  }

  // A sequence of cross sections [x,y,z,radius,colour,depth?]. Freeform
  // sweeps rotate each section normal along the spine, e.g. horns or tails.
  loft(sections, sides = 8, follow = false, offset = 0) {
    const c = Math.cos(this.turn), s = Math.sin(this.turn)
    const right = new THREE.Vector3(1, 0, 0), front = new THREE.Vector3(0, 0, 1)
    const color = new THREE.Color()
    let prev, tip
    sections.forEach(([x, y, z, r, col, d = r], i) => {
      if (follow && r) {
        const a = sections[Math.max(0, i - 1)], b = sections[Math.min(sections.length - 1, i + 1)]
        const axis = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
        if (Math.abs(right.dot(axis)) > .995) right.set(0, 0, 1)
        front.crossVectors(right, axis).normalize()
        right.crossVectors(axis, front)
      }
      const row = this.pos.length / 3
      color.set(col)
      for (let j = 0; j < (r ? sides : 1); ++j) {
        const a = tau * j / sides + offset, w = Math.sin(a) * r, h = Math.cos(a) * d
        const u = x + right.x * w + front.x * h, v = z + right.z * w + front.z * h
        this.pos.push(u * c + v * s, y + right.y * w + front.y * h, v * c - u * s)
        this.tint.push(color.r, color.g, color.b)
      }
      if (i) {
        for (let j = 0; j < sides; ++j) {
          const k = (j + 1) % sides
          if (!tip) this.index.push(prev + j, prev + k, r ? row + k : row)
          if (r) this.index.push(tip ? prev : prev + j, row + k, row + j)
        }
      }
      if (r && (i === 0 || i === sections.length - 1)) {
        for (let j = 1; j < sides - 1; ++j) {
          if (i) this.index.push(row, row + j, row + j + 1)
          else this.index.push(row, row + j + 1, row + j)
        }
      }
      prev = row
      tip = !r
    })
  }

  profile(rows, sides = 12, x = 0, z = 0, start = 0) {
    this.loft(rows.map(([y,r,tint,d]) => [x,y,z,r,tint,d]), sides, false, start)
  }

  orb(x, y, z, w, h, d, tint, sides = 8) {
    this.profile([
      [y - h, 0, tint], [y - h * .61, w * .79, tint, d * .79],
      [y, w, tint, d], [y + h * .61, w * .79, tint, d * .79], [y + h, 0, tint],
    ], sides, x, z)
  }

  stem(a, b, r, col, end = r, highlight = col, sides = 6) {
    this.loft([[...a, r, col], [...b, end, highlight]], sides, true)
  }

  arc(radius, y, width, color, sides = 32, tilt = 0, from = 0, to = tau) {
    const points = []
    for (let i = 0; i <= sides; ++i) {
      const a = from + (to - from) * i / sides, z = Math.cos(a) * radius
      points.push([Math.sin(a) * radius, y + z * Math.sin(tilt), z * Math.cos(tilt), width, color])
    }
    this.loft(points, 5, true)
  }

  // Thin, double-sided skin draped over the ribs of a wing.
  membrane(a,b,c,tone,tip) {
    const n=this.pos.length/3
    this.pos.push(...a,...b,...c)
    const edge = new THREE.Color(tip).toArray()
    this.tint.push(...new THREE.Color(tone).toArray(),...edge,...edge)
    this.index.push(n,n+1,n+2,n,n+2,n+1)
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.tint, 3))
    const uv = new Float32Array(this.pos.length / 3 * 2)
    for (let i=0,j=0; i<this.pos.length; i+=3) {
      const x = this.pos[i], y = this.pos[i+1], z = this.pos[i+2]
      uv[j++] = x*.39+y*.22-z*.13
      uv[j++] = z*.36+y*.27+x*.11
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.setIndex(this.index)
    g.computeBoundingSphere()
    return g
  }
}

// Low-contrast weathering. Three tileable scales of mineral mottling plus
// small dark specks in the roughest areas, shared by every mesh.
function patina() {
  let seed = 14725
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  const n = 128
  const values = Float32Array.from({length:n*n},random)
  const pixels = new Uint8Array(n*n*4)
  function noise(x,y,grid) {
    const u = x / grid, v = y / grid, a = Math.floor(u), b = Math.floor(v)
    const cell = (i,j) => values[(i*grid)%n + ((j*grid)%n)*n]
    const mix = THREE.MathUtils.lerp
    return mix(mix(cell(a,b),cell(a+1,b),u-a),mix(cell(a,b+1),cell(a+1,b+1),u-a),v-b)
  }
  for (let i=0; i<n*n; ++i) {
    const x = i%n, y = i>>7, grain = values[i]
    const weather = .45*noise(x,y,8)+.33*noise(x,y,4)+.22*grain
    const l = Math.min(255,Math.round(145+169*weather-(grain<.04 ? 52 : 0)))
    pixels.set([l,l,l,255],4*i)
  }
  const map = new THREE.DataTexture(pixels,n,n)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
const map = patina()
function finishes(settings) {
  return Array.from({length:8}, (_,i) => {
    const m = new THREE.MeshPhongMaterial({vertexColors:true, ...settings})
    m.flatShading = true
    m.emissive.setRGB(i*.12,i*.076,i*.05)
    return m
  })
}
const materials = finishes({map, specular:0x383833, shininess:22})
export const crystal = finishes({specular:0xbecbde, shininess:41})

// Depth-only pass after the player, ground markers and effects have rendered.
// Only the nearest face then blends, even across overlapping plates and gems.
const frontSurface = new THREE.MeshDepthMaterial({transparent:true, colorWrite:false})

function surface(part, tone, opacity) {
  const {mesh,palette} = part
  if (opacity === 1) {
    if (part.depth) part.depth.visible = false
    mesh.renderOrder = 0
    mesh.material = palette[tone]
    return
  }
  if (!part.depth) {
    part.depth = new THREE.Mesh(mesh.geometry,frontSurface)
    part.depth.renderOrder = 16
    mesh.add(part.depth)
    part.veil = palette[0].clone()
    part.veil.transparent = true
    part.veil.depthWrite = false
  }
  part.depth.visible = true
  part.veil.opacity = opacity
  part.veil.emissive.copy(palette[tone].emissive)
  mesh.material = part.veil
  mesh.renderOrder = 17
}

export function rig(key, assemble) {
  const root = new THREE.Group(), parts = []
  const part = (name, draw, parent = root, palette = materials) => {
    const id = key + '/' + name
    if (!geometryCache.has(id)) {
      const s = new Sculpt()
      draw(s)
      geometryCache.set(id, s.geometry())
    }
    const mesh = new THREE.Mesh(geometryCache.get(id), palette[0])
    mesh.name = name
    parts.push({mesh,palette})
    parent.add(mesh)
    return mesh
  }
  const animate = assemble(part, root)
  let flash = 0, opacity = 1
  return {
    root,
    update(t, dt, state) {
      const tone = Math.round(state.hit * 7)
      const target = state.obscures ? .18 : 1
      if (tone !== flash || opacity !== target) {
        flash = tone
        opacity = THREE.MathUtils.damp(opacity,target,state.obscures ? 34 : 19,dt)
        if (Math.abs(target-opacity) < .01) opacity = target
        for (const part of parts) surface(part,tone,opacity)
      }
      animate(t + state.unit.id * .41, dt, state, opacity)
    },
    dispose() {
      for (const part of parts) part.veil?.dispose()
      root.removeFromParent()
      root.clear()
    },
  }
}
