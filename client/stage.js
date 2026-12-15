import * as T from 'three'
import { map } from '../shared/map.js'
import { asset, models } from './assets.js'
import { createTerrain } from './terrain.js'
const sunDir = new T.Vector3(-0.45, 0.8, -0.4).normalize()

function guardians(scene) {
  const group = new T.Group()
  scene.add(group)
  let released = false
  const free = (root) =>
    root.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose()
        for (const prop of Object.values(o.material)) if (prop?.isTexture) prop.dispose()
        o.material.dispose()
      }
    })
  models.load(asset('/art/guardian.glb'), ({ scene: model }) => {
    if (released) return free(model)
    for (const [x, y, rot] of [
      [0.2, map.size - 15, 0.92],
      [15, map.size - 0.2, 2.18],
      [map.size - 0.2, 15, -2.22],
      [map.size - 15, 0.2, -0.96],
    ]) {
      const m = model.clone()
      m.position.set(x, 1.5, y)
      m.rotation.y = rot
      group.add(m)
    }
  })
  return () => {
    released = true
    if (group.children[0]) free(group.children[0])
  }
}

export function createStage(team) {
  const scene = new T.Scene()
  scene.userData.team = team
  scene.background = new T.Color(0xabcfd9)
  const sun = new T.DirectionalLight(0xfff4db, 2.25)
  sun.position.copy(sunDir)
  scene.add(sun, new T.HemisphereLight(0xfffaff, 0xd0c1c6, 1.9))
  const terrain = createTerrain(scene, map)
  const releaseGuardians = guardians(scene)
  return {
    scene,
    terrain,
    disposeStage() {
      releaseGuardians()
      terrain.dispose()
    },
  }
}
