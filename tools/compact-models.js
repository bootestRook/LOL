import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { pack } from 'gltfpack'
import { heroes } from '../shared/data.js'

// Each exported character and the guardian have one embedded diffuse atlas.
// Hand gltfpack a virtual glTF file so it can re-embed the new WebP itself.
async function compact(path, size) {
  const src = readFileSync('public/' + path)
  const end = 20 + src.readUInt32LE(12)
  const scene = JSON.parse(src.toString('utf8', 20, end))
  const data = src.subarray(end + 8)
  const atlas = scene.bufferViews[scene.images[0].bufferView]
  const input = data.subarray(atlas.byteOffset, atlas.byteOffset + atlas.byteLength)
  const webp = execFileSync('ffmpeg', [
    '-loglevel', 'error', '-i', 'pipe:0', '-vf', `scale=${size}:-2:flags=lanczos`,
    '-c:v', 'libwebp', '-compression_level', '6', '-quality', '67', '-f', 'webp', 'pipe:1',
  ], { input })

  scene.buffers[0].uri = 'mesh.bin'
  scene.images[0] = { uri: 'atlas.webp' }
  scene.textures[0] = { sampler: 0, extensions: { EXT_texture_webp: { source: 0 } } }
  scene.extensionsUsed = scene.extensionsRequired = ['EXT_texture_webp']
  const files = { 'scene.gltf': Buffer.from(JSON.stringify(scene)), 'mesh.bin': data, 'atlas.webp': webp }
  const output = 'work/portable-models/' + path
  mkdirSync(dirname(output), { recursive: true })
  // Keep named rig nodes for procedural animation and float positions for the
  // gallery shader, which projects facial detail in the original bind space.
  await pack([
    '-i', 'scene.gltf', '-o', 'scene.glb', '-cc', '-ce', 'ext', '-kn',
    '-vpf', '-vp', '12', '-vt', '11', '-si', '0.36', '-sp', '-se', '0.012',
  ], {
    read: (key) => files[key],
    write: (_, bytes) => {
      writeFileSync(output, bytes)
      console.log(`${path}  ${Math.round(src.length / 1024)} → ${Math.round(bytes.length / 1024)} KiB`)
    },
  })
}

for (const type of heroes.keys()) await compact(`heroes/${type}.glb`, 704)
await compact('art/guardian.glb', 384)
