import * as THREE from 'three'
import { seed } from './gardenPaths.js'

// Tileable grain, fractal cloud cover and Voronoi caustics in one small linear texture.
function noiseTexture() {
  const n = 256, random = seed(430), data = new Uint8Array(n * n * 4)
  const field = Float32Array.from({ length: n * n }, random)
  const cell = (x, y, s) => field[(x & (s - 1)) + ((y & (s - 1)) << 8)]
  const smooth = t => t * t * (3 - 2 * t)
  function noise(x, y, s) {
    const a = x * s / n, b = y * s / n
    const i = a | 0, j = b | 0, u = smooth(a - i), v = smooth(b - j)
    return (cell(i, j, s) * (1 - u) + cell(i + 1, j, s) * u) * (1 - v) +
      (cell(i, j + 1, s) * (1 - u) + cell(i + 1, j + 1, s) * u) * v
  }
  function cellEdge(x, y) {
    let a = 10, b = 10
    for (let i = (x | 0) - 1; i <= (x | 0) + 1; i++) {
      for (let j = (y | 0) - 1; j <= (y | 0) + 1; j++) {
        const dx = i + cell(i, j, 8) - x
        const dy = j + cell(j, i + 3, 8) - y
        const d = dx * dx + dy * dy
        if (d < a) { b = a; a = d }
        else if (d < b) b = d
      }
    }
    return Math.max(0, 1 - (Math.sqrt(b) - Math.sqrt(a)) * 6)
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const index = (j * n + i) * 4
      data[index] = noise(i, j, 8) * 96 + noise(i, j, 16) * 80 + noise(i, j, 32) * 48 + noise(i, j, 64) * 30
      data[index + 1] = cellEdge(i / 32, j / 32) * 255
      data[index + 2] = random() * 255
      data[index + 3] = noise(i, j, 8) * 255
    }
  }
  const texture = new THREE.DataTexture(data, n, n)
  texture.minFilter = THREE.LinearMipMapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

const vertexShader = `
  varying vec2 p;
  void main() {
    vec4 v = modelMatrix * vec4(position, 1.);
    p = v.xz;
    gl_Position = projectionMatrix * viewMatrix * v;
    // The valley floor is a backdrop. Keep it at the far plane even when
    // the portrait atlas camera pulls back past the normal game distance.
    if (v.y < -10.) gl_Position.z = gl_Position.w * .999999;
  }`

