import * as T from 'three'
import { clearSight } from './vision-mask.js'

// Project the team's shared line of sight onto the entire scene. Rebuilding only at
// snapshot rate keeps this independent of both the camera and display resolution.
export function createFog(scene, size, team) {
  const c = document.createElement('canvas')
  const pixels = 512
  c.width = c.height = pixels
  const ctx = c.getContext('2d')
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 128
  const brush = sprite.getContext('2d')
  const g = brush.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, '#000')
  g.addColorStop(0.74, '#000')
  g.addColorStop(0.84, '#000e')
  g.addColorStop(0.94, '#0002')
  g.addColorStop(1, '#0000')
  brush.fillStyle = g
  brush.fillRect(0, 0, 128, 128)
  const mask = new T.CanvasTexture(c)
  mask.generateMipmaps = false
  mask.minFilter = T.LinearFilter
  const material = new T.MeshBasicMaterial({
    map: mask,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    color: 0x06132c,
    opacity: 0.58,
    fog: false,
  })
  const pad = 8
  const width = size + 2 * pad
  const plane = new T.Mesh(new T.PlaneGeometry(width, width).rotateX(-Math.PI / 2), material)
  plane.position.set(size / 2, 0, size / 2)
  plane.renderOrder = 1
  scene.add(plane)
  ctx.scale(pixels / width, pixels / width)
  ctx.translate(pad, pad)
  function illuminate({ x, y }, range) {
    // Short attack reveals need a proportionally smaller feather.
    const r = range + Math.min(1.35, range * 0.15)
    ctx.drawImage(sprite, x - r, y - r, 2 * r, 2 * r)
  }
  return {
    update(units, lanterns, reveals) {
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = '#fff'
      ctx.fillRect(-pad, -pad, width, width)
      clearSight(ctx, team, units, lanterns, reveals, illuminate)
      mask.needsUpdate = true
    },
    dispose() {
      mask.dispose()
      plane.geometry.dispose()
      material.dispose()
    },
  }
}
