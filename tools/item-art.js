// Original artwork for the in-game shop. Run from the isolated project root.
//   npm test -- tools/item-art.js          Write 70px and 32px previews to work/shop/
//   npm test -- tools/item-art.js --save   Also write public/art/i<ID>.webp
// The original exports used Playwright Chromium headless shell build 1234.
// WebP bytes may vary by browser version.
import { launchBrowser } from './testing/browser.js'
import { mkdir, writeFile } from 'node:fs/promises'
import { catalog } from '../shared/itemCatalog.js'

// Shape, main and accent HSL hues, clockwise degrees, shape variant, glow level.
// Glow 0–3 changes the strength of magical effects independently of item pricing.
const recipes = {
  1001: ['boot', 26, 41, 5, 0, 0],
  1004: ['charm', 168, 45, 20, 0, 0],
  1006: ['orb', 135, 222, -8, 0, 0],
  1011: ['belt', 4, 32, -25, 0, 0],
  1018: ['cape', 345, 45, -10, 0, 0],
  1026: ['staff', 300, 29, 32, 1, 0],
  1027: ['crystal', 208, 182, 28, 0, 0],
  1028: ['crystal', 355, 26, -24, 1, 0],
  1029: ['tunic', 28, 208, -8, 0, 0],
  1031: ['tunic', 217, 195, 9, 1, 0],
  1033: ['cape', 220, 265, 9, 1, 0],
  1036: ['blade', 194, 36, 43, 0, 0],
  1037: ['hammer', 29, 208, 35, 0, 0],
  1038: ['blade', 26, 193, 32, 1, 0],
  1042: ['blade', 217, 172, -40, 2, 0],
  1043: ['bow', 139, 42, 48, 1, 0],
  1052: ['book', 20, 38, 18, 0, 0],
  1053: ['staff', 353, 290, 39, 2, 0],
  1054: ['shield', 42, 31, -17, 0, 0],
  1055: ['blade', 357, 38, 42, 3, 0],
  1056: ['ring', 215, 164, 24, 0, 0],
  1057: ['cape', 271, 338, -16, 2, 0],
  1058: ['staff', 274, 317, 44, 0, 0],
  1082: ['seal', 286, 350, -25, 0, 0],
  1083: ['axe', 173, 30, 25, 3, 0],
  1086: ['bow', 34, 185, -45, 2, 0],
  1101: ['spirit', 10, 41, -19, 0, 2],
  1102: ['spirit', 193, 218, 17, 1, 2],
  1103: ['spirit', 94, 145, -23, 2, 2],
  1120: ['helm', 204, 40, -13, 0, 0],
  2003: ['vial', 349, 33, -23, 0, 1],
  2019: ['seal', 200, 34, 22, 1, 1],
  2020: ['hammer', 26, 354, 23, 1, 1],
  2021: ['spear', 20, 195, 50, 2, 1],
  2022: ['stars', 181, 248, 20, 0, 1],
  2031: ['vial', 154, 200, 27, 1, 1],
  2055: ['banner', 4, 26, -12, 1, 1],
  2065: ['drum', 38, 10, 18, 1, 1],
  2138: ['vial', 33, 183, 18, 2, 1],
  2139: ['vial', 215, 279, 23, 3, 1],
  2140: ['vial', 9, 42, 24, 4, 1],
  2420: ['guard', 35, 222, 32, 0, 1],
  2421: ['guard', 229, 23, 32, 1, 1],
  2501: ['plate', 356, 24, -6, 1, 2],
  2502: ['mask', 168, 331, 18, 2, 2],
  2503: ['lamp', 274, 174, -23, 3, 2],
  2504: ['cape', 125, 40, -26, 3, 2],
  2508: ['flame', 28, 344, -8, 0, 2],
  2510: ['ring', 43, 211, 12, 2, 2],
  2512: ['bow', 137, 281, 45, 4, 2],
  2517: ['axe', 290, 350, -32, 2, 2],
  2520: ['bomb', 9, 274, -34, 3, 2],
  2522: ['orb', 223, 315, -30, 3, 2],
  2523: ['lens', 182, 40, 31, 0, 2],
  2524: ['flute', 112, 53, -42, 0, 2],
  2525: ['belt', 138, 278, 12, 2, 2],
  2526: ['crown', 183, 273, 17, 0, 2],
  2530: ['crown', 259, 165, -7, 2, 2],
  3003: ['staff', 201, 40, 30, 4, 2],
  3004: ['blade', 205, 164, 34, 4, 2],
  3006: ['boot', 19, 36, -8, 1, 1],
  3008: ['boot', 146, 264, 12, 2, 1],
  3009: ['boot', 198, 35, 8, 3, 1],
  3020: ['boot', 278, 201, -5, 4, 1],
  3024: ['shield', 201, 209, 13, 1, 1],
  3026: ['wings', 36, 200, 0, 1, 2],
  3031: ['blade', 44, 18, 50, 5, 2],
  3032: ['bow', 5, 41, 37, 1, 2],
  3033: ['bow', 112, 307, -36, 3, 2],
  3035: ['bow', 219, 183, 35, 0, 2],
  3036: ['bow', 22, 195, 32, 4, 2],
  3040: ['staff', 188, 43, -31, 4, 2],
  3041: ['book', 339, 40, -20, 1, 2],
  3042: ['blade', 176, 238, -37, 6, 2],
  3044: ['axe', 185, 38, -37, 1, 1],
  3046: ['dual', 175, 241, 19, 0, 2],
  3047: ['boot', 223, 354, -10, 5, 1],
  3050: ['ring', 23, 209, 28, 2, 2],
  3051: ['axe', 25, 18, 38, 0, 1],
  3053: ['fist', 354, 31, 25, 1, 2],
  3057: ['blade', 43, 205, 44, 3, 1],
  3065: ['plate', 148, 36, 9, 0, 2],
  3066: ['wings', 201, 41, 18, 0, 1],
  3067: ['orb', 8, 39, -12, 1, 1],
  3068: ['plate', 34, 7, 5, 3, 2],
  3070: ['drop', 202, 221, 19, 0, 1],
  3071: ['axe', 349, 228, 47, 1, 2],
  3072: ['blade', 351, 208, -42, 1, 2],
  3073: ['guard', 187, 39, -36, 3, 2],
  3074: ['axe', 5, 51, -41, 4, 2],
  3075: ['plate', 336, 197, 0, 2, 2],
  3076: ['tunic', 352, 213, -17, 2, 1],
  3077: ['axe', 161, 46, 49, 2, 1],
  3078: ['triad', 44, 186, 21, 0, 2],
  3082: ['plate', 224, 194, 12, 0, 1],
  3083: ['plate', 104, 41, -14, 4, 2],
  3084: ['heart', 352, 37, -22, 0, 2],
  3085: ['bow', 33, 359, -45, 5, 2],
  3086: ['dual', 27, 53, 0, 0, 1],
  3087: ['blade', 51, 202, 39, 6, 2],
  3089: ['hat', 334, 279, -16, 1, 2],
  3091: ['blade', 244, 40, -56, 3, 2],
  3094: ['cannon', 358, 35, 32, 0, 2],
  3095: ['blade', 192, 256, 43, 7, 2],
  3100: ['blade', 25, 338, -36, 4, 2],
  3102: ['veil', 281, 196, 19, 1, 2],
  3107: ['charm', 43, 168, -19, 2, 2],
  3108: ['book', 263, 340, 23, 2, 1],
  3109: ['pair', 4, 40, -16, 2, 2],
  3110: ['heart', 201, 219, 14, 1, 2],
  3111: ['boot', 168, 209, 6, 6, 1],
  3113: ['ring', 183, 228, 6, 1, 1],
  3114: ['charm', 276, 344, 0, 1, 1],
  3115: ['spear', 285, 48, 37, 1, 2],
  3116: ['staff', 186, 232, 44, 5, 2],
  3118: ['urn', 312, 270, 9, 2, 2],
  3119: ['plate', 211, 275, -14, 1, 2],
  3121: ['plate', 187, 246, 13, 3, 2],
  3123: ['blade', 148, 276, 38, 2, 1],
  3124: ['blade', 11, 265, 30, 8, 2],
  3133: ['hammer', 24, 213, 40, 4, 1],
  3134: ['blade', 353, 232, 44, 8, 1],
  3135: ['staff', 277, 32, 35, 6, 2],
  3137: ['lotus', 134, 255, 18, 2, 2],
  3139: ['blade', 165, 41, 43, 7, 2],
  3140: ['belt', 205, 159, 22, 1, 1],
  3142: ['blade', 277, 328, 55, 7, 2],
  3143: ['shield', 28, 188, 13, 4, 2],
  3144: ['bow', 18, 44, 27, 6, 1],
  3145: ['orb', 39, 201, 35, 4, 1],
  3146: ['cannon', 179, 301, 47, 2, 2],
  3147: ['mask', 347, 342, -16, 0, 1],
  3152: ['belt', 25, 198, -16, 3, 2],
  3153: ['blade', 143, 247, 38, 5, 2],
  3155: ['blade', 24, 213, 39, 0, 1],
  3156: ['blade', 293, 133, 50, 4, 2],
  3157: ['hourglass', 40, 210, 16, 0, 2],
  3158: ['boot', 343, 207, 14, 7, 1],
  3161: ['spear', 133, 46, 52, 0, 2],
  3165: ['book', 128, 262, 14, 3, 2],
  3168: ['boot', 136, 318, 19, 2, 3],
  3170: ['boot', 186, 40, 19, 3, 3],
  3171: ['boot', 351, 191, -14, 7, 3],
  3172: ['boot', 24, 5, -12, 1, 3],
  3173: ['boot', 161, 220, 23, 6, 3],
  3174: ['boot', 207, 1, 6, 5, 3],
  3175: ['boot', 297, 202, 12, 4, 3],
  3179: ['blade', 244, 170, -41, 5, 2],
  3181: ['spear', 31, 146, 42, 3, 2],
  3190: ['chest', 41, 210, -12, 1, 2],
  3211: ['cape', 164, 194, 22, 3, 1],
  3222: ['vial', 45, 189, -9, 5, 2],
  3302: ['bow', 283, 40, 41, 3, 2],
  3340: ['lamp', 50, 151, -9, 0, 1],
  3363: ['eye', 203, 194, 20, 2, 1],
  3364: ['bell', 354, 305, 6, 3, 1],
  3504: ['urn', 19, 43, 9, 0, 2],
  3508: ['axe', 191, 268, 29, 3, 2],
  3742: ['plate', 14, 203, 15, 4, 2],
  3748: ['axe', 222, 35, 36, 4, 2],
  3801: ['ring', 350, 197, -31, 0, 1],
  3802: ['scroll', 10, 223, 25, 0, 1],
  3803: ['crystal', 292, 169, -30, 3, 1],
  3814: ['cape', 305, 223, -18, 2, 2],
  3865: ['book', 178, 43, -17, 4, 1],
  3866: ['seal', 47, 183, 13, 2, 2],
  3867: ['chest', 190, 34, 14, 0, 2],
  3869: ['seal', 240, 41, -6, 2, 2],
  3870: ['charm', 298, 183, 17, 3, 2],
  3871: ['orb', 276, 6, -25, 5, 2],
  3876: ['boat', 178, 45, -16, 3, 2],
  3877: ['blade', 350, 20, 37, 7, 2],
  3916: ['orb', 274, 130, 0, 0, 1],
  4005: ['banner', 342, 228, -20, 0, 2],
  4401: ['plate', 177, 40, 14, 2, 2],
  4628: ['lens', 249, 194, 42, 1, 2],
  4629: ['stars', 205, 278, -19, 1, 2],
  4630: ['charm', 305, 136, -14, 0, 1],
  4632: ['charm', 149, 189, 14, 1, 1],
  4633: ['eye', 284, 350, -20, 3, 2],
  4642: ['lens', 187, 44, 26, 2, 1],
  4645: ['flame', 331, 276, 21, 1, 2],
  4646: ['stars', 186, 251, 23, 2, 2],
  6333: ['dual', 355, 200, -22, 1, 2],
  6609: ['blade', 133, 46, -42, 8, 2],
  6610: ['blade', 15, 42, 44, 5, 2],
  6616: ['staff', 181, 33, -41, 1, 2],
  6617: ['ring', 191, 255, -17, 1, 2],
  6620: ['urn', 167, 287, -9, 1, 2],
  6621: ['stars', 41, 173, 6, 3, 2],
  6631: ['axe', 194, 40, 37, 5, 2],
  6653: ['mask', 357, 26, -7, 2, 2],
  6655: ['staff', 297, 194, 47, 7, 2],
  6657: ['staff', 257, 153, -30, 8, 2],
  6660: ['flame', 25, 231, 12, 2, 1],
  6662: ['fist', 208, 179, -30, 0, 2],
  6664: ['plate', 12, 278, 10, 1, 2],
  6665: ['helm', 278, 141, -8, 1, 2],
  6670: ['quiver', 41, 34, 20, 0, 1],
  6672: ['bow', 171, 21, 46, 5, 2],
  6673: ['bow', 353, 46, 40, 2, 2],
  6675: ['dual', 192, 28, 20, 2, 2],
  6676: ['cannon', 278, 25, 56, 1, 2],
  6690: ['blade', 180, 202, 33, 2, 1],
  6692: ['ring', 257, 40, 24, 3, 2],
  6694: ['spear', 189, 273, -50, 3, 2],
  6695: ['blade', 137, 357, 35, 6, 2],
  6696: ['ring', 350, 35, -21, 4, 2],
  6697: ['banner', 351, 36, 19, 3, 2],
  6698: ['axe', 282, 28, -36, 5, 2],
  6699: ['blade', 339, 140, 45, 3, 2],
  8010: ['drop', 344, 252, -13, 2, 2],
  8020: ['mask', 175, 237, -20, 1, 2],
}

