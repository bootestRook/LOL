import * as THREE from 'three'

// Billboard corners are expanded in camera space so the glows retain the same
// world-space size under zoom, touch resolution scaling and tall displays.
export function breeze(group, clock, map, plants, rand, still, player) {
  const centers = [], colors = [], quads = [], indices = []
  function flare(x, y, z, radius, color, opacity, style) {
    const index = centers.length / 3, phase = rand() * 6.283
    for (const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]) {
      centers.push(x,z,y)
      colors.push(color >> 16, (color >> 8) & 255, color & 255, opacity * 255)
      quads.push(a * radius,b * radius,phase,style)
    }
    indices.push(index,index + 1,index + 2,index,index + 2,index + 3)
  }
  for (const [x,y,h] of plants.fires) {
    flare(x,y,h,2.84,0xff5e12,.71,0)
    flare(x,y,h,.89,0xffc343,.73,0)
    if (!still) {
      for (let i = 0; i < 7; i++) flare(x + rand() * .58 - .29,y,h,.061 + rand() * .063,0xffc258,.96,1)
    }
  }
  for (const [x,y,h,tint,size] of plants.lights) {
    flare(x,y,h,size * .94,tint,.45,0)
    flare(x,y,h,size * .42,tint,.49,0)
  }
  if (!still) {
    map.spawns.forEach(({x,y}, team) => {
      for (let i = 0; i < 39; i++) {
        const a = rand() * 6.28, r = Math.sqrt(rand()) * map.fountainRadius
        flare(x + r * Math.cos(a), y + r * Math.sin(a), .04, .116 + rand() * .102, team ? 0xffae64 : 0x7ceaff, .91, 1)
      }
    })
    for (const {x,y} of map.brush) {
      for (let i = 0; i < 3; i++) flare(x + rand() * 4 - 2,y + rand() * 4 - 2, .93, .19, 0xffec71, .88, 2)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(centers, 3))
  geometry.setAttribute('tint', new THREE.Uint8BufferAttribute(colors, 4, true))
  geometry.setAttribute('sprite', new THREE.Float32BufferAttribute(quads, 4))
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { clock, player },
    vertexShader: `
      attribute vec4 sprite;
      attribute vec4 tint;
      varying vec2 offset;
      varying vec4 color;
      uniform float clock;
      uniform vec2 player;
      void main() {
        vec3 p = position;
        color = tint;
        float a = sprite.z + clock * 1.78;
        if (sprite.w > 1.5) {
          p.y += .56 + .28 * sin(a);
          p.xz += vec2(sin(a * .64), cos(a * .53));
          color.a *= .5 + .5 * cos(a);
        } else if (sprite.w > .5) {
          float t = fract(sprite.z + clock * (.221 + sprite.z * .031));
          p.y += t * 2.5;
          p.xz += vec2(.26 * sin(a), .15 * cos(a));
          color.a *= sin(t * 3.14159);
        } else color.a *= .89 + .105 * sin(5.22 * a);
        vec4 center = modelViewMatrix * vec4(p, 1.);
        vec3 hero = (viewMatrix * vec4(player.x,1.03,player.y,1.)).xyz;
        vec2 offsetToHero = center.xy - hero.xy * (center.z / min(-1.,hero.z));
        if (sprite.w < 1.5 && center.z > hero.z) color.a *= smoothstep(.85, 2.04, length(offsetToHero));
        center.xy += sprite.xy;
        center.z += .24;
        offset = sign(sprite.xy);
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying vec4 color;
      void main() {
        float r = max(0.,1. - length(offset));
        gl_FragColor = vec4(color.rgb, color.a * r * r * (.48 + .63 * r));
      }`,
  })
  group.add(new THREE.Mesh(geometry, material))
}
