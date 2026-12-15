import { Group, Sphere, Vector3 } from 'three'
import { asset, models } from './assets.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { heroes } from '../shared/data.js'
import { animate } from './models/motion.js'
import { createRelic, puppetGeometry } from './relics.js'

const cache = new Map()

// Share geometry and textures between the gallery, opposing teams, and respawns.
// Overlapping gallery and match requests share the same decode as well.
export async function loadHero(type) {
  if (!cache.has(type)) {
    const entry = {}
    entry.ready = models.loadAsync(asset('/heroes/' + type + '.glb')).then(({ scene }) => {
      entry.model = scene
    }).catch((error) => {
      cache.delete(type)
      throw error
    })
    cache.set(type, entry)
  }
  await cache.get(type).ready
}

export async function preloadHeroes(onProgress) {
  let count = 0
  onProgress?.(0)
  await Promise.all(heroes.map(async (_, type) => {
    await loadHero(type)
    onProgress?.(++count / heroes.length)
  }))
}

export function createHero(type, team = 0, puppet = false) {
  const model = clone(cache.get(type).model)
  const root = new Group()
  const body = new Group()
  root.add(body)
  const relic = puppet ? null : createRelic(type)
  body.add(model)
  if (relic) body.add(relic.root)
  const materials = new Set()
  const skeletons = new Set()
  model.traverse(node => {
    if (!node.isMesh) return
    if (node.isSkinnedMesh) {
      node.boundingSphere = new Sphere(new Vector3(0, 1.36, 0), 2.35)
      skeletons.add(node.skeleton)
    }
    node.material = node.material.clone()
    if (puppet) {
      node.geometry = puppetGeometry(node.skeleton)
      node.material.map = null
      node.material.vertexColors = true
    }
    node.material.emissive.setHex(0xffdbc2)
    node.material.emissiveIntensity = 0
    materials.add(node.material)
  })
  const move = animate(model, relic, type, team, puppet)
  function update(t, dt, state) {
    move(t, dt, state)
    const flash = .71 * state.hit + (state.skill === 4 ? .24 * Math.sin(Math.PI * state.attack) : 0)
    const covered = !!state.inBrush
    for (const mat of materials) {
      mat.emissiveIntensity = flash
      if (mat.transparent === covered) continue
      mat.transparent = covered
      mat.opacity = covered ? .54 : 1
      mat.needsUpdate = true
    }
  }
  update(0, 0, {moving: false, attack: 1, skill: -1, hit: 0})
  return {
    root,
    update,
    dispose() {
      for (const skeleton of skeletons) skeleton.dispose()
      for (const material of materials) material.dispose()
      relic?.dispose()
    },
  }
}