const field = `
  varying vec2 p;
  uniform float clock;
  uniform float size;
  uniform sampler2D ground;
  uniform sampler2D mask;
  uniform sampler2D noiseMap;
  uniform sampler2D paint;
  uniform vec2 blue;
  uniform vec2 red;
  uniform float fountainRadius;

  vec3 shallows(vec2 pos, vec3 color, float river, vec4 detail) {
    float depth = river + .29 * (detail.r - .52);
    float phase = .03 * clock;
    vec2 wave = vec2(dot(pos, vec2(.64,-.64)), dot(pos,vec2(.72,.72)));
    vec4 flow = texture2D(noiseMap,wave * vec2(.19,.051) - vec2(.0,phase));
    vec4 warp = texture2D(noiseMap,wave * vec2(.082,.071) + .14 * flow.ar - vec2(.0,phase * .58));
    vec4 glint = texture2D(noiseMap,pos * vec2(.083,.67) + warp.ar * .14 - phase * 1.6);
    vec3 water = mix(vec3(.31,.62,.57),vec3(.092,.318,.409),smoothstep(.08,.89,depth));
    water += (.56 - warp.r) * vec3(.11,.25,.27);
    water += (.51 - flow.r) * vec3(.12,.145,.12);
    water += (.2 + warp.a * .7) * warp.g * vec3(.09,.148,.093);
    float shore = 1. - smoothstep(.018,.075,abs(depth - .175 - .03*sin(clock * 2.)));
    float foam = shore * smoothstep(.33,.69,flow.a);
    foam += smoothstep(.67,.88,glint.r) * smoothstep(.32,.65,flow.r);
    water += foam * vec3(.32,.46,.41);
    return mix(color,water,smoothstep(.0,.2,depth) * (.68 + .26 * smoothstep(.12,.49,depth)));
  }
  void main() {
    vec2 uv = p / size;
    vec4 detail = texture2D(noiseMap, p / 9.);
    vec4 closeup = texture2D(noiseMap, p / 3.85);
    vec4 broad = texture2D(noiseMap, p / 53.);
    vec4 marks = texture2D(mask,uv + (detail.ar - .5) * .004);
    vec3 color = texture2D(ground, uv).rgb;
    vec4 strokes = texture2D(paint,p * .127);
    float grass = smoothstep(.055,.14,color.g - color.r);
    float wear = (detail.r-.5)*.38 + (closeup.r-.5)*.35 + (detail.b-.5)*.14;
    color += wear * mix(vec3(.21), vec3(.36,.42,.25), grass);
    color += grass * (broad.r - .47) * vec3(.42,.12,-.19);
    color += grass * (strokes.b-.55) * vec3(.128,.14,.081);
    color += (strokes.r-.53) * vec3(.064,.072,.071);
    color += (closeup.b - .5) * .042;
    if (marks.r > .01) color = shallows(p, color, marks.r, detail);
    float shadow = smoothstep(.08,.85,marks.g + .12*(strokes.r-.5));
    color *= vec3(.93,.963,.991) + .183 * (broad.a - .48);
    color += (texture2D(paint,p*.025).r - .5) * vec3(.115,.102,.071);
    color = mix(color, color * vec3(.31,.48,.65) + vec3(.017,.018,.051), shadow);
    float blueDistance = distance(p,blue);
    float redDistance = distance(p,red);
    float d = min(blueDistance,redDistance);
    if (d < fountainRadius + .6) {
      vec3 halo = blueDistance < redDistance ? vec3(.14,.69,1.) : vec3(1.,.36,.19);
      float wave = .5 + .5 * sin(clock * 1.96 - d * 1.2);
      float ring = 1. - smoothstep(.0,.09,abs(d - fountainRadius));
      float haze = 1. - smoothstep(.0,.61,abs(d - fountainRadius));
      color += halo * ((.28 + .19 * wave) * ring + .15 * haze + .106 * wave * (1. - smoothstep(fountainRadius - .33,fountainRadius,d)));
    }
    gl_FragColor = vec4(color,1.);
  }`

// Shared by the backdrop and the bottom of every cliff. This also removes
// the silhouette of the far mountains' base in the top-down map viewer.
export const mistShader = `
  uniform sampler2D noiseMap;
  vec3 valleyMist(vec2 p) {
    vec4 mist = texture2D(noiseMap,p * .009 + clock * .0008);
    vec4 cloud = texture2D(noiseMap,p * .031 + mist.ar * .13 - clock * .0013);
    float vapor = smoothstep(.19,.87,mist.r * .74 + cloud.r * .36);
    return mix(vec3(.192,.347,.377),vec3(.386,.564,.545),vapor);
  }`

const gorge = `
  varying vec2 p;
  uniform float clock;
  ${mistShader}
  void main() {
    gl_FragColor = vec4(valleyMist(p),1.);
  }`

export function river(group, clock, map, [ground, mask], paint) {
  const size = map.size
  const noiseMap = noiseTexture()
  const uniforms = { clock, ground: { value: ground }, mask: { value: mask }, size: { value: size },
    fountainRadius: { value: map.fountainRadius },
    noiseMap: { value: noiseMap }, paint: { value: paint }, blue: { value: map.spawns[0] }, red: { value: map.spawns[1] } }
  function plane(width, y, fragmentShader) {
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(width, width), new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms }))
    surface.rotation.x = -Math.PI * .5
    surface.position.set(size * .5, y, size * .5)
    group.add(surface)
  }
  plane(size, 0, field)
  plane(size + 1400, -24, gorge)
  return noiseMap
}

