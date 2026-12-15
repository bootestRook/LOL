import * as THREE from 'three'
import { seed } from './environment/gardenPaths.js'
import { paving } from './environment/paving.js'
import { forest } from './environment/forest.js'
import { pavilions } from './environment/pavilions.js'
import { batches } from './environment/batches.js'
import { river } from './environment/river.js'
import { gardenTexture, firTexture } from './environment/texture.js'
import { breeze } from './environment/breeze.js'

export function createTerrain(scene, world) {
  // Only the accents change sides. World positions and gameplay IDs stay untouched.
  const map =
    scene.userData.team === 1
      ? {
          ...world,
          spawns: [...world.spawns].reverse(),
          cores: [...world.cores].reverse(),
          courts: [...world.courts].reverse(),
          baseTowers: world.baseTowers.map((tower) => ({ ...tower, team: 1 - tower.team })),
          inhibitors: world.inhibitors.map((p) => ({ ...p, team: 1 - p.team })),
          towers: world.towers.map((tower) => ({ ...tower, team: 1 - tower.team })),
        }
      : world
  const root = new THREE.Group()
  const clock = { value: 0 }
  const player = { value: new THREE.Vector2() }
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const shadows = []
  const rand = seed(2503)
  const batch = batches(root, clock, map.size, rand)
  const plants = forest(map, batch, shadows, rand)
  pavilions(map, batch, plants, shadows, rand)
  const field = paving(map, shadows, plants.fires)
  const pattern = gardenTexture()
  const fir = firTexture()
  const noise = river(root, clock, map, field, pattern)
  const cull = batch.finish(pattern, field[1], fir, player, noise)
  breeze(root, clock, map, plants, rand, still, player)
  root.name = '古林峡谷'
  scene.add(root)
  return {
    update(timeSeconds, heroX, heroY, camera) {
      if (!still) clock.value = timeSeconds
      player.value.set(heroX, heroY)
      cull(camera)
    },
    dispose() {
      root.removeFromParent()
      const materials = new Set()
      root.traverse((child) => {
        if (!child.geometry) return
        child.geometry.dispose()
        materials.add(child.material)
      })
      for (const material of materials) material.dispose()
      for (const texture of [noise, ...field, pattern, fir]) texture.dispose()
    },
  }
}
