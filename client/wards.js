import * as T from 'three'
import { trinkets, sweepRadius } from '../shared/vision.js'

const amber = new T.Color(0xff8b49)
const azure = new T.Color(0x47beff)

// Keep the full detection boundary visible while a ripple radiates out.
export function drawSweep(b, { x, y, level, sweep }, t) {
  const r = sweepRadius(level)
  const fade = Math.min(1, sweep * 4)
  b.tell.ring('ripple', x, y, 0.12, r * 1.02, amber, 0.74 * fade)
  if (!t) return
  const pulse = (t * 0.8) % 1
  b.ink.ring('ripple', x, y, 0.13, r * pulse, amber, (1 - pulse) * fade)
  b.light.ring('ripple', x, y, 0.14, r * pulse, b.gold, (1 - pulse) * fade)
}

export function drawSweepHit(b, { x, y, id }, p) {
  const a = 1 - p
  b.wave(x, y, 1.6 * (1 - a * a), amber, a)
  b.burst(x, y, 0.88, 1.22, amber, p, 9, id)
  // The crossed-out lantern stays legible even when a ward was hidden in brush.
  b.tell.sprite('lantern', x, y, 1.28, 1.45, b.shade, a)
  b.tell.sprite('lantern', x, y, 1.28, 1.24, b.gold, a)
  b.tell.sprite('shard', x, y, 1.28, 0.25, amber, a, 0.86, 8)
}

export function drawFar(b, { x, y, remaining }) {
  const fade = Math.min(1, remaining * 3)
  const r = trinkets.far.radius
  b.tell.ring('ripple', x, y, 0.12, r * 1.02, azure, fade * 0.8)
  b.light.ring('disc', x, y, 0.15, r, azure, fade * 0.13)
  b.tell.sprite('ripple', x, y, 1.1, 0.88, b.ice, fade, 0, 1.75)
  b.tell.sprite('shard', x, y, 1.1, 0.66, azure, fade, 0, 0.67)
  b.tell.sprite('star', x, y, 1.1, 0.43, b.white, fade)
}

// The host sends only allied lamps, visible enemy lamps and scanner echoes.
export function createLanterns(scene) {
  const lights = []
  const gold = new T.MeshStandardMaterial({ color: 0xedb764, metalness: 0.28, roughness: 0.41 })
  const teal = new T.MeshBasicMaterial({ color: 0x83ffe8 })
  const red = new T.MeshBasicMaterial({ color: 0xff453e })
  const blue = new T.MeshBasicMaterial({ color: azure })
  const copper = new T.MeshBasicMaterial({ color: 0xffb14d })
  const violet = new T.MeshBasicMaterial({ color: 0xbc64ff })
  const slate = new T.MeshStandardMaterial({ color: 0x164860 })
  const socket = new T.CylinderGeometry(0.23, 0.33, 0.13, 6)
  const stem = new T.CylinderGeometry(0.066, 0.115, 0.73, 6)
  const halo = new T.TorusGeometry(0.29, 0.025, 6, 20)
  const gem = new T.OctahedronGeometry(0.165)
  const cap = new T.CylinderGeometry(0.06, 0.19, 0.14, 5)
  const ring = new T.RingGeometry(0.46, 0.5, 48).rotateX(-Math.PI / 2)
  const pip = new T.BoxGeometry(0.16, 0.07, 0.07)
  const silhouette = new T.CapsuleGeometry(0.37, 1, 4, 8)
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
    const marker = part(silhouette, red, 0.95)
    const health = Array.from({ length: 4 }, () => part(pip, red, 1.9))
    scene.add(root)
    lights.push({ root, crystal, disc, meter, marker, health })
  }
  return {
    draw(entries, t) {
      while (lights.length < entries.length) add()
      for (let index = 0; index < lights.length; index++) {
        const { root, crystal, disc, meter, marker, health } = lights[index]
        const p = entries[index]
        root.visible = !!p
        if (!p) continue
        root.position.set(p.x, 0, p.y)
        const tint = p.enemy ? red : p.disabled ? slate : p.far ? blue : p.control ? copper : teal
        for (const part of root.children) part.visible = !p.trace
        marker.visible = !!p.trace
        if (p.trace) {
          marker.material = p.trace === 'hero' ? red : violet
          marker.scale.y = (p.trace === 'hero' ? 1 : 0.6) * (1 + 0.1 * Math.sin(t * 8))
          continue
        }
        for (let i = 0; i < health.length; i++) {
          health[i].visible = i < p.maxHp && (p.enemy || p.hp < p.maxHp)
          health[i].position.x = (i - (p.maxHp - 1) / 2) * 0.2
          health[i].material = i < p.hp ? tint : slate
        }
        crystal.material = meter.material = tint
        disc.rotation.y = 0.42 * Math.sin(t * 2)
        crystal.position.y = disc.position.y = 1.29 + 0.05 * Math.sin(t * 3.5)
        crystal.rotation.y = t * 2
        if (p.remaining < 4) crystal.visible = Math.sin(t * 14) > -0.25
        else crystal.visible = true
        meter.geometry.setDrawRange(0, 6 * Math.ceil(48 * (p.duration ? p.remaining / p.duration : 1)))
      }
    },
    dispose() {
      for (const { meter } of lights) meter.geometry.dispose()
      for (const resource of [socket, stem, halo, gem, cap, ring, pip, silhouette, gold, teal, slate, red, blue, copper, violet]) resource.dispose()
    },
  }
}
