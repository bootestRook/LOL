// From the project root: node tools/rigging/check.mjs 0 1 2 3 4 5 6 --joints
// Local files can be passed in place of hero IDs, e.g. work/actors2/test.glb.
import { build } from 'esbuild'
import { chromium } from 'playwright'
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

async function inspect(T, GLTFLoader, base64, joints) {
  const errors = [], warnings = [], images = {}
  const loader = new GLTFLoader()
  // GLTFLoader automatically repairs invalid weights. Audit the raw accessors first.
  let maxWeightError = 0, badWeights = 0
  loader.register(parser => ({
    name: 'InspectWeights',
    async beforeRoot() {
      const json = parser.json
      if (json.skins?.length !== 1) errors.push('Expected one skin')
      for (const mesh of json.meshes) for (const {attributes} of mesh.primitives) {
        if (attributes.WEIGHTS_1 !== undefined) errors.push('More than 4 influences per vertex')
        if (attributes.WEIGHTS_0 === undefined) continue
        const w = await parser.getDependency('accessor', attributes.WEIGHTS_0)
        for (let i = 0; i < w.count; i++) {
          const v = [w.getX(i), w.getY(i), w.getZ(i), w.getW(i)]
          const error = Math.abs(v.reduce((s, n) => s + n) - 1)
          if (error > 1e-4 || v.some(n => !Number.isFinite(n) || n < 0 || n > 1)) badWeights++
          maxWeightError = Math.max(maxWeightError, error)
        }
      }
    }
  }))
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
  const {scene: model} = await loader.parseAsync(bytes.buffer, '')
  model.updateMatrixWorld(true)
  const meshes = [], bones = new Map()
  model.traverse(o => {
    if (o.isMesh) meshes.push(o)
    if (o.isBone) bones.set(o.name, o)
  })
  const pivots = () => Object.fromEntries([...bones].map(([k,b]) => [k,b.getWorldPosition(new T.Vector3()).toArray()]))
  const report = {errors, warnings, meshes: [], maxWeightError, badWeights, bindPivots: pivots()}
  if (badWeights) errors.push('Invalid skin weights, affected vertices = ' + badWeights)
  if (!meshes.length) errors.push('Empty scene')
  const chains = [['Hips','Spine','Chest','Neck','Head']]
  for (const side of ['Left','Right']) {
    chains.push(['Chest', ...['Shoulder','UpperArm','LowerArm','Hand','Grip'].map(part => side + part)])
    chains.push(['Hips', ...['UpperLeg','LowerLeg','Foot','Toes'].map(part => side + part)])
  }
  for (const chain of chains) for (const [i,name] of chain.entries()) {
    if (!bones.has(name)) errors.push('Missing joint ' + name)
    else if (i && bones.get(name).parent !== bones.get(chain[i-1])) errors.push('Unexpected parent for ' + name)
  }

  const validMeshes = []
  for (const mesh of meshes) {
    const g = mesh.geometry, attr = g.attributes, n = attr.position.count
    const idx = g.index?.array || Uint32Array.from({length: n}, (_,i) => i)
    const map = mesh.material.map?.image
    const info = {name: mesh.name, vertices: n, triangles: idx.length / 3, texture: map ? [map.width,map.height] : null}
    report.meshes.push(info)
    if (!map) warnings.push(mesh.name + ' has no base color texture')
    if (!mesh.isSkinnedMesh) errors.push(mesh.name + ' has no skeleton')
    if (!idx.length || idx.length % 3 || idx.some(i => i >= n)) errors.push(mesh.name + ' has invalid triangle indices')
    const sizes = {position:3, normal:3, uv:2, skinIndex:4, skinWeight:4}
    for (const [name, size] of Object.entries(sizes)) {
      const a = attr[name]
      if (a?.count !== n || a.itemSize !== size || !a.array.every(Number.isFinite)) errors.push(mesh.name + ' has invalid ' + name)
    }
    if (errors.length) continue
    let normalError = 0, uvMin = Infinity, uvMax = -Infinity, badIndices = 0
    const influences = [0,0,0,0,0]
    const v = new T.Vector3()
    for (let i = 0; i < n; i++) {
      normalError = Math.max(normalError, Math.abs(v.fromBufferAttribute(attr.normal,i).length() - 1))
      uvMin = Math.min(uvMin, attr.uv.getX(i), attr.uv.getY(i))
      uvMax = Math.max(uvMax, attr.uv.getX(i), attr.uv.getY(i))
      let active = 0
      for (let k = 0; k < 4; k++) {
        const joint = attr.skinIndex.getComponent(i,k)
        if (!mesh.skeleton.bones[joint]) badIndices++
        if (attr.skinWeight.getComponent(i,k) > 0) active++
      }
      influences[active]++
    }
    Object.assign(info, {normalError, uvMin, uvMax, influences})
    if (badIndices) errors.push(mesh.name + ' has invalid bone indices')
    if (normalError > .001) errors.push('Non-unit normals')
    if (uvMin < -.00001 || uvMax > 1.00001) warnings.push('UVs outside [0,1]')
    validMeshes.push({mesh,idx,info})
  }
  if (errors.length) return {report,images}

  function capture() {
    return validMeshes.map(({mesh,info}) => Array.from({length:info.vertices}, (_,i) => {
      const v = mesh.getVertexPosition(i,new T.Vector3()).applyMatrix4(mesh.matrixWorld)
      if (!Number.isFinite(v.lengthSq())) throw Error('Invalid transformed vertex ' + i)
      return v
    }))
  }
  const rest = capture()
  const box = new T.Box3().setFromPoints(rest.flat())
  const height = box.max.y - box.min.y
  report.bounds = {min:box.min.toArray(), max:box.max.toArray(), height}
  if (Math.abs(height - 2.5) > .03 || Math.abs(box.min.y) > .01) warnings.push('Check model height and sole origin')
  const scene = new T.Scene(), sun = new T.DirectionalLight(0xfff4db, 2.25)
  sun.position.set(-.45,.8,-.4).normalize()
  scene.add(model, sun, new T.HemisphereLight(0xfffaff, 0xd0c1c6, 1.9))
  scene.background = new T.Color(0x354753)
  const renderer = new T.WebGLRenderer({antialias:true, preserveDrawingBuffer:true})
  const size = 600
  renderer.setSize(size,size)
  const sheet = document.createElement('canvas'), ctx = sheet.getContext('2d')
  sheet.width = 3 * size
  sheet.height = 2 * size
  const views = [['Front',0,0],['Back',180,0],['Game',38,53],['Left',90,0],['Right',-90,0],['Top',0,90]]
  function render(name, positions) {
    const points = positions.flat(), center = new T.Box3().setFromPoints(points).getCenter(new T.Vector3())
    const overlays = []
    for (const [i,[label,yaw,elevation]] of views.entries()) {
      const x = i%3 * size, y = Math.floor(i/3) * size, rad = Math.PI/180
      const camera = new T.OrthographicCamera(-1,1,1,-1,.01,100)
      if (elevation === 90) camera.up.set(0,0,-1)
      camera.position.setFromSphericalCoords(12, (90-elevation)*rad, yaw*rad).add(center)
      camera.lookAt(center)
      camera.updateMatrixWorld()
      // Fit the posed silhouette, including arms extending beyond the rest bounding box.
      const rect = new T.Box3(), p = new T.Vector3()
      for (const v of points) rect.expandByPoint(p.copy(v).applyMatrix4(camera.matrixWorldInverse))
      const c = rect.getCenter(new T.Vector3()), d = rect.getSize(new T.Vector3())
      const r = Math.max(d.x,d.y) * .565
      Object.assign(camera, {left:c.x-r, right:c.x+r, top:c.y+r, bottom:c.y-r})
      camera.updateProjectionMatrix()
      renderer.render(scene,camera)
      ctx.drawImage(renderer.domElement,x,y)
      ctx.font = '15px monospace'
      ctx.fillStyle = '#c0d7df'
      ctx.fillText(label,x+16,y+24)
      if (!joints) continue
      function project(b) {
        const v = b.getWorldPosition(new T.Vector3()).project(camera)
        return [x+(1+v.x)*size/2, y+(1-v.y)*size/2]
      }
      for (const bone of bones.values()) {
        const color = bone.name.includes('Left') ? '#67ffff' : bone.name.includes('Right') ? '#ffb35b' : '#fffdeb'
        overlays.push({a: project(bone), b: bone.parent.isBone ? project(bone.parent) : null, color})
      }
    }
    images[name] = sheet.toDataURL().split(',')[1]
    if (!joints) return
    for (const {a,b,color} of overlays) if (b) {
      ctx.beginPath()
      ctx.moveTo(...a)
      ctx.lineTo(...b)
      ctx.strokeStyle = '#071927ab'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.strokeStyle = color
      ctx.lineWidth = 1.6
      ctx.stroke()
    }
    for (const {a,color} of overlays) {
      ctx.beginPath()
      ctx.arc(...a,3.7,0,Math.PI*2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.strokeStyle = '#071927'
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    images[name+'-joints'] = sheet.toDataURL().split(',')[1]
  }
  render('rest',rest)
  // Angles are in rest-world axes. Blender bone rolls are different for every limb.
  const deltas = {
    Spine:[5,0,0], Chest:[3,-13,0], Head:[-6,11,0],
    LeftUpperLeg:[-32,0,0], LeftLowerLeg:[37,0,0], LeftFoot:[-12,0,0],
    RightUpperLeg:[16,0,0], RightLowerLeg:[20,0,0], RightFoot:[6,0,0],
    LeftUpperArm:[16,0,-25], LeftLowerArm:[-44,0,0], LeftHand:[-7,0,0],
    RightUpperArm:[-38,0,25], RightLowerArm:[-50,0,0], RightHand:[5,0,0],
    Hair:[8,0,0], HairEnd:[7,0,0], ClothLeft:[-18,0,0], ClothRight:[12,0,0], ClothBack:[16,0,0]
  }
  const bind = new Map([...bones].map(([k,b]) => [k,b.getWorldQuaternion(new T.Quaternion())]))
  for (const [name,deg] of Object.entries(deltas)) {
    const q = bind.get(name)
    if (!q) continue
    const delta = new T.Quaternion().setFromEuler(new T.Euler(...deg.map(x => x*Math.PI/180)))
    if (name.endsWith('LowerArm')) {
      // Flex toward the front along the elbow axis, even when the arms are splayed.
      const elbow = new T.Vector3().fromArray(report.bindPivots[name])
      const wrist = new T.Vector3().fromArray(report.bindPivots[name.replace('LowerArm','Hand')])
      const axis = wrist.sub(elbow).cross(new T.Vector3(0,0,-1)).normalize()
      delta.setFromAxisAngle(axis,deg[0]*Math.PI/180)
    }
    bones.get(name).quaternion.multiply(q.clone().invert().multiply(delta).multiply(q))
  }
  model.updateMatrixWorld(true)
  const pose = capture()
  render('pose',pose)
  report.posePivots = pivots()
  renderer.dispose()

  for (const [m,{mesh,idx,info}] of validMeshes.entries()) {
    const a = rest[m], b = pose[m], n = a.length
    const {skinIndex,skinWeight,uv} = mesh.geometry.attributes
    const edges = new Set(), ratios = [], anomalies = []
    const v = new T.Vector3(), w = new T.Vector3()
    let degenerate = 0, uvCollapsed = 0, uvNegative = 0
    for (let i = 0; i < idx.length; i += 3) {
      const x = idx[i], y = idx[i+1], z = idx[i+2]
      const area = v.subVectors(a[y],a[x]).cross(w.subVectors(a[z],a[x])).length()
      if (area < 1e-12) degenerate++
      const det = (uv.getX(y)-uv.getX(x))*(uv.getY(z)-uv.getY(x)) - (uv.getX(z)-uv.getX(x))*(uv.getY(y)-uv.getY(x))
      if (Math.abs(det) < 1e-12) uvCollapsed++
      else if (det < 0) uvNegative++
      for (const [u,t] of [[x,y],[y,z],[z,x]]) edges.add(Math.min(u,t)*n + Math.max(u,t))
    }
    Object.assign(info,{degenerate,uvCollapsed,uvNegative})
    if (degenerate || uvCollapsed) warnings.push('Check degenerate triangles and collapsed UVs')
    function vertex(i) {
      const weights = {}
      for (let k = 0; k < 4; k++) {
        const amount = skinWeight.getComponent(i,k)
        if (amount > 0) weights[mesh.skeleton.bones[skinIndex.getComponent(i,k)].name] = amount
      }
      return {i, rest:a[i].toArray(), pose:b[i].toArray(), weights}
    }
    for (const edge of edges) {
      const x = Math.floor(edge/n), y = edge%n
      const from = a[x].distanceTo(a[y]), to = b[x].distanceTo(b[y])
      if (from < 1e-8) continue
      const ratio = to/from
      ratios.push(ratio)
      // Exclude very short edges whose large ratios are visually insignificant.
      if (ratio > 2 && to-from > .002*height) anomalies.push({x,y,ratio,delta:to-from})
    }
    ratios.sort((x,y) => x-y)
    anomalies.sort((x,y) => y.delta-x.delta)
    const quantile = q => ratios[Math.floor(q*(ratios.length-1))]
    info.stretch = {
      edges: ratios.length, p95:quantile(.95), p99:quantile(.99), p999:quantile(.999), max:ratios.at(-1),
      over2x: anomalies.length, over3x: anomalies.filter(v => v.ratio > 3).length,
      worst: anomalies.slice(0,12).map(({x,y,ratio,delta}) => ({ratio,delta,endpoints:[vertex(x),vertex(y)]}))
    }
    if (anomalies.length) warnings.push('Check ' + anomalies.length + ' stretched edges in ' + mesh.name)
    // UV and normal seams split vertices at export. They should stay coincident as the skeleton moves.
    const seen = new Map()
    let gaps = 0, maxGap = 0, worstPair
    for (let i = 0; i < n; i++) {
      const key = v.fromBufferAttribute(mesh.geometry.attributes.position,i).toArray().join(',')
      const j = seen.get(key)
      if (j === undefined) seen.set(key,i)
      else {
        const gap = b[i].distanceTo(b[j])
        if (gap > .001*height) gaps++
        if (gap > maxGap) {
          maxGap = gap
          worstPair = [i,j]
        }
      }
    }
    info.seams = {gaps,maxGap,worstPair:gaps ? worstPair.map(vertex) : undefined}
    if (gaps) warnings.push('Check split vertices in motion')
  }
  return {report,images}
}

const args = process.argv.slice(2), joints = args.includes('--joints')
const inputs = args.filter(arg => arg !== '--joints')
assert(inputs.length, 'Pass a hero ID or local GLB path')
const source = await build({
  stdin: {resolveDir:process.cwd(), contents:
    "import * as T from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';\n" +
    'window.inspect = ([data, joints]) => (' + inspect.toString() + ')(T, GLTFLoader, data, joints)'},
  bundle:true, platform:'browser', write:false
})
const localChrome = process.env.LOCALAPPDATA + '/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-win64/chrome-headless-shell.exe'
const executablePath = process.env.CHROME_PATH || (existsSync(localChrome) ? localChrome : undefined)
const browser = await chromium.launch({executablePath, headless:true, args:['--enable-unsafe-swiftshader']})
try {
  for (const id of inputs) {
    const path = /^\d+$/.test(id) ? 'public/heroes/' + id + '.glb' : id
    const dir = join('work/skincheck',basename(path,'.glb'))
    const data = readFileSync(path)
    assert(data.toString('ascii',0,4) === 'glTF' && data.readUInt32LE(4) === 2 && data.readUInt32LE(8) === data.length, 'Invalid GLB header')
    const json = JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)))
    assert(![...json.buffers,...(json.images || [])].some(o => o.uri && !o.uri.startsWith('data:')), 'Expected an embedded GLB')
    const page = await browser.newPage()
    await page.addScriptTag({content:source.outputFiles[0].text})
    const {report,images} = await page.evaluate(arg => window.inspect(arg),[data.toString('base64'),joints])
    await page.close()
    report.path = path
    report.bytes = data.length
    report.sha256 = createHash('sha256').update(data).digest('hex')
    mkdirSync(dir,{recursive:true})
    writeFileSync(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n','utf8')
    for (const [name,image] of Object.entries(images)) writeFileSync(join(dir,name+'.png'),Buffer.from(image,'base64'))
    if (report.errors.length) process.exitCode = 1
    console.log(dir, {errors:report.errors,warnings:report.warnings,badWeights:report.badWeights,
      meshes:report.meshes.map(m => ({name:m.name,triangles:m.triangles,over2x:m.stretch?.over2x,over3x:m.stretch?.over3x,seamGaps:m.seams?.gaps}))})
  }
} finally {
  await browser.close()
}
