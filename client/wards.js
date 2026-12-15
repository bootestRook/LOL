import * as T from 'three'
import { ward } from '../shared/vision.js'

// Sight lanterns only arrive in the owning team's snapshots.
export function createLanterns(scene) {
  const lights = []
  const gold = new T.MeshStandardMaterial({ color: 0xedb764, metalness: 0.28, roughness: 0.41 })
  const teal = new T.MeshBasicMaterial({ color: 0x83ffe8 })
  const slate = new T.MeshStandardMaterial({ color: 0x164860 })
  const socket = new T.CylinderGeometry(0.23, 0.33, 0.13, 6)
  const stem = new T.CylinderGeometry(0.066, 0.115, 0.73, 6)
  const halo = new T.TorusGeometry(0.29, 0.025, 6, 20)
  const gem = new T.OctahedronGeometry(0.165)
  const cap = new T.CylinderGeometry(0.06, 0.19, 0.14, 5)
  const ring = new T.RingGeometry(0.46, 0.5, 48).rotateX(-Math.PI / 2)
  function add() {
    const root = new T.Group()
    function part(geometry, material, y) {
      const mesh = new T.Mesh(geometry, material)
      mesh.position.y = y
      root.add(mesh)
      return mesh
    }
    part(socket, slate, 0.08)
    part(stem, gold, 0.5)
    part(cap, gold, 0.88)
    const crystal = part(gem, teal, 1.24)
    crystal.scale.y = 1.6
    const disc = part(halo, gold, 1.24)
    disc.rotation.x = -0.56
    const meter = part(ring.clone(), teal, 0.11)
    scene.add(root)
    lights.push({ root, crystal, disc, meter })
  }
  return {
    draw(entries, t) {
      while (lights.length < entries.length) add()
      for (let index = 0; index < lights.length; index++) {
        const { root, crystal, disc, meter } = lights[index]
        const p = entries[index]
        root.visible = !!p
        if (!p) continue
        root.position.set(p.x, 0, p.y)
        disc.rotation.y = 0.42 * Math.sin(t * 2)
        crystal.position.y = disc.position.y = 1.29 + 0.05 * Math.sin(t * 3.5)
        crystal.rotation.y = t * 2
        if (p.remaining < 4) crystal.visible = Math.sin(t * 14) > -0.25
        else crystal.visible = true
        meter.geometry.setDrawRange(0, 6 * Math.ceil((48 * p.remaining) / ward.duration))
      }
    },
    dispose() {
      for (const { meter } of lights) meter.geometry.dispose()
      for (const resource of [socket, stem, halo, gem, cap, ring, gold, teal, slate]) resource.dispose()
    },
  }
}
