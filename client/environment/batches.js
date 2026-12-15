import * as THREE from 'three'
import { mistShader } from './river.js'

const TAU = Math.PI * 2

// Group by small world chunks so off-camera foliage is culled as a group.
// Vertex data is packed as X, Y on map, height, packed sRGB, light, wind.
export function batches(group, clock, size, rand) {
  const cells = new Map()
  let cell, surface = 0
  function at(x, y) {
    const key = Math.floor(x / 12) * 256 + Math.floor(y / 12)
    if (!cells.has(key)) cells.set(key, { positions: [], colors: [], indices: [], details: [] })
    cell = cells.get(key)
  }
  function vertex([x, y, z, tint, k = 1, bend = 0, u = 0, v = 0]) {
    cell.positions.push(x, z, y)
    cell.details.push(u, v, surface)
    cell.colors.push(Math.min(255, (tint >> 16) * k), Math.min(255, ((tint >> 8) & 255) * k),
      Math.min(255, (tint & 255) * k), bend * 255)
  }
  function face(a, b, c, d) {
    const i = cell.positions.length / 3
    vertex(a)
    vertex(b)
    vertex(c)
    cell.indices.push(i, i + 1, i + 2)
    if (d) {
      vertex(d)
      cell.indices.push(i, i + 2, i + 3)
    }
  }
  // A faceted lathe with varying cross-sections. Only exposed top faces need a cap.
  function lathe(x, y, z, profile, sides = 6, rotate = 0, roughness = 0) {
    const radii = [], elevations = []
    for (let i = 0; i < sides; i++) {
      radii.push(1 + (rand() - .5) * roughness)
      elevations.push((rand() - .5) * roughness)
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      const a = i * TAU / sides + rotate, b = a + TAU / sides
      const sx = Math.cos(a) * radii[i], sy = Math.sin(a) * radii[i]
      const ex = Math.cos(b) * radii[j], ey = Math.sin(b) * radii[j]
      const shade = .882 - .077 * (sx + sy + ex + ey)
      const start = cell.positions.length / 3
      for (let k = 0; k < profile.length; k++) {
        const [h, r, color, dx = 0, dy = 0, bend = 0] = profile[k]
        const light = k === profile.length - 1 ? .95 + .11 * shade : shade
        const scale = Math.min(r, Math.max(0, h + .05))
        vertex([x + dx + sx * r, y + dy + sy * r, z + h + elevations[i] * scale, color, light, bend])
        vertex([x + dx + ex * r, y + dy + ey * r, z + h + elevations[j] * scale, color, light, bend])
        if (k > 0) {
          const p = start + (k - 1) * 2
          cell.indices.push(p, p + 1, p + 2)
          if (r > 0) cell.indices.push(p + 2, p + 1, p + 3)
        }
      }
      const [h, r, color, dx = 0, dy = 0, bend = 0] = profile.at(-1)
      if (r > .01) {
        const index = cell.positions.length / 3
        vertex([x + dx, y + dy, z + h + roughness * r * .26, color, 1.035, bend])
        cell.indices.push(index - 2, index - 1, index)
      }
    }
  }

  function finish(pattern, shade, fir, player, noiseMap) {
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        clock, player, size: { value: size }, noiseMap: { value: noiseMap },
        pattern: { value: pattern }, shade: { value: shade }, fir: { value: fir },
      },
      vertexShader: `
        attribute vec4 paint;
        attribute vec3 detail;
        varying vec3 kind;
        varying vec3 tint;
        varying vec3 world;
        varying vec3 offset;
        uniform float clock;
        uniform vec2 player;
        void main() {
          vec3 p = position;
          kind = detail;
          world = p;
          float wave = clock * 2.1 + dot(p.xz, vec2(1.48, .65));
          if (detail.z == 4.) {
            float fire = clock * 8.6 + p.x * p.z;
            p.y += paint.a * .17 * sin(fire);
            p.x += paint.a * .13 * cos(fire * 1.25);
          } else {
            p.xz += paint.a * vec2(.096 + .091 * sin(wave), .063 * sin(wave * 1.85));
          }
          tint = paint.rgb;
          vec4 point = modelViewMatrix * vec4(p, 1.);
          vec3 hero = (viewMatrix * vec4(player.x,1.03,player.y,1.)).xyz;
          offset = point.xyz - hero;
          offset.xy -= hero.xy * offset.z / min(-1., hero.z);
          gl_Position = projectionMatrix * point;
        }`,
      fragmentShader: `
        varying vec3 tint;
        varying vec3 kind;
        varying vec3 world;
        varying vec3 offset;
        uniform sampler2D pattern;
        uniform sampler2D fir;
        uniform sampler2D shade;
        uniform float clock;
        uniform float size;
        ${mistShader}
        void main() {
          // Cut away only the front canopy where it would hide a hero against a cliff.
          if (world.y > .72 && kind.z > .5) {
            float fade = (1. - smoothstep(1.58, 4.15, dot(offset.xy,offset.xy))) * smoothstep(.08,.73,offset.z);
            float grain = fract(52.982 * fract(dot(floor(gl_FragCoord.xy),vec2(.06711,.00583))));
            if (fade > grain) discard;
          }
          vec2 uv = world.xz + world.y * vec2(.39,.64);
          float outer = max(abs(world.x - size * .5), abs(world.z - size * .5)) - size * .5;
          vec3 color = tint;
          float style = floor(kind.z + .5);
          if (style == 3.) {
            vec4 needles = texture2D(fir,kind.xy);
            if (needles.a < .39) discard;
            color *= .49 + .81 * needles.r;
          } else if (style == 4.) {
            color *= 1.03 + .115 * sin(clock * 10.6 + world.x + world.z);
          } else if (style == 1. || style == 6.) {
            vec4 grain = texture2D(pattern,uv * .24);
            float shadow = texture2D(shade,world.xz / size).b * (1. - smoothstep(.0,3.,outer));
            float moss = smoothstep(.6,.94,grain.b) * (style == 6. ? .59 : .14);
            color = mix(color,vec3(.34,.48,.197),moss);
            color *= (.66 + .68 * grain.g) * (1. - vec3(.56,.43,.29) * shadow);
          } else if (style == 5.) {
            vec2 grain = vec2(.43 * (world.x + world.z),.23 * world.y);
            color *= .58 + .83 * texture2D(pattern,grain).a;
          } else if (style == 2.) {
            color *= .57 + .82 * texture2D(pattern,uv * .33).b;
          }
          float sun = texture2D(pattern,world.xz * .028).r;
          color *= .773 + .406 * sun;
          if (outer > .0) {
            float distanceFog = smoothstep(4.,31.,outer);
            float valleyFog = smoothstep(.3,22.,-world.y);
            float haze = min(.96,distanceFog*.44 + valleyFog*.86);
            color = mix(color, vec3(.29,.478,.492)+.082*(sun-.5), haze);
            if (world.y < -13.) color = mix(color,valleyMist(world.xz),smoothstep(13.,23.,-world.y));
          }
          gl_FragColor = vec4(color, 1.);
        }`,
    })
    const meshes = []
    for (const { positions, colors, indices, details } of cells.values()) {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('paint', new THREE.Uint8BufferAttribute(colors, 4, true))
      geometry.setAttribute('detail', new THREE.Uint8BufferAttribute(details, 3))
      geometry.setIndex(indices)
      geometry.computeBoundingBox()
      geometry.boundingBox.expandByScalar(.25)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.frustumCulled = false
      meshes.push(mesh)
      group.add(mesh)
    }
    cells.clear()
    const frustum = new THREE.Frustum(), transform = new THREE.Matrix4()
    return camera => {
      transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      frustum.setFromProjectionMatrix(transform)
      for (const mesh of meshes) mesh.visible = frustum.intersectsBox(mesh.geometry.boundingBox)
    }
  }
  // Material tags per vertex: plain, stone, undergrowth, fir branch, flame, bark, moss.
  return { at, face, lathe, finish, surface: kind => { surface = kind } }
}