// Playwright serializes this function into a blank page. All geometry is local.
function render(items) {
  const canvas = (width, height = width) => Object.assign(document.createElement('canvas'), { width, height })
  const output = canvas(160)
  const source = canvas(480)
  const ctx = source.getContext('2d', { willReadFrequently: true })
  const downsample = output.getContext('2d')
  downsample.imageSmoothingQuality = 'high'

  const preview = (columns, size, background) => {
    const sheet = canvas(columns * size, Math.ceil(items.length / columns) * size).getContext('2d')
    sheet.fillStyle = background
    sheet.fillRect(0, 0, sheet.canvas.width, sheet.canvas.height)
    sheet.imageSmoothingQuality = 'high'
    return sheet
  }
  const sheet = preview(14, 88, '#081b25')
  const small = preview(20, 36, '#0a222f')
  const rasters = {}
  for (const [index, [id, recipe]] of items.entries()) {
    drawIcon(id, recipe)
    downsample.drawImage(source, 0, 0, 160, 160)
    rasters[id] = output.toDataURL('image/webp', 0.92)

    const x = 88 * (index % 14) + 9
    const y = 88 * Math.floor(index / 14) + 3
    sheet.drawImage(output, x, y, 70, 70)
    sheet.fillStyle = '#f8dcaa'
    sheet.font = '11px Arial'
    sheet.textAlign = 'center'
    sheet.fillText(String(id), x + 35, y + 82)
    small.drawImage(output, (index % 20) * 36 + 2, Math.floor(index / 20) * 36 + 2, 32, 32)
  }
  return { rasters, preview: sheet.canvas.toDataURL(), miniPreview: small.canvas.toDataURL() }

  function drawIcon(id, [type, mainHue, accentHue, angle, style, glow]) {
    // Reseed each icon, so adding items never changes another item's lighting.
    const PI = Math.PI
    let seed = id

    const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296

    const range = (min, max) => min + (max - min) * rand()

    const color = (hue, lightness, saturation = 93, alpha = 1) =>
      `hsla(${hue},${saturation}%,${lightness}%,${alpha})`

    const primary = (l, s, o) => color(mainHue, l, s, o),
      accent = (l, s, o) => color(accentHue, l, s, o)

    const linear = (x, y, u, w, ...c) => {
      const gradient = ctx.createLinearGradient(x, y, u, w)
      c.forEach((e, i) => gradient.addColorStop(i / (c.length - 1), e))
      return gradient
    }

    const radialGradient = (x, y, d, ...c) => {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, d)
      c.forEach((e, i) => gradient.addColorStop(i / (c.length - 1), e))
      return gradient
    }
    const ink = '#090416',
      night = '#1a1234',
      ivory = '#fff9d6',
      white = '#fff'

    const fill = (path, c, s = null, w = 2) => {
      if (typeof path === 'string') path = new Path2D(path)
      if (c) {
        ctx.fillStyle = c
        ctx.fill(path)
      }
      if (s && w > 0) {
        ctx.strokeStyle = s
        ctx.lineWidth = w
        ctx.stroke(path)
      }
    }

    const line = (path, s, w = 1.5) => fill(path, null, s, w)

    const ellipse = (x, y, rx, ry, c, s, w = 1, rot = 0) => {
      const d = new Path2D()
      d.ellipse(x, y, rx, ry, rot, 0, PI * 2)
      fill(d, c, s, w)
    }

    const circle = (x, y, d, c, s, w) => ellipse(x, y, d, d, c, s, w)

    const group = (x, y, deg, scale, fn, sy = scale) => {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate((deg * PI) / 180)
      ctx.scale(scale, sy)
      fn()
      ctx.restore()
    }

    const mirror = (fn) => {
      fn(1)
      group(0, 0, 0, -1, () => fn(-1), 1)
    }

    const radial = (n, fn) => {
      for (let i = 0; i < n; i++) group(0, 0, (360 * i) / n, 1, () => fn(i))
    }

    const light = (x, y, d, hue = mainHue, str = 1) => {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      circle(
        x,
        y,
        d,
        radialGradient(x, y, d, color(hue, 65, 100, str), color(hue, 47, 100, str * 0.3), color(hue, 46, 100, 0)),
      )
      ctx.restore()
    }

    const glint = (x, y, d, hh = mainHue, rot = 0) =>
      group(x, y, rot, d / 10, () => {
        light(0, 0, 16, hh, 0.8)
        fill('M0 -10Q.6 -1 10 0Q1 1 0 10Q-1 .6 -10 0Q-1 -1 0 -10', white)
      })

    const metal = (x, y, u, w, c = 40) =>
      linear(
        x,
        y,
        u,
        w,
        color(c - 18, 17, 65),
        color(c - 10, 46),
        color(c + 4, 73),
        ivory,
        color(c, 54, 85),
        color(c - 22, 21, 75),
        color(c - 11, 42, 72),
        color(c + 6, 72),
        color(c, 26),
      )

    const steel = (x, y, u, w, c = 205) =>
      linear(
        x,
        y,
        u,
        w,
        color(c + 32, 16, 40),
        color(c, 73, 40),
        white,
        color(c, 65, 42),
        color(c + 30, 22, 47),
        color(c, 38, 50),
        color(c, 81, 54),
      )

    const lacquer = (x, y, u, w, c = mainHue) =>
      linear(
        x,
        y,
        u,
        w,
        color(c + 29, 12, 58),
        color(c + 15, 36),
        color(c, 68),
        color(c + 15, 40),
        color(c + 22, 15, 68),
        color(c - 5, 70),
      )

    const orb = (x, y, d, c = mainHue) => {
      circle(
        x,
        y,
        d,
        radialGradient(
          x - d * 0.28,
          y - d * 0.44,
          d * 1.5,
          white,
          color(c, 63),
          color(c + 18, 36),
          color(c + 31, 14),
          color(c, 64),
        ),
        ink,
        1.6,
      )
      circle(x, y, d * 0.92, null, color(c, 80), 0.7)
      ellipse(x - d * 0.33, y - d * 0.43, d * 0.34, d * 0.16, '#ffffffaa', null, 0, -0.55)
      light(x + d * 0.12, y + d * 0.57, d * 0.75, c, 0.65)
      glint(x - d * 0.45, y - d * 0.52, d * 0.34, c)
    }

    const gem = (x, y, sx, sy, c = mainHue) =>
      group(
        x,
        y,
        0,
        sx / 10,
        () => {
          fill('M0 -14L10 -1L7 8L0 14L-9 6L-10 -4Z', lacquer(-10, 0, 10, 0, c), ink, 1.8)
          fill(
            'M0 -14L-4 -3L-10 -4L-9 6L0 14L-3 4L2 7L5 -1L-4 -3',
            linear(0, -12, 0, 13, color(c, 81), color(c + 20, 33), color(c - 12, 69)),
          )
          fill('M0 -14L10 -1L5 -1L2 7L7 8L0 14L5 -1Z', linear(4, -14, 9, 9, white, color(c, 34), color(c, 72)))
          fill('M0 -14L-4 -3L5 -1L1 -4L-2 -4Z', color(c, 97))
          line('M0 -14L-10 -4L-9 6L0 14L7 8L10 -1L0 -14', color(c, 76), 0.6)
          glint(-4, -3, 4, c)
        },
        sy / 14,
      )

    const silk = (x, y, deg, s, c = mainHue) =>
      group(x, y, deg, s, () => {
        fill(
          'M0 0Q-8 18 10 26Q26 37 16 49Q41 31 17 24Q8 22 2 13Q10 22 29 23Q57 28 44 46Q73 21 36 18Q10 17 0 0',
          linear(0, 15, 49, 34, color(c + 22, 14), color(c, 62), color(c + 14, 30), color(c, 51), color(c, 18)),
          ink,
          1,
        )
        line('M4 18Q11 25 20 27M14 19Q42 22 44 26', color(c, 85), 1)
      })

    const wing = (x, y, deg, s, c = mainHue) =>
      group(x, y, deg, s, () => {
        for (let i = 4; i >= 0; i--)
          group(
            -3 * i,
            2 * i,
            13 * i,
            1,
            () => {
              fill(
                'M0 0 Q-2 -12 15 -19Q31 -25 36 -37Q37 -16 22 -9Q32 -11 33 -17Q33 -6 14 -6L23 -4Q10 0 0 0',
                linear(28, -34, 8, 0, white, color(c - 8, 75), color(c, 44), color(c + 19, 12)),
                ink,
                1.3,
              )
              fill('M0 0Q7 -13 17 -17T36 -37Q28 -18 19 -17Q9 -11 0 0', ivory)
            },
            1 - i * 0.1,
          )
      })

    // Use a 100-unit square with its center at (0,0) for every silhouette.
    function background() {
      ctx.setTransform(4.8, 0, 0, 4.8, 240, 240)
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      ctx.fillStyle = radialGradient(0, -4, 69, primary(51), primary(glow ? 24 : 18, 80), primary(6, 63), '#030510')
      ctx.fillRect(-51, -51, 102, 102)
      group(0, 0, angle - 35, 1, () => {
        for (let i = 0; i < 9 + glow * 3; i++)
          group(0, 0, range(-15, 15), 1, () => {
            const x = range(-65, 66),
              y = range(-40, 40)
            fill(
              'M' + x + ' ' + y + 'q-33 -40 -83 -45q53 9 65 37',
              linear(x - 50, y - 30, x, y, primary(64, 99, 0), primary(69, 92, range(0.05, 0.4))),
            )
          })
        for (let l = 0; l < 3; l++)
          group(range(-16, 16), range(-14, 14), l * 124 + range(-16, 16), range(0.74, 1.35), () => {
            const path =
              'M-62 12C-12 -65 64 -39 32 3Q47 -33 0 -20Q-28 -12 -31 2Q-10 -27 26 -14Q8 -18 -6 -9L12 -11Q-14 -9 -43 20L-25 -7Z'
            fill(path, linear(-36, 8, 12, -36, accent(62, 94, 0), primary(67, 92, glow ? 0.57 : 0.3), accent(38, 88, 0.21)))
            line(
              'M-52 3C20 -65 66 -31 33 2',
              linear(-48, 6, 38, -27, primary(65, 97, 0), primary(79, 96, 0.65), accent(69, 98, 0)),
              1,
            )
          })
        if (glow > 1) {
          for (let i = 0; i < 8; i++)
            group(0, 0, range(0, 360), range(0.65, 1.2), () =>
              fill(
                'M-6 0L0 -67L3 -37L4 3',
                linear(0, -61, 0, 3, accent(70, 99, 0), accent(76, 99, 0.3), primary(79, 99, 0)),
              ),
            )
          group(0, 0, angle, 1, () => {
            circle(
              0,
              0,
              34,
              null,
              linear(-34, -33, 24, 24, accent(77, 95, 0.06), accent(74, 88, 0.46), primary(78, 96, 0)),
              0.7,
            )
            circle(0, 0, 37, null, accent(74, 91, 0.15), 0.5)
            radial(16, () => line('M0 -35L0 -37', accent(84, 84, 0.55), 0.9))
          })
        }
      })
      light(-22, 9, 40, mainHue, 0.49)
      light(28, -20, 34, accentHue, 0.42)
      for (let i = 0; i < 60; i++)
        ellipse(
          range(-50, 50),
          range(-50, 50),
          range(0.15, 0.7),
          range(0.35, 1.9),
          primary(87, 95, range(0.12, 0.82)),
          null,
          0,
          angle,
        )
    }

    // Shared materials and ornamental motifs.
    const gold = metal(-35, -24, 24, 27),
      silver = steel(-24, -23, 21, 29),
      enamel = lacquer(-33, -26, 18, 20),
      inlay = lacquer(-37, -23, 19, 23, accentHue)

    const trim = (path, paint = gold, side = ink, w = 1.7) => fill(path, paint, side, w)

    const fan = (x, y, deg, s, c = accentHue) =>
      group(x, y, deg, s, () => {
        mirror(() => {
          trim('M0 5Q24 7 32 -24L23 -15Q19 -14 16 -18Q18 1 0 -3Z', metal(0, 0, 31, -17, c))
          line('M0 1Q20 2 28 -18', ivory, 0.9)
          trim('M5 1Q22 -5 15 -25Q11 -12 2 -14L0 2', lacquer(13, -21, 8, 0))
          line('M13 -18L9 -7L4 -6', primary(86), 1)
        })
        gem(0, -7, 8, 13, c)
      })

    const spike = (x, y, d, s, c = accentHue) =>
      group(x, y, d, s, () => {
        trim('M-10 -1Q1 -8 4 -36Q12 -8 2 3L-8 8', metal(-9, 0, 7, 0, c))
        line('M-4 0Q6 -10 4 -32', ivory, 1.15)
      })

    const flare = (x, y, s, c = mainHue) =>
      group(x, y, 0, s, () => {
        light(0, -8, 39, c, 0.9)
        trim(
          'M0 20Q-27 13 -17 -12Q-16 -4 -10 -3C-12 -28 8 -20 5 -44Q23 -26 9 -14Q18 -14 22 -25C32 -8 22 20 0 20',
          linear(0, -34, 0, 21, color(c, 87), color(c - 13, 46), color(c, 57), color(c + 19, 10)),
          color(c, 79),
          1.2,
        )
        fill(
          'M0 17Q-15 9 -12 -2L-7 4C-6 -11 6 -10 5 -25Q15 -15 7 -5Q16 -6 19 -12Q19 11 0 17',
          linear(5, -19, 0, 14, color(c + 25, 39), color(c + 21, 71), white),
        )
        glint(1, 7, 9, c + 10)
      })

    // Blades, staves and bows.

    const blade = (variant = style) => {
      const width = [8, 14, 8, 10, 12, 13, 10, 11, 11][variant]
      const bend = variant === 7 ? 15 : variant === 3 ? 7 : 0
      if (glow > 1)
        group(0, 0, 0, 1, () => {
          light(0, -19, 31, mainHue, 0.78)
          if (variant === 8 || variant === 7) silk(-4, 22, 33, 0.9)
          if (variant === 6 || variant === 4) mirror(() => spike(12, 3, 11, 0.85, mainHue))
        })
      trim('M-4 14L-3 45L-7 50L0 56L7 50L3 45L4 14Z', metal(-4, 0, 4, 0, 34))
      for (let y = 21; y < 46; y += 5) line('M-3 ' + y + 'l6 -3', night, 2.5)
      gem(0, 49, 4, 5)
      group(
        0,
        0,
        0,
        width / 10,
        () => {
          const contour = [
            'M0 -56L10 -35L8 17L-8 17L-10 -35Z',
            'M0 -55L13 -38L10 -25L7 -27L10 10L6 20L-9 20L-10 -39Z',
            'M0 -50Q17 -25 9 3L5 16L-7 16L-10 -27Z',
            'M10 -54Q-4 -31 11 20L-7 19Q-17 -19 10 -54',
            'M0 -57L11 -23L5 -28L10 16L-10 16L-6 -23L-12 -20Z',
            'M0 -57L12 -36L8 -37L10 -16L6 -21L8 18L-9 18L-8 -27L-12 -23Z',
            'M0 -57L9 -27L2 -32L10 2L5 -1L10 19L-12 18L-8 -22L-2 -15L-9 -31Z',
            'M17 -51Q-3 -37 10 16L-8 19Q-22 -27 17 -51',
            'M0 -56L10 -28L5 -31L12 -15L6 -18L12 -2L5 -4L10 16L-9 16L-8 -16L-12 -12L-8 -35Z',
          ][variant]
          trim(contour, lacquer(-11, 0, 10, 0, mainHue), ink, 3)
          const base =
            variant === 7
              ? 'M17 -51Q-15 -23 1 15L-8 18Q-22 -27 17 -51'
              : variant === 3
                ? 'M10 -54Q-7 -30 1 15L-7 18Q-17 -19 10 -54'
                : 'M0 -55L0 18L-8 16L-8 -32Z'
          ctx.save()
          ctx.clip(new Path2D(contour))
          fill(
            base,
            linear(
              0,
              -51,
              0,
              13,
              white,
              primary(65),
              glow > 1 ? primary(32) : primary(67, 43),
              primary(74),
              white,
              primary(58),
            ),
          )
          line(contour, linear(0, -53, 3, 20, white, primary(85), primary(66), white), 2.6)
          if (glow > 1)
            fill(
              'M-1 -34L5 -12L1 -15L7 15L-1 17L-3 -11L0 -8Z',
              linear(0, -30, 0, 11, accent(72), white, accent(74), accent(47)),
            )
          ctx.restore()
        },
        1,
      )
      if (variant === 1 || variant === 5 || variant === 7 || variant === 8)
        group(0, 17, 0, glow > 1 ? 0.91 : 0.62, () => fan(0, 0, 0, 1, 41))
      else {
        mirror(() => {
          trim('M0 16Q14 10 23 8L26 16L16 14L6 23L0 26', metal(13, 8, 16, 25, 41))
          if (glow > 1) spike(14, 12, 39, 0.44, mainHue)
        })
      }
      gem(0, 17, glow > 1 ? 9 : 6, glow > 1 ? 13 : 9, mainHue)
      glint(-width * 0.8 + bend * 0.5, -27, 6 + glow * 3, mainHue, 13)
    }

    const pole = () => {
      trim('M-4 -26L-2.5 48L0 55L3 48L4 -26Z', metal(-4, 0, 4, 0, 38))
      for (let y = 6; y < 42; y += 7) line('M-3 ' + y + 'l6 -4', primary(18), 2.8)
      orb(0, 44, 4, mainHue)
    }

    const hammer = () => {
      pole()
      if (style === 0) {
        trim('M-39 -5Q0 -39 42 -8Q2 -20 -37 4L-43 2Z', silver)
        trim('M-7 -28L6 -25L5 -12L-5 -6Z', gold)
      } else {
        if (style >= 3) {
          mirror(() => spike(14, -12, 19, 0.83))
          light(0, -14, 42)
        }
        trim('M-25 -27L25 -27L27 -3L19 3L10 1L6 10L-6 10L-13 1L-26 0Z', enamel)
        mirror(() => {
          trim(
            style === 1 ? 'M15 -33L34 -24L41 -1L16 5Z' : 'M16 -33L30 -31L34 -26L34 0L28 5L14 1L12 -12Z',
            style === 4 ? silver : gold,
          )
          trim('M22 -27L29 -24L30 -3L18 -6L24 -12Z', enamel, ink, 1.2)
          line('M17 -31L29 -29L32 -24', ivory, 1.5)
        })
        gem(0, -14, 14, 20, mainHue)
      }
    }

    const axe = () => {
      pole()
      const edge = () => {
        trim(
          [
            'M-3 -24Q25 -19 32 -33Q53 -12 30 19Q20 -3 0 -2Z',
            'M-1 -25Q20 -18 23 -39Q42 -30 36 -8L39 -16Q47 -2 22 18Q20 1 0 -4Z',
            'M-2 -20Q17 -14 18 -40C52 -6 30 10 4 21Q24 2 0 0Z',
            'M-17 -27Q46 -43 34 27Q24 -10 -15 -9Z',
            'M-1 -23Q9 -24 13 -37Q33 -29 34 -12L40 -19Q41 14 16 16Q27 -3 0 -3Z',
            'M0 -17Q24 -21 20 -39Q39 -32 40 -11L33 -15L35 -7Q34 9 21 21Q24 -3 0 0Z',
          ][style],
          lacquer(1, -33, 28, 10),
          ink,
          2.4,
        )
        line(
          style === 3 ? 'M-10 -26Q44 -36 34 24' : 'M21 -29Q39 -10 24 10',
          linear(24, -29, 25, 11, white, primary(65), white),
          3,
        )
        trim('M0 -19Q18 -14 20 -25Q29 -17 21 -5L19 -12L8 -6L0 -8Z', metal(7, -22, 22, -6))
        glint(28, -17, 8)
      }
      if (style === 0 || style === 3 || style === 5) {
        edge()
        spike(-2, -12, -65, 0.64, mainHue)
      } else mirror(edge)
      gem(0, -13, 10, 16, accentHue)
    }

    const spear = () => {
      pole()
      group(0, -4, 0, 1, () => {
        if (style === 2) {
          trim('M0 -50L14 -20L12 1L-13 -1L-8 -31Z', silver)
          for (let i = 0; i < 4; i++)
            line('M' + (-6 - i * 2) + ' ' + (-25 + i * 7) + 'l' + (14 + i * 3) + ' -9', primary(40), 3)
        } else {
          if (style === 3 || style === 1) mirror(() => spike(9, -4, 9, 1, mainHue))
          fan(0, 7, 0, 0.79)
          gem(0, -18, 12, 35, mainHue)
          glint(0, -22, 8)
          silk(-2, 3, 20, 0.77, accentHue)
        }
      })
    }

    const staff = () => {
      pole()
      if (style === 3) {
        flare(1, -16, 0.84, mainHue)
        trim('M-20 -24L0 -8L22 -26L12 -5L0 3L-13 -5', gold)
      }
      if ([1, 4, 6].includes(style)) mirror(() => wing(7, -12, -2, 0.68, accentHue))
      if (style === 7 || style === 8)
        group(0, -18, 0, 1, () =>
          radial(style === 7 ? 6 : 3, () => {
            spike(3, -12, 32, 0.51)
            orb(0, -26, 5, accentHue)
          }),
        )
      if (style === 0 || style === 2 || style === 5) mirror(() => spike(9, -4, 12, 1.22, mainHue))
      if (style === 5) group(0, -23, 0, 1, () => radial(6, () => gem(0, -20, 4, 10, 199)))
      if (id === 3040) group(0, -23, 0, 1, () => radial(5, () => gem(0, -19, 6, 12, mainHue)))
      if (id === 6657) {
        group(0, -20, 0, 1, () => radial(12, () => line('M0 -24V-21', ivory, 2)))
        circle(0, -20, 25, null, gold, 2)
      }
      if (style === 6 || style === 4) circle(0, -23, 21, null, metal(-21, -16, 17, -39), 4)
      fan(0, 2, 0, 0.8, 40)
      if (style === 0 || style === 2 || style === 5 || style === 6) gem(0, -22, 15, 23, mainHue)
      else orb(0, -22, style === 3 ? 11 : 16, mainHue)
      light(0, -19, 27, mainHue, 0.49)
    }

    const bow = () => {
      const wide = style === 6 ? 0.78 : 1
      line('M-6 -46L-20 0L-6 46', accent(88), 1.4)
      for (const d of [-1, 1])
        group(
          0,
          0,
          0,
          1,
          () => {
            trim('M-3 3Q3 -18 -11 -29L-5 -30L-12 -47Q4 -41 7 -28L13 -32Q23 -20 11 -1Z', lacquer(-9, -34, 11, -9), ink, 2.5)
            fill('M1 -1Q8 -25 -3 -32L0 -32L-11 -46Q10 -29 7 -12L13 -24L10 -10Z', metal(-10, -42, 13, -9))
            line('M-8 -43Q2 -35 5 -24', ivory, 1.4)
            if (style === 1 || style === 4 || style === 2) wing(8, -11, 4, 0.52, accentHue)
            if (id === 2512) spike(5, -13, 31, 0.76, mainHue)
            if (style === 5 || style === 3) spike(9, -7, 38, 0.85, accentHue)
            if (style === 0 || style === 3 || style === 4) gem(7, -22, 6, 9, accentHue)
          },
          d * wide,
        )
      const arrow = (deg, s) =>
        group(-20, 0, deg, s, () => {
          line('M-19 0L46 0', ink, 4)
          line('M-19 0L51 0', accent(81), 2)
          trim('M-24 -8L-9 -6L-1 0L-11 5L-24 7L-19 0Z', enamel)
          trim('M44 0L36 -12L63 0L35 12Z', linear(32, -9, 33, 9, white, accent(57), accent(14)))
        })
      if (style === 5 || style === 4) {
        arrow(28, 0.92)
        arrow(-28, 0.91)
      }
      arrow(0, 1)
      gem(4, 0, 10, 15, mainHue)
      glint(35, 0, 7, accentHue)
    }

    const cannon = () => {
      trim('M-11 8L-27 35L-12 42L-5 21L15 8Z', enamel)
      trim('M-15 -31L15 -31L15 12L-9 19L-17 10Z', metal(-15, 0, 15, 0))
      for (let y = 0; y < 4; y++) ellipse(0, -5 - y * 7, 15, 6, null, ink, 2)
      if (style === 2) blade(2)
      if (style === 1) mirror(() => spike(10, 4, 27, 0.95, mainHue))
      ellipse(0, -31, 19, 12, gold, ink, 2)
      ellipse(0, -32, 14, 8, radialGradient(-3, -32, 12, white, primary(39), ink), ivory, 1)
      light(0, -34, 19, mainHue)
      fan(0, 15, 0, 0.74, mainHue)
    }

    // Clothing, shields and armor.

    const boot = () => {
      if (glow >= 3) {
        light(8, -15, 42, mainHue)
        wing(11, 7, 17, 0.83, accentHue)
        silk(19, -26, -7, 0.73, accentHue)
      }
      trim(
        'M-14 -36Q3 -21 24 -34L18 -4L26 8L21 25L11 23L4 18Q-14 35 -41 35Q-35 25 -27 20Q-7 11 -7 5L-13 -7L-7 -16Z',
        lacquer(-14, -31, 24, 16),
        ink,
        2.9,
      )
      trim('M-39 35Q-16 34 1 17L13 19L23 19L21 26L8 25L3 21Q-12 35 -39 38Z', metal(-37, 35, 18, 21))
      fill(
        'M-34 25Q-8 14 -8 -1L-6 -17L4 -19Q0 6 11 12Q-14 29 -34 25',
        linear(-17, -19, -9, 20, primary(74), primary(15), primary(61), primary(38)),
      )
      trim('M-17 -42Q7 -31 28 -40L24 -24Q6 -15 -14 -23Z', style === 0 ? enamel : metal(-9, -39, 22, -22))
      line('M-16 -41Q8 -29 27 -39', ivory, 1.9)
      trim('M-23 17Q-14 22 -19 31L-42 35L-35 23Z', style ? gold : enamel)
      line('M-38 29L-25 21L-22 22', ivory, 1.35)
      if (style === 0 || style === 4 || style === 7)
        for (let y = 0; y < 3; y++) line('M-9 ' + (-16 + y * 8) + 'q16 7 28 -3', style === 0 ? primary(82) : gold, 3.5)
      if (style === 1 || style === 5 || style === 6)
        for (let y = 0; y < 3; y++)
          group(2, -17 + 8 * y, 0, 1, () => trim('M-13 -5L4 0L20 -7L17 4L1 9L-10 4Z', style === 5 ? silver : enamel))
      if (style === 3) wing(5, 5, -3, 0.91, 191)
      if (style === 6) {
        spike(11, 3, 37, 0.86, mainHue)
        trim('M-8 -20L16 -9L28 -23L17 -5L21 5L-4 0Z', silver)
        line('M-6 -15L16 -5L23 -15', ivory, 1.65)
      }
      if (style === 1 || style === 2 || style === 7) spike(12, 3, 35, 0.95, accentHue)
      if (style === 0) {
        line('M-5 -18Q-1 13 -30 22M0 -17Q7 8 -14 18', primary(81), 1)
        line('M-7 13Q3 14 4 10T0 10M-11 -26Q7 -17 21 -27', ivory, 1.4)
      }
      if (style === 2 || style === 4) {
        fan(1, 5, 0, 0.54, accentHue)
        silk(8, -31, -10, 0.64, mainHue)
      }
      if (style)
        gem(
          style === 3 ? 4 : 1,
          style === 2 ? 2 : -8,
          style === 5 ? 7 : 9,
          style === 5 ? 10 : 14,
          glow >= 3 ? accentHue : mainHue,
        )
      if (glow >= 3) gem(3, -28, 6, 9, mainHue)
      glint(-21, 21, 6, 46)
    }

    const plate = () => {
      trim('M-31 -18L-12 -39Q0 -29 12 -39L31 -18L22 32L0 42L-22 32Z', enamel)
      trim('M-22 -34Q0 -23 21 -34L0 -13Z', gold)
      for (let i = 2; i >= 0; i--)
        group(0, 6 + i * 10, 0, 1, () => {
          trim('M-25 -10L0 -4L25 -10L24 3L0 15L-24 3Z', lacquer(-22, 4, 22, -4))
          line('M-24 1L0 12L24 1', glow > 1 ? gold : primary(78), 2.6)
        })
      mirror(() => {
        if (style === 1 || style === 2 || style === 4) spike(24, -14, 16, 0.95, style === 4 ? mainHue : accentHue)
        if (style === 2 || style === 3) spike(29, -8, 56, 0.7, mainHue)
        trim(
          'M13 -26Q29 -39 37 -23L45 -8L34 -10L39 0L26 -5L24 9L12 -4Z',
          style === 4 || style === 3 ? gold : lacquer(24, -36, 36, -3),
        )
        line('M15 -25Q32 -37 39 -16', ivory, 1.5)
        trim('M0 -17L16 -31L27 -14L22 4L0 17Z', style === 0 || style === 2 ? silver : enamel)
        trim('M0 6Q19 4 23 -19L16 -15L27 -24L27 -4L24 -9Q24 4 0 18Z', style === 0 ? enamel : gold, ink, 1)
        if (style === 1 || style === 4) trim('M0 4Q17 -2 10 -17L16 -9L21 -16Q16 4 1 8Z', gold, ink, 1)
      })
      if (style === 3) group(0, -7, 0, 0.87, () => radial(8, () => spike(0, -5, 27, 0.63, accentHue)))
      if (style === 4) fan(0, 7, 0, 0.69, accentHue)
      if (id === 6664) {
        flare(0, -10, 0.86, 23)
      }
      if (id === 2501) {
        mirror(() => {
          spike(20, 0, 7, 0.74, mainHue)
          trim('M0 13L9 9L17 4L15 13L7 18L0 26', gold)
          line('M8 10L14 7L13 11', ivory, 1.15)
        })
      }
      if (style === 3) orb(0, -6, 13, mainHue)
      else gem(0, -1, 10, 19, style === 1 ? accentHue : mainHue)
      glint(-27, -30, 9, accentHue)
    }

    const tunic = () => {
      trim(
        'M-32 -31L-16 -38Q-1 -21 15 -38L32 -32L44 -9L26 -1L21 -10L25 33L-1 40L-26 32L-21 -9L-29 1L-44 -10Z',
        style === 1 ? silver : enamel,
      )
      for (let y = 0; y < 5; y++)
        for (let x = 0; x < 4; x++)
          group(-15 + x * 10, -13 + y * 10, 0, 1, () =>
            trim(
              style === 1 ? 'M-5 -6L5 -6L5 2L0 6L-5 1Z' : 'M-5 -6L5 2L0 6L-6 0Z',
              style === 1 ? steel(-3, -7, 5, 9) : lacquer(-7, -4, 6, 6),
              ink,
              0.6,
            ),
          )
      trim('M-22 -34L-15 -40L0 -27L16 -39L22 -35L0 -15Z', style === 1 ? gold : silver)
      if (style === 2)
        mirror(() => {
          spike(25, -11, 12, 0.95, mainHue)
          spike(31, -8, 48, 0.6, accentHue)
          spike(15, 11, 16, 0.77, mainHue)
        })
    }

    const cape = () => {
      trim(
        'M-38 17Q-18 8 -21 -14Q-16 -45 8 -43Q29 -39 23 -16Q30 -10 29 1Q32 19 46 24L33 23L37 38Q3 19 -27 41L-21 28L-42 29Z',
        lacquer(-28, 28, 26, -17),
      )
      trim('M-19 -8Q-5 -23 1 -34L20 -9L2 -3Z', linear(1, -35, 0, -7, primary(38), ink))
      line('M-21 -10Q-1 -19 1 -37Q8 -22 23 -15', gold, 3)
      for (let i = -2; i <= 2; i++)
        group(i * 5, -4, -17 * i, 0.81, () => {
          fill(
            'M0 1Q6 19 -9 45Q-4 28 -9 18Q1 20 0 1',
            linear(0, 8, 0, 40, primary(83), primary(37), primary(23), accent(62)),
          )
        })
      mirror(() => {
        line('M0 1Q17 8 25 -8', style ? gold : primary(84), 4)
        if (style === 2) spike(16, 2, 41, 0.8, accentHue)
        if (style === 3) wing(12, 1, 12, 0.59, accentHue)
      })
      gem(0, 2, 8, 12, accentHue)
    }

    const shield = () => {
      if (style === 2 || style === 3) mirror(() => wing(8, 6, -7, 0.83, mainHue))
      const path = [
        'M0 -42L35 -24L30 10L0 43L-30 10L-35 -24Z',
        'M0 -42L37 -20L37 7L0 43L-37 7L-37 -20Z',
        'M0 -40L12 -28L31 -34L30 -6L36 -15L28 14L0 43L-28 14L-36 -15L-30 -6L-31 -34L-12 -28Z',
        'M0 -44L27 -27L22 14L0 46L-22 14L-27 -27Z',
        'M0 -39Q21 -37 35 -27Q37 23 0 43Q-37 22 -35 -27Q-21 -37 0 -39',
      ][style]
      trim(path, style === 1 ? silver : gold)
      group(0, 0, 0, 0.8, () => trim(path, enamel, ivory, 1.2))
      if (style === 0) {
        for (let x = -2; x <= 2; x++) line('M' + x * 8 + ' -16v30', primary(20), 1.5)
        circle(0, 0, 22, null, gold, 6)
        orb(0, 0, 12, 40)
      }
      if (style === 1) group(0, 0, 0, 0.65, () => radial(6, () => gem(0, -21, 7, 21, mainHue)))
      if (style >= 2) {
        mirror(() => {
          trim('M1 24Q8 12 8 -6L17 6L23 -19L6 -14L0 -26', style === 2 ? silver : gold)
          line('M3 18L10 -12L17 -8L21 -14', ivory, 1)
        })
        gem(0, -3, 11, 21, mainHue)
      }
      glint(-23, -23, 8)
    }

    const helm = () => {
      trim(
        'M-28 30Q-23 18 -29 -10Q-27 -34 -5 -38Q27 -44 30 -13Q22 7 34 27L17 16L7 41L-15 31L-20 13Z',
        style ? enamel : silver,
      )
      trim('M-21 -11L1 -6L23 -13L11 16L0 31L-12 14Z', ink)
      mirror(() => {
        if (style === 2) wing(16, -9, 8, 0.72, mainHue)
        if (style === 1 || style === 3) spike(21, -12, 19, 1.06, accentHue)
        trim('M0 -7L25 -22L32 -12L15 -11L5 -3L1 14Z', gold)
        fill('M3 -2L18 -9L13 -2L4 2Z', primary(86))
        light(10, -3, 12, mainHue, 0.78)
        trim('M6 14L24 -6L33 30L19 17L8 37Z', style === 1 ? gold : enamel)
      })
      gem(0, -16, 7, 15, accentHue)
    }

    const mask = () => {
      if (style === 2) flare(0, -9, 0.94, mainHue)
      mirror(() => {
        if (style === 1) wing(14, -6, 7, 0.73, mainHue)
        else spike(16, -10, 27, 1.14, mainHue)
        trim('M1 -25Q12 -29 31 -23L27 5L20 14L8 36L0 41L-2 19Z', style === 0 ? silver : enamel)
        trim('M0 -5Q15 -20 37 -18L29 -13L28 0L11 12L2 8Z', ink, gold, 2)
        fill('M3 0L24 -8Q15 10 3 4Z', accent(78))
        light(15, -1, 18, accentHue)
        trim('M4 14L10 18L24 8L14 30L13 22L4 21Z', gold)
      })
      if (style === 3) orb(0, -12, 14, mainHue)
      else gem(0, -16, 6, 11, accentHue)
      glint(14, -4, 7, accentHue)
    }

    const guard = () => {
      trim('M-24 -28L23 -34L18 26L-17 35Z', enamel)
      for (const y of [-22, 24]) ellipse(0, y, 24, 10, ink, gold, 5, -0.24)
      for (let i = -1; i <= 1; i++) group(i * 14, 0, 0, 1, () => trim('M-5 -18L5 -20L6 22L-6 26Z', i === 0 ? gold : enamel))
      if (style === 3) mirror(() => spike(15, 13, 29, 1.18, mainHue))
      fan(0, 12, 0, 0.75, accentHue)
      gem(0, 1, 9, 15, mainHue)
      if (style === 1) line('M-9 -28L5 -16L-6 -2L1 1L-4 6L15 10L6 24', ink, 3)
    }

    const fist = () => {
      trim('M-17 35L-23 0L21 -4L23 36Z', enamel)
      trim('M-24 -13L30 -16L27 13L13 24L-17 20L-31 2Z', silver)
      for (let i = 0; i < 4; i++)
        group(-21 + i * 14, -15 + (i - 1) ** 2 * 2, -10, 0.97, () => {
          trim('M-7 9L-7 -9L-3 -17L8 -15L11 -3L8 13L-1 16Z', lacquer(-8, -4, 11, 0))
          line('M-5 -7L-1 -14L6 -13', ivory, 1.5)
          if (style) spike(0, -7, 8, 0.52, accentHue)
        })
      trim('M-32 -8Q-31 -15 -22 -11L-9 0L-16 17L-26 16L-34 4Z', enamel)
      fan(1, 32, 0, 0.82, accentHue)
    }

    const belt = () => {
      trim('M-43 -25Q0 -6 44 -22L39 8Q0 29 -43 5Z', enamel)
      for (let i = 0; i < 3; i++) line('M-42 ' + (-21 + i * 11) + 'q40 20 84 0', i === 1 ? ink : gold, i === 1 ? 3 : 2)
      for (const x of [-36, -27, 27, 36]) orb(x, -1, 3, 40)
      if (style === 1 || style === 3) silk(-19, 1, -8, 0.75, mainHue)
      if (style === 2 || style === 3) mirror(() => wing(12, 2, 19, 0.62, mainHue))
      trim('M-20 -16L0 -27L20 -16L18 14L0 26L-18 15Z', gold)
      if (style) gem(0, 0, 14, 21, mainHue)
      else orb(0, -1, 14, accentHue)
    }

    // Consumables, jewelry and magical objects.

    const vial = () => {
      if (style === 1) {
        circle(0, -18, 17, enamel, ink, 2)
        orb(0, -17, 15, mainHue)
      }
      trim(
        style === 1
          ? 'M-8 -6C-50 10 -22 41 3 40C23 37 48 8 8 -6Z'
          : style === 3 || style === 0
            ? 'M-9 -24L-9 -8L-27 2L-22 31L-6 38L13 36L27 19L27 2L9 -8L9 -24Z'
            : 'M-9 -30L-9 -9C-46 7 -22 40 0 39C26 41 44 6 10 -8L10 -25Z',
        linear(-25, -3, 27, 18, primary(59), primary(82), primary(32), primary(13), primary(70)),
        ink,
        3,
      )
      trim('M-9 -42L11 -42L9 -25L-9 -24Z', metal(-10, -41, 9, -22, 28))
      if (style === 1) line('M-16 -4Q-4 -1 14 -4', gold, 4)
      ellipse(0, style === 1 ? -31 : -26, 15, 7, metal(-14, 0, 14, 0), ink, 2)
      line('M-14 3Q-22 8 -16 20', white, 3.4)
      fill(
        'M-20 14Q-11 5 0 11T22 8Q20 37 0 35Q-18 33 -20 14',
        radialGradient(0, 32, 33, primary(84), primary(47), primary(25)),
      )
      light(0, 19, 23, mainHue, 0.85)
      if (style > 1) {
        fan(0, 12, 0, 0.82, accentHue)
        gem(0, 8, 10, 16, mainHue)
      }
      if (style === 1 || style === 5) silk(6, -22, -14, 0.83, accentHue)
      if (style === 3) mirror(() => spike(14, -6, 25, 0.71, mainHue))
      if (style === 4) {
        silk(6, -22, -14, 0.77, mainHue)
        mirror(() => spike(14, 16, 44, 0.76, accentHue))
      }
      glint(-13, 3, 7)
    }

    const book = () => {
      trim('M-31 -30L18 -39L33 -28L33 29L-18 42L-31 35Z', enamel)
      trim('M-29 24L19 11L32 17L30 28L-15 39L-28 34Z', linear(0, 21, 0, 39, '#5b3118', '#ffedaf', '#c07d3f', ivory))
      trim('M-31 -32L21 -43L27 14L-26 28Z', enamel)
      trim('M-31 -33L-21 -35L-16 25L-27 30Z', style === 0 ? gold : inlay)
      line('M-16 -31L17 -38L22 10L-12 19Z', gold, 1.8)
      for (const y of [-25, -13, 15]) line('M-30 ' + y + 'l11 -3', gold, 4)
      group(3, -10, -12, 0.65, () => {
        if (style === 0) {
          for (let i = 0; i < 4; i++) line('M-15 ' + (-21 + i * 10) + 'h' + (i === 3 ? 16 : 32), ivory, 3)
          return
        }
        if (style === 1 || style === 4) circle(0, 0, 21, null, gold, 5)
        if (style === 4) radial(6, () => gem(0, -19, 3, 7, accentHue))
        if (style === 2 || style === 3) fan(0, 14, 0, 0.98, accentHue)
        if (style === 1 || style === 2) gem(0, 0, 13, 27, accentHue)
        else orb(0, 0, 15, accentHue)
      })
      glint(-16, -31, 6, accentHue)
    }

    const scroll = () => {
      trim(
        'M-27 -31L31 -31L24 12L27 30L-24 30L-30 8Z',
        linear(0, -34, 0, 32, '#6c3221', '#fff3c0', '#efcb8e', '#9f4835', ivory),
      )
      for (const y of [-29, 29])
        group(0, y, 0, 1, () => {
          trim('M-37 -6H37V6H-37Z', linear(0, -6, 0, 6, primary(28), primary(74), primary(18)))
          for (const x of [-32, 32]) orb(x, 0, 6, 39)
        })
      for (let i = 0; i < 4; i++) line('M' + (-15 + i * 9) + ' -14v' + (i === 3 ? 14 : 25), primary(31), 2.3)
      gem(9, 9, 10, 13, accentHue)
    }

    const chest = () => {
      trim('M-35 -9Q-34 -35 -16 -35L25 -29Q34 -27 35 -11L32 31L-30 31Z', enamel)
      trim('M-34 -22Q-33 -36 -18 -36L22 -34L30 -29Q15 -25 15 -11L-35 -12Z', inlay)
      trim('M-30 29L14 23L16 -8L35 -12L31 25L14 34Z', enamel)
      line('M-28 -10L-26 24L14 25L17 -10M34 -10L15 -8L-33 -10', gold, 6)
      line('M-34 -7L13 -6L34 -9', ivory, 1.4)
      if (style) fan(-6, 4, 0, 0.81, mainHue)
      gem(-6, -2, 11, 17, accentHue)
    }

    const hourglass = () => {
      mirror(() => trim('M-26 -29L-22 -33L-22 31L-27 33Z', gold))
      for (const d of [-1, 1])
        group(
          0,
          0,
          0,
          1,
          () => {
            trim(
              'M-20 -29Q-20 -13 0 3Q19 -11 20 -29Z',
              linear(-15, 0, 20, 0, accent(50), accent(84), accent(22), ink, accent(54)),
            )
            trim('M-18 -20Q0 -15 18 -20L0 1Z', gold)
            trim('M-28 -35L0 -43L28 -35L27 -26L-27 -26Z', metal(-22, -36, 25, -25))
            line('M-23 -34H22', ivory, 1.8)
          },
          d,
        )
      light(0, 0, 29, mainHue)
      glint(0, 0, 15)
    }

    const hat = () => {
      trim('M-40 6Q-2 -26 43 9Q37 35 13 27L-4 34L-30 22Z', enamel)
      trim('M-27 2Q-12 -40 17 -42L32 -28L16 -32Q2 -30 27 3L4 15Z', inlay)
      fan(0, 20, 0, 1.11, mainHue)
    }

    const crown = () => {
      mirror(() => {
        if (style === 2) wing(8, -3, 5, 0.93, accentHue)
        trim('M0 21Q28 14 38 -22L19 -10L13 -30L0 -14', gold)
        trim('M0 10L17 0L15 -10L24 -5L13 9L0 16', enamel)
        line('M3 24Q28 14 37 -7', ivory, 1.7)
        orb(35, -21, 5, accentHue)
      })
      gem(0, -6, 12, 24, mainHue)
      orb(0, 25, 8, accentHue)
    }

    const charm = () => {
      line('M-19 -50Q-26 -21 0 -14Q22 -26 17 -51', gold, 5)
      if (style === 2 || style === 3) mirror(() => wing(8, 4, 3, 0.77, accentHue))
      if (id === 3114) {
        orb(0, -23, 14, 35)
        fan(0, 26, 0, 1.13, 35)
        return
      }
      trim('M0 -31L12 -14L25 1L11 22L0 38L-19 12L-23 -2Z', gold)
      if (style === 1) orb(0, -2, 15, mainHue)
      else gem(0, 0, 15, 25, mainHue)
      orb(0, -27, 5, accentHue)
      if (style === 0 || style === 3) silk(1, 31, -22, 0.69, accentHue)
    }

    const lens = () => {
      if (style !== 2) {
        pole()
        light(-3, -13, 38, mainHue)
      }
      group(0, style === 2 ? 0 : -12, 0, style === 2 ? 1.21 : 1, () => {
        circle(0, 0, 31, gold, ink, 2)
        circle(0, 0, 26, radialGradient(-9, -7, 40, white, primary(65), primary(35), primary(14), accent(56)), ink, 2)
        group(0, 0, angle, 0.78, () => radial(8, () => gem(0, -36, 3, 5, accentHue)))
        ellipse(-6, -9, 19, 5, '#ffffffaa', null, 0, -0.51)
        line('M-17 17Q8 31 22 -2', primary(85), 1.6)
        glint(-16, -21, 11, accentHue)
        if (style === 0) orb(0, 0, 12, accentHue)
        if (style === 1) radial(6, () => line('M0 -24V-17', ivory, 1.5))
      })
    }

    const ring = () => {
      if (style === 0) {
        ellipse(0, 7, 36, 26, ink, gold, 12, -0.25)
        ellipse(0, 7, 32, 22, null, ivory, 2, -0.25)
        gem(0, -18, 19, 22, mainHue)
        return
      }
      const crescent = (c, d) => {
        trim(
          'M1 -41Q49 -35 35 11L26 25L33 3Q32 -18 11 -22L19 -25Q9 -30 -14 -24L-23 -18Q-19 -31 1 -41Z',
          lacquer(-5, -38, 31, 9, c),
        )
        line('M-19 -24Q-1 -44 19 -31Q44 -17 31 13', color(c, 88), 2)
        gem(8, -31, 7, 10, d)
        glint(13, -30, 9, d)
      }
      crescent(mainHue, accentHue)
      group(0, 0, 180, 1, () => crescent(accentHue, mainHue))
      if (id === 2510) {
        orb(-9, -6, 14, mainHue)
        orb(9, 7, 12, accentHue)
      } else if (style === 1 || style === 2) orb(0, 0, 15, mainHue)
      if (style === 3 || style === 4) gem(0, 0, 12, 22, accentHue)
    }

    const eye = () => {
      pole()
      if (style === 1) spike(0, -18, 0, 0.72)
      if (style === 0 || style === 3) mirror(() => spike(20, -4, 21, 0.98))
      trim('M-39 -10Q-6 -49 37 -13Q2 23 -39 -10Z', gold)
      trim('M-32 -9Q0 -36 31 -12Q3 10 -32 -9Z', ink)
      orb(0, -12, 17, mainHue)
      ellipse(1, -11, 4, 12, ink)
      fan(0, 25, 0, 0.57, accentHue)
      glint(-5, -19, 9)
    }

    const flute = () => {
      for (let i = -2; i < 3; i++)
        group(i * 12, 0, 0, 0.96, () => {
          let y = -44 + Math.abs(i) * 8
          trim('M-5 24L-5 ' + y + 'h12V24Z', metal(-6, 0, 7, 0))
          ellipse(1, y, 6, 3, night, ivory, 1)
          for (let n = 0; n < 3; n++) circle(1, y + 8 + n * 8, 2, ink)
        })
      line('M-31 5H30M-29 15H29', inlay, 7)
      fan(0, 26, 0, 1, mainHue)
    }

    const urn = () => {
      mirror(() => {
        ellipse(23, -5, 14, 10, null, gold, 6)
        spike(23, -9, 32, 0.68, mainHue)
      })
      trim('M-24 -10Q-37 11 -10 22L-19 34H19L10 22Q35 10 24 -10Z', enamel)
      flare(0, -15, 0.77, mainHue)
      ellipse(0, -10, 32, 7, null, gold, 6)
      fan(0, 22, 0, 0.92, accentHue)
      gem(0, 9, 10, 14, mainHue)
    }

    const banner = () => {
      trim('M-22 -28H21L28 42L0 26L-30 39Z', enamel)
      line('M-37 -26H38', ink, 10)
      line('M-37 -26H38', gold, 6)
      mirror(() => {
        wing(10, -22, 14, 0.56, accentHue)
        orb(34, -26, 5, 41)
      })
      gem(0, -26, 8, 17, accentHue)
      if (style === 1) {
        ellipse(0, 0, 20, 14, gold, ink, 2)
        orb(0, 0, 13, mainHue)
        ellipse(0, 0, 3, 9, ink)
        glint(-6, -6, 6)
      } else if (style === 3) {
        mirror(() => spike(11, 14, 22, 0.93, accentHue))
        gem(0, 0, 13, 25, mainHue)
      } else fan(0, 16, 0, 0.72, mainHue)
    }

    const crystal = () => {
      if (style === 2 || style === 3) mirror(() => gem(21, 2, 14, 27, accentHue))
      if (id === 1028) {
        gem(12, 4, 18, 34, mainHue)
        gem(-12, -2, 22, 35, mainHue)
        light(5, 4, 19, mainHue, 0.4)
        return
      }
      gem(0, 0, style === 1 ? 32 : 27, 41, mainHue)
      if (style > 1) fan(0, 29, 0, 0.87, accentHue)
      light(0, 15, 22, mainHue, 0.6)
    }

    const drop = () => {
      if (style === 1) mirror(() => spike(13, 22, 25, 1.21, accentHue))
      if (id === 8010) {
        circle(0, 3, 37, null, gold, 2)
        group(0, 3, 0, 1, () => radial(9, () => gem(0, -36, 3, 7, accentHue)))
      }
      if (style === 2) group(0, 2, 0, 1, () => radial(5, () => spike(4, -18, 49, 0.92, accentHue)))
      trim(
        'M0 -44C-3 -20 -33 -10 -27 17C-20 49 21 43 27 13C32 -8 7 -19 0 -44',
        radialGradient(-7, 2, 43, white, primary(61), primary(26), primary(73)),
        primary(87),
        1.6,
      )
      fill('M-15 19Q-27 4 -6 -14Q-21 11 -8 12Z', white)
      light(6, 20, 22, mainHue)
      glint(-8, -6, 9, accentHue)
    }

    const heart = () => {
      if (style) group(0, 0, 0, 1, () => radial(8, () => spike(0, -14, 23, 0.94, mainHue)))
      trim('M0 -19C-18 -48 -45 -27 -37 -5Q-31 19 0 39Q34 18 38 -3C43 -32 18 -43 0 -19Z', gold)
      trim('M0 -12L-15 -25L-30 -17L-26 5L1 30L24 7L29 -16L15 -25Z', enamel)
      fill('M-28 -15L-15 -23L0 -11L-10 1L-15 -15Z', primary(85))
      fill('M-10 1L0 -11L15 -24L22 -8L0 30L9 -6Z', primary(26))
      light(0, 13, 20, mainHue)
      glint(-18, -19, 10)
    }

    const spirit = () => {
      light(0, -7, 43, mainHue)
      if (style === 3) {
        drop()
        return
      }
      trim(
        [
          'M-16 35Q-44 15 -26 -21L-24 -8Q-10 -40 4 -44L1 -27Q16 -31 14 -38Q27 -22 23 -9L33 -15Q42 25 11 35Z',
          'M-7 34Q-42 18 -27 -31L-8 -15L-1 -44L8 -20L29 -31Q20 -19 31 -1Q40 35 -7 34Z',
          'M-13 35Q-42 19 -27 -16Q-7 -13 -15 -37Q3 -34 10 -16L24 -39Q46 11 16 32Z',
        ][style],
        radialGradient(-6, -6, 48, primary(71), primary(43), primary(16), accent(42)),
        primary(81),
        1.8,
      )
      mirror(() => {
        if (style === 2) fill('M8 4Q13 -17 25 -14Q8 0 13 9Z', primary(87))
        else trim('M3 -6L20 -21L20 -3L24 11L2 22Z', primary(18, 83, 0.67), primary(71), 1)
        fill('M3 2L17 -4L12 4L7 6Z', white)
        light(11, 3, 11, accentHue)
      })
      fill(
        'M-30 8Q-7 38 19 14Q-1 25 -21 14Q5 28 34 -6Q28 33 0 35Q-24 33 -30 8',
        linear(0, 3, 0, 35, accent(73), white, primary(57), primary(12)),
      )
      glint(-8, -19, 7, accentHue)
    }

    const stars = () => {
      if (style === 2) {
        fill('M14 -47L-30 5H-6L-26 47L36 -12H10L28 -47Z', gold, primary(81), 2)
        light(0, 0, 42, mainHue)
      } else {
        radial(style === 1 ? 3 : 6, () => spike(7, -8, 39, 0.91, mainHue))
        orb(0, 0, 16, accentHue)
      }
      glint(1, 0, 24, mainHue)
    }

    const pearl = () => {
      if (style === 2 || style === 3 || style === 4 || style === 5)
        group(0, 0, 0, 1, () => radial(style + 1, () => spike(3, -15, 49, 0.98, accentHue)))
      orb(0, 0, style === 0 ? 31 : 26, mainHue)
      if (id === 3916) mirror(() => spike(16, -1, 22, 0.92, accentHue))
      if (style === 0 || style === 4)
        ellipse(0, 0, 44, 12, null, linear(-38, 0, 41, 0, primary(54, 84, 0.3), white, accent(84, 97, 0.4)), 3, -0.67)
      if (style === 1 || style === 5) fan(0, 28, 0, 1.14, accentHue)
      glint(-10, -14, 11, accentHue)
    }

    const seal = () => {
      circle(0, 0, 36, gold, ink, 2)
      circle(0, 0, 29, enamel, ink, 2)
      group(0, 0, 0, 1, () =>
        radial(style === 2 ? 8 : 4, () => {
          gem(0, -24, 5, 13, mainHue)
          line('M12 -21L17 -26', ivory, 1.6)
        }),
      )
      if (style === 2) {
        gem(0, 0, 9, 29, accentHue)
        orb(0, 0, 6, mainHue)
      } else orb(0, 0, 14, accentHue)
    }

    const dual = () => {
      group(-7, 1, -41, 0.77, () => blade(style === 0 ? 3 : style === 1 ? 5 : 7))
      const firstHue = mainHue
      mainHue = accentHue
      accentHue = firstHue
      group(7, 0, 41, -0.8, () => blade(style === 0 ? 3 : style === 1 ? 5 : 7), 0.8)
      accentHue = mainHue
      mainHue = firstHue
    }

    const triad = () => {
      radial(3, () => {
        gem(0, -25, 14, 22, mainHue)
        spike(9, -14, 61, 0.78, accentHue)
      })
      orb(0, 0, 14, accentHue)
    }

    const wings = () => {
      mirror(() => wing(6, 4, 2, 1.12, mainHue))
      gem(0, 0, 14, 29, accentHue)
      fan(0, 26, 0, 1, mainHue)
    }

    const flame = () => {
      flare(0, 10, 1.22, mainHue)
      if (style !== 1) fan(0, 31, 0, 0.86, accentHue)
      else gem(0, 9, 12, 20, accentHue)
    }

    // Distinctive quest, vision and support items.

    const drum = () => {
      trim('M-27 -24L27 -24Q40 0 27 25L-27 25Q-39 1 -27 -24Z', inlay)
      ellipse(0, 23, 30, 12, gold, ink, 2)
      ellipse(0, 15, 31, 12, inlay, ink, 2)
      for (let i = -2; i <= 2; i++) orb(12 * i, 16 - i * i * 2, 3, mainHue)
      ellipse(0, -17, 33, 18, gold, ink, 2)
      ellipse(0, -20, 32, 18, linear(-12, -36, 10, -2, ivory, primary(61), primary(36)), ink, 2)
      ellipse(0, -20, 25, 13, null, accent(26), 2)
      ellipse(0, -20, 17, 8, inlay)
      for (let i = 0; i < 2; i++)
        group(i ? 29 : -27, 25, i ? -22 : 22, 1, () => {
          trim('M-2 11L-3 -35L2 -35L2 11Z', gold)
          orb(0, -36, 7, accentHue)
        })
      glint(-16, -33, 6)
    }

    const lamp = () => {
      fan(0, -14, 180, 0.65, accentHue)
      trim('M-22 -17H22L19 18L0 29L-18 19Z', radialGradient(0, -1, 24, white, primary(57), primary(12)))
      for (let x = -1; x <= 1; x++) line('M' + x * 12 + ' -16v32', gold, 2)
      trim('M-32 -12L-18 -21L0 -38L19 -21L32 -12L18 -16L0 -12L-18 -16Z', gold)
      trim('M-25 11L0 18L25 11L16 24L0 27L-17 24Z', gold)
      gem(0, -28, 7, 13, mainHue)
      light(1, 3, 24, mainHue, 0.72)
      glint(0, -2, 12)
      orb(0, 32, 7, accentHue)
      if (style === 3) mirror(() => wing(11, 8, 29, 0.74, mainHue))
    }

    const bomb = () => {
      line('M-11 -12Q-4 -40 11 -35T22 -42', gold, 5)
      flare(21, -27, 0.5, 35)
      orb(0, 7, 33, mainHue)
      ellipse(0, 8, 34, 13, null, gold, 6, -0.23)
      ellipse(0, 8, 17, 33, null, gold, 5, 0.25)
      gem(1, 7, 16, 22, accentHue)
    }

    const veil = () => {
      trim('M-26 -26H26L34 17L12 34L-3 41L-33 17Z', enamel)
      for (let n = -2; n <= 2; n++) line('M' + n * 10 + ' -18q-8 32 3 42', primary(74, 71, 0.58), 2)
      mirror(() => {
        wing(2, -9, 17, 0.84, mainHue)
        line('M-1 -8Q12 19 30 11', ivory, 1.5)
      })
      gem(0, -8, 12, 19, accentHue)
      glint(-18, -24, 6)
    }

    const pair = () => {
      ellipse(-11, -5, 21, 31, null, ink, 10, -0.62)
      ellipse(-11, -5, 21, 31, null, gold, 7, -0.62)
      ellipse(11, 4, 23, 27, null, ink, 10, 0.72)
      ellipse(11, 4, 23, 27, null, enamel, 7, 0.72)
      gem(14, 18, 15, 20, mainHue)
      orb(-16, -22, 12, accentHue)
      glint(3, -17, 7)
    }

    const lotus = () => {
      for (let i = -3; i <= 3; i++)
        group(0, 21, i * 26, 1, () => {
          trim(
            'M0 8Q-25 -16 0 -47Q24 -18 0 8Z',
            linear(-14, -41, 4, 2, i % 2 ? accent(82) : primary(83), i % 2 ? accent(24) : primary(46), primary(18)),
          )
          line('M-7 -24Q-5 -39 0 -45', ivory, 1.8)
        })
      gem(0, 6, 10, 18, accentHue)
      light(0, 5, 24, mainHue)
    }

    const bell = () => {
      ellipse(0, -26, 10, 15, null, gold, 6)
      trim('M-32 22Q-19 9 -20 -8Q0 -35 19 -8Q17 8 32 22Z', enamel)
      ellipse(0, 21, 32, 12, ink, gold, 5)
      orb(0, 25, 10, mainHue)
      fan(0, 13, 0, 0.71, accentHue)
      gem(0, -2, 9, 14, mainHue)
      glint(-20, 21, 6, accentHue)
    }

    const boat = () => {
      trim('M-42 0Q-20 13 34 -1L44 -18L35 21L-9 32L-27 22Z', enamel)
      line('M-35 4Q8 19 41 -7L30 14L-11 24', gold, 5)
      wing(1, 5, -65, 1, mainHue)
      gem(26, -1, 10, 16, accentHue)
      glint(-10, 16, 8)
    }

    const quiver = () => {
      for (let i = -1; i <= 1; i++)
        group(i * 10, -28 + 4 * i * i, i * 18, 1, () => {
          line('M0 36V-12', gold, 6)
          trim('M0 5L-8 -1L-9 -16L0 -11L8 -16L8 -2Z', enamel)
          line('M0 4V-12', ivory, 1.7)
        })
      trim('M-22 -9L21 -9L16 37L-16 37Z', inlay)
      ellipse(0, -9, 23, 6, gold, ink, 2)
      fan(0, 24, 0, 0.79, mainHue)
      gem(0, 14, 8, 12, mainHue)
    }

    // Paint the silhouette over the aura and finish with sparks and a vignette.
    const shapes = {
      drum,
      lamp,
      bomb,
      veil,
      pair,
      lotus,
      bell,
      boat,
      quiver,
      blade,
      bow,
      axe,
      hammer,
      staff,
      spear,
      boot,
      plate,
      tunic,
      cape,
      shield,
      helm,
      mask,
      guard,
      fist,
      belt,
      vial,
      book,
      scroll,
      chest,
      hourglass,
      hat,
      crown,
      charm,
      lens,
      ring,
      eye,
      flute,
      urn,
      banner,
      crystal,
      drop,
      heart,
      spirit,
      stars,
      orb: pearl,
      seal,
      dual,
      triad,
      wings,
      flame,
      cannon,
    }
    if (!shapes[type]) throw Error(type)
    background()
    group(0, 0, angle, 1, shapes[type])
    for (let n = 0; n < 2 + glow; n++)
      group(0, 0, rand() * 360, 1, () => glint(0, -range(31, 54), range(1.7, 4.8), accentHue, angle))
    if (glow > 1) light(19, 23, 23, mainHue, 0.27)
    ctx.fillStyle = radialGradient(0, 0, 70, '#00000000', '#04010b00', '#02001482')
    ctx.fillRect(-50, -50, 100, 100)
  }
}

const items = catalog.map(({ id, name }) => {
  if (!recipes[id]) throw new Error('Missing icon for ' + id + ' ' + name)
  return [id, recipes[id]]
})
const writeImage = (path, url) => writeFile(path, Buffer.from(url.split(',')[1], 'base64'))
const browser = await launchBrowser()
try {
  const page = await browser.newPage()
  const { rasters, preview, miniPreview } = await page.evaluate(render, items)
  await mkdir('work/shop', { recursive: true })
  await writeImage('work/shop/icons-preview.png', preview)
  await writeImage('work/shop/icons-small.png', miniPreview)
  if (process.argv.includes('--save')) {
    for (const [id, data] of Object.entries(rasters)) await writeImage('public/art/i' + id + '.webp', data)
  }
  console.log('Rendered', items.length, 'item icons')
} finally {
  await browser.close()
}
