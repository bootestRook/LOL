import { heroes, starLimit } from '../shared/data.js'
import { structure } from '../shared/aim.js'

const ink = '#071219'
const gold = '#ebcf8e'
const monsterHeight = { small: 1.6, red: 2.3, blue: 2.3, dragon: 3.85, titan: 3.85 }
const height = (kind, type) => {
  if (kind === 'keg') return 1.57
  if (kind === 'monster') return monsterHeight[type]
  if (kind === 'minion') return type === 'super' ? 2.24 : 1.57
  if (kind === 'tower') return 5.6
  if (kind === 'inhibitor') return 3.6
  if (kind === 'core') return 6.6
  return type === 2 ? 2.98 : 2.77
}
const clamp = (x, a, b) => Math.max(a, Math.min(x, b))
const font = 'px Arial, "Microsoft YaHei", "PingFang SC", sans-serif'
const shifts = [0, -17, 17]
const noShift = [0]

function caption(ctx, text, x, y, size, color, limit, italic = false) {
  ctx.font = (italic ? 'italic 900 ' : 'bold ') + Math.round(size) + font
  ctx.lineWidth = Math.max(2.4, size * 0.2)
  ctx.strokeStyle = '#071323ed'
  ctx.strokeText(text, x, y, limit)
  ctx.fillStyle = color
  ctx.fillText(text, x, y, limit)
}

function coin(ctx, x, y, r) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, 2 * Math.PI)
  ctx.lineWidth = 2.5
  ctx.strokeStyle = '#321e0b'
  ctx.stroke()
  ctx.fillStyle = '#f7ae32'
  ctx.fill()
  ctx.lineWidth = 1.2
  ctx.strokeStyle = '#ffe681'
  ctx.stroke()
  ctx.fillStyle = '#924616'
  ctx.fillRect(x - r * 0.36, y - r * 0.36, r * 0.72, r * 0.72)
  ctx.fillStyle = '#fff5bf'
  ctx.fillRect(x - r * 0.48, y - r * 0.78, r * 0.94, r * 0.29)
}

function badge(ctx, x, y, s, unit, edge) {
  const r = Math.round(9 * s), b = Math.round(8 * s)
  x = Math.round(x) + 0.5
  y = Math.round(y) + 0.5
  ctx.beginPath()
  ctx.moveTo(x - r + 3, y - b)
  ctx.lineTo(x + r, y - b)
  ctx.lineTo(x + r, y + b)
  ctx.lineTo(x - r + 3, y + b)
  ctx.lineTo(x - r, y + b - 3)
  ctx.lineTo(x - r, y - b + 3)
  ctx.closePath()
  ctx.lineWidth = 3
  ctx.strokeStyle = '#020a10ef'
  ctx.stroke()
  ctx.fillStyle = '#0d1b24'
  ctx.fill()
  ctx.lineWidth = 1
  ctx.strokeStyle = edge
  ctx.stroke()
  if (!unit.locked) {
    ctx.fillStyle = '#fff2cd'
    ctx.font = 'bold ' + Math.max(9, Math.round(11.5 * s)) + font
    // Preserve the puppet mark even when crowded bars have to hide names.
    ctx.fillText(unit.owner != null ? '偶' : unit.level, x + 0.5, y + 0.5)
  } else {
    ctx.beginPath()
    ctx.arc(x, y - s, 2.35 * s, Math.PI, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = edge
    ctx.fillRect(x - 3.8 * s, y - s, 7.6 * s, 5 * s)
    ctx.fillStyle = ink
    ctx.fillRect(x - s * 0.6, y, 1.2 * s, 2.5 * s)
  }
}

// Keep major ticks legible when max HP rises or the viewport is narrow.
function ticks(ctx, left, top, w, h, fill, total, hero) {
  const unit = !hero ? 1000 : w * 100 / total >= 4 ? 100 : 250
  const step = (w * unit) / total
  for (let j = 1; j * step < fill - 1; j++) {
    const major = (j * unit) % 1000 === 0
    const half = (j * unit) % 500 === 0
    ctx.fillStyle = half ? '#02101dde' : '#02101d8c'
    const height = half ? h : Math.ceil(h * 0.53)
    ctx.fillRect(left + Math.round(j * step), top, major && hero ? 2 : 1, height)
  }
}

function grass(ctx, x, y, s) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(s, s)
  ctx.beginPath()
  ctx.moveTo(-4, 6)
  ctx.quadraticCurveTo(-4, 1, -8, -4)
  ctx.quadraticCurveTo(-3, -3, -1, 1)
  ctx.quadraticCurveTo(-1, -6, 4, -8)
  ctx.quadraticCurveTo(2, -3, 2, 1)
  ctx.quadraticCurveTo(5, -3, 9, -3)
  ctx.quadraticCurveTo(5, 1, 4, 6)
  ctx.closePath()
  ctx.strokeStyle = '#041d1b'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.fillStyle = '#8af6ad'
  ctx.fill()
  ctx.restore()
}

function aggro(ctx, x, y, s) {
  ctx.beginPath()
  for (const side of [-1, 0, 1]) {
    ctx.moveTo(x + side * 3 * s, y)
    ctx.lineTo(x + side * 7 * s, y - (side ? 5 : 8) * s)
  }
  ctx.lineWidth = 4 * s
  ctx.strokeStyle = '#44120b'
  ctx.stroke()
  ctx.lineWidth = 2.1 * s
  ctx.strokeStyle = '#ff953f'
  ctx.stroke()
}

// A floating pearl held by two curling crests. The amber points face the target.
function waveSeal(ctx, seal, t) {
  const { x, y, size, remaining } = seal
  const bloom = Math.max(0, 1 - (3 - remaining) / .18)
  const pulse = Math.sin(t * 5)
  const scale = size * (1 + .26 * bloom + .035 * pulse)
  ctx.save()
  ctx.translate(x, y - size * (1.3 * pulse + 2 * bloom))
  ctx.scale(scale, scale)
  const glow = ctx.createRadialGradient(0, -1, 1, 0, -1, 18)
  glow.addColorStop(0, '#ebffff')
  glow.addColorStop(.31, '#37ffea')
  glow.addColorStop(.58, '#078dcf99')
  glow.addColorStop(1, '#104c9400')
  ctx.fillStyle = glow
  ctx.fillRect(-18, -19, 36, 36)
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.scale(side, 1)
    ctx.beginPath()
    ctx.moveTo(.6, -13)
    ctx.bezierCurveTo(8, -9, 14, -6, 13, 3)
    ctx.quadraticCurveTo(11, 0, 9, 0)
    ctx.quadraticCurveTo(11, 5, 2, 9)
    ctx.bezierCurveTo(8, 1, 6, -3, .6, -13)
    ctx.strokeStyle = '#053a56'
    ctx.lineWidth = 2.7
    ctx.stroke()
    ctx.fillStyle = '#36eed6'
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(2, -11)
    ctx.quadraticCurveTo(10, -6, 11, -2)
    ctx.strokeStyle = '#e7ffff'
    ctx.lineWidth = 1.6
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(4, 11, 1.45, 2.7, .62, 0, Math.PI * 2)
    ctx.strokeStyle = '#503015'
    ctx.stroke()
    ctx.fillStyle = '#ffe283'
    ctx.fill()
    ctx.restore()
  }
  ctx.beginPath()
  ctx.moveTo(0, -7)
  ctx.bezierCurveTo(1, -4, 7, 2, 0, 5)
  ctx.bezierCurveTo(-7, 2, -1, -4, 0, -7)
  ctx.fillStyle = '#ffffed'
  ctx.fill()
  ctx.restore()
}

function bar(ctx, mark, s, chip) {
  const { unit, x, y, w, h, color, self, hero, large } = mark
  const { hp, maxHp, shield = 0, locked, recall, stun, airborne } = unit
  const left = Math.round(x - w / 2)
  const mp = hero ? Math.max(2, Math.round(2.7 * s)) : 0
  const height = hero ? h + 1 + mp : h
  const top = Math.round(y - height / 2)
  const total = Math.max(hp + shield, maxHp)
  const fill = clamp(Math.round((w * hp) / total), 1, w)
  const edge = self || locked ? gold : '#b8a479'
  if (unit.kind === 'keg') {
    // Separate cells stay countable as the lamp decays. The gold outline
    // marks a last-hit opportunity for both the owner and the opponent.
    ctx.fillStyle = ink
    ctx.fillRect(left - 2, top - 2, w + 4, h + 4)
    if (hp === 1) {
      ctx.strokeStyle = '#ffdd77'
      ctx.lineWidth = 1
      ctx.strokeRect(left - .5, top - .5, w + 1, h + 1)
    }
    const step = (w + 2) / maxHp
    for (let i = 0; i < maxHp; i++) {
      ctx.fillStyle = i < hp ? color : '#35434d'
      ctx.fillRect(left + i * step, top, step - 2, h)
      if (i < hp) {
        ctx.fillStyle = '#ffffff9c'
        ctx.fillRect(left + i * step, top, step - 2, 1)
      }
    }
    return
  }
  if (large) {
    ctx.fillStyle = '#030708de'
    ctx.fillRect(left - 3, top - 3, w + 6, height + 6)
    ctx.fillStyle = self ? (hp < maxHp * 0.2 ? '#ff9561' : gold) : '#8c8062'
    ctx.fillRect(left - 2, top - 2, w + 4, height + 4)
  }
  ctx.fillStyle = ink
  ctx.fillRect(left - 1, top - 1, w + 2, height + 2)
  if (chip > 0) {
    ctx.fillStyle = '#ffd6ab'
    ctx.fillRect(left, top, Math.min(w, fill + (w * chip) / total), h)
  }
  ctx.fillStyle = color
  ctx.fillRect(left, top, fill, h)
  if (shield) {
    ctx.fillStyle = '#e6faff'
    ctx.fillRect(left + fill, top, Math.min(w - fill, Math.ceil((w * shield) / total)), h)
  }
  ctx.fillStyle = '#02131f4a'
  ctx.fillRect(left, top + Math.floor(h * 0.55), fill, Math.ceil(h * 0.45))
  ctx.fillStyle = '#ffffff56'
  ctx.fillRect(left, top, fill, 1)
  if (mark.aggro) aggro(ctx, x, top - 4 * s, s)
  if (!large) return
  ticks(ctx, left, top, w, h, fill, total, hero)
  if (hero || locked) badge(ctx, left - 11 * s, y, s, unit, edge)
  if (mark.epic && mark.named) {
    caption(ctx, String(hp), x, top - 10 * s, 13 * s, '#ffe69b', w)
  }
  if (!hero) return
  if (unit.inBrush) grass(ctx, left + w + 12 * s, y, s)
  const mana = Math.round(w * clamp(unit.mana / unit.maxMana, 0, 1))
  const energy = heroes[unit.type].energy
  ctx.fillStyle = energy ? '#392d17' : '#0e2942'
  ctx.fillRect(left, top + h + 1, w, mp)
  ctx.fillStyle = energy ? '#eba933' : '#2067f7'
  ctx.fillRect(left, top + h + 1, mana, mp)
  ctx.fillStyle = energy ? '#ffe682' : '#549ffe'
  ctx.fillRect(left, top + h + 1, mana, 1)
  if (recall > 0) {
    ctx.fillStyle = '#b5faff'
    ctx.fillRect(left, top + height + 3, w * (1 - recall / 4), 2)
  } else if (unit.type === 7) {
    const step = Math.round(10 * s)
    const start = Math.round(x - starLimit * step / 2)
    const y = top + height + 3
    const full = unit.stars === starLimit
    ctx.fillStyle = ink
    ctx.fillRect(start - 1, y, step * starLimit + 1, mp + 2)
    for (let i = 0; i < starLimit; i++) {
      ctx.fillStyle = full ? '#ffbe51' : i < unit.stars ? '#be88ff' : '#504966'
      ctx.fillRect(start + i * step, y + 1, step - 1, mp)
      if (i < unit.stars) {
        ctx.fillStyle = full ? '#fffad8' : '#f8e5ff'
        ctx.fillRect(start + i * step, y + 1, step - 1, 1)
      }
    }
  }
  if (mark.named) {
    const control = airborne ? '击飞' : stun > 0 ? '眩晕' : unit.root ? '定身' : ''
    const status = control || (unit.untargetable ? '不可选中' : recall > 0 ? '回城中' : unit.name)
    const textColor = control ? '#ffd95b' : unit.untargetable ? '#e3c6ff' : recall > 0 ? '#96ffff' : self ? '#fff0bc' : '#fff'
    caption(ctx, status, x, top - 10 * s, s * 13, textColor, w + 4 * s)
  }
}

// Prioritize the local hero. Raise crowded bars only a little and drop extra names
// first, so labels stay attached to their characters in close melee.
function arrange(marks, s) {
  marks.sort((a, b) => b.self - a.self || b.hero - a.hero || b.large - a.large || b.y - a.y)
  const boxes = []
  const crowded = s < 0.9 && marks.filter((m) => m.hero).length >= 6
  for (const m of marks) {
    if (crowded && m.hero && !m.self) m.w = Math.round(m.w * 0.83)
    const covered = m.unit.inBrush
    const offset = (covered ? 0 : m.hero || m.unit.locked ? 10 : 0) * s
    const r = m.w / 2 + (covered ? 21 * s : offset) + 1
    const bottom = (m.hero && m.unit.type === 7 ? 15 : m.hero || m.unit.locked ? 10 : m.large ? 7 : 3) * s
    const base = m.y
    let x = m.x - offset
    const limit = m.y - (m.large ? 38 : 6) * s
    let best = Infinity
    for (const dx of m.hero ? shifts : noShift) {
      const center = m.x - offset + dx * s
      let y = base
      for (const b of boxes) {
        if (Math.abs(center - b.x) < r + b.r && y + bottom > b.top && y - bottom < b.bottom)
          y = b.top - bottom - 1
      }
      const score = base - y + Math.abs(dx) * s
      if (score < best) {
        best = score
        x = center
        m.y = y
      }
      if (best < 17 * s) break
    }
    m.x = x + offset
    m.y = Math.max(limit, m.y)
    const important = m.self || m.unit.stun || m.unit.airborne || m.unit.root || m.unit.recall || m.unit.untargetable
    m.named =
      (m.hero || m.epic) &&
      (!crowded || important || m.epic) &&
      !boxes.some((b) => Math.abs(x - b.x) < r + b.r && m.y + bottom > b.top && m.y - 22 * s < b.bottom)
    boxes.push({ x, top: m.y - (m.named ? 22 * s : m.aggro ? 16 * s : bottom), bottom: m.y + bottom, r })
    if (m.seal) {
      const { x, y, size } = m.seal
      boxes.push({ x, top: y - 16 * size, bottom: y + 15 * size, r: 16 * size })
    }
  }
  return boxes
}

export function createLabels(canvas, myId) {
  const ctx = canvas.getContext('2d')
  const team = Math.floor(myId / 5)
  const impacts = new Map()
  const numbers = []
  let clock
  function event(e, source, target) {
    if (e.x < 0 || e.y < 0) return
    const dealt = e.src === myId || (source?.kind === 'hero' && source.owner === myId)
    const received = e.target === myId || (target?.kind === 'hero' && target.owner === myId)
    const reward = dealt && (e.kind === 'death' || e.kind === 'kill') && e.gold > 0
    if (!reward && e.kind !== 'heal' && e.kind !== 'damage') return
    const heal = e.kind === 'heal'
    if (e.kind === 'damage' && e.value > 0) {
      impacts.set(e.target, { t: clock, amount: e.value })
    }
    if (!dealt && !received) return
    const shield = !heal && e.absorbed && !e.value
    const amount = reward ? e.gold : shield ? e.absorbed : e.value
    if (!amount) return
    const color = reward ? '#ffde60' : heal ? '#91ffad' : shield ? '#c6f6ff' : received ? '#ff8976' : '#fff1ce'
    // Merge simultaneous damage ticks by target, including stacked area effects.
    const last = numbers.find(
      (n) => n.target === e.target && n.color === color && (!clock || clock - n.t < 0.17),
    )
    if (last) {
      last.amount += amount
      return
    }
    const side = received ? (heal ? 1 : -1) : e.id % 2 ? 1 : -1
    numbers.push({
      t: clock,
      target: e.target,
      x: e.x,
      y: e.y,
      h: height(e.targetKind, e.targetType),
      amount,
      side,
      color,
      heal,
      reward,
    })
    if (numbers.length > 22) numbers.shift()
  }
  function draw(t, units, project, waveMarks, controlledId) {
    const width = innerWidth,
      screen = innerHeight
    const s = clamp(Math.min(screen / 755, width / 1140), 0.74, 1.26)
    const marks = []
    ctx.clearRect(0, 0, width, screen)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    clock = t
    for (const [id, impact] of impacts) {
      impact.t ??= t
      if (t - impact.t > 0.4) impacts.delete(id)
    }
    for (const unit of units) {
      if (!unit.hp || unit.hidden) continue
      const { id, kind, type } = unit
      const p = project(unit.x, unit.y, height(kind, type) + (unit.lift || 0))
      if (p.x < -90 || p.x > width + 90 || p.y < -8 || p.y > screen + 40) continue
      const self = id === controlledId,
        hero = kind === 'hero',
        small = kind === 'minion' && type !== 'super'
      const epic = type === 'dragon' || type === 'titan'
      const large = hero || epic || structure(unit) || kind === 'keg'
      const remaining = waveMarks.get(id)
      const size = large ? s : .81 * s
      // Anchor to the head even if the bar shifts sideways in a crowded fight.
      const seal = remaining == null ? null : { x: p.x, y: p.y - 10 * size, size, remaining }
      const w = self ? 94 : hero ? 84 : small ? 25 : kind === 'core' ? 120 : large ? 98 : 44
      const h = self ? 7 : large ? 6 : small ? 3 : 4
      const color = self
        ? '#43e26c'
        : unit.team === team
          ? '#43d4f4'
          : unit.team === 2
            ? '#efab48'
            : '#ff5848'
      marks.push({
        unit,
        seal,
        aggro: kind === 'minion' && (unit.target === controlledId || unit.target === myId),
        self,
        hero,
        epic,
        large,
        color,
        w: kind === 'keg' ? 3 * Math.round(13 * s) - 2 : Math.round(w * s),
        h: Math.round(h * s),
        x: p.x,
        y: p.y - (seal ? 36 * size : (large ? 12 : 6) * s),
      })
    }
    const boxes = arrange(marks, s)
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i],
        hit = impacts.get(m.unit.id)
      const chip = hit ? hit.amount * Math.min(1, (0.4 - (t - hit.t)) * 3.5) : 0
      if (m.seal) waveSeal(ctx, m.seal, t)
      bar(ctx, m, s, chip)
    }
    for (let i = numbers.length - 1; i >= 0; i--) {
      const n = numbers[i]
      n.t ??= t
      const p = (t - n.t) / (n.reward ? 1.05 : 0.8)
      if (p >= 1) {
        numbers.splice(i, 1)
        continue
      }
      const at = project(n.x, n.y, n.h)
      const text = (n.heal || n.reward ? '+' : '') + Math.ceil(n.amount)
      const halfWidth = text.length * 0.42 + (n.reward ? 0.5 : 0)
      // Use the target's final label position at impact, then let the number
      // follow its own arc rather than jitter when units cross.
      if (!n.size) {
        const mark = marks.find((m) => m.unit.id === n.target)
        n.size = (n.amount >= 250 ? 22 : n.amount >= 90 ? 19 : 16) * (numbers.length >= 4 ? 0.84 : 1)
        const lift = (mark ? clamp((at.y - mark.y) / s, 5, 40) : 12) + (mark?.named ? 31 : 17)
        const r = halfWidth * n.size * s
        let best = Infinity
        for (const dx of [12, -12, 36, -36, 60, -60]) {
          const x = at.x + n.side * dx * s
          let y = at.y - lift * s
          for (const b of boxes) {
            if (Math.abs(x - b.x) < r + b.r && y < b.bottom + 11 * s && y > b.top - 11 * s) y = b.top - 11 * s
          }
          const score = at.y - y + Math.abs(dx) * s + (y < 12 * s ? 60 * s : 0)
          if (score < best) {
            best = score
            n.lift = (at.y - y) / s
            n.offset = dx * n.side
          }
        }
      }
      const x = at.x + (n.offset + Math.sign(n.offset) * 22 * p) * s
      const y = at.y - (n.lift + 45 * p * (2 - p)) * s
      const size = n.size * s
      boxes.push({ x, top: y - size * 0.6, bottom: y + size * 0.6, r: halfWidth * size })
      const punch = 1 + 0.23 * Math.max(0, 1 - Math.abs(p - 0.11) * 9)
      ctx.globalAlpha = Math.min(1, 3 * (1 - p))
      const titleX = n.reward ? x + size * 0.45 : x
      caption(ctx, text, titleX, y, size * punch, n.color, 90 * s, !n.reward)
      if (n.reward) coin(ctx, titleX - ctx.measureText(text).width / 2 - size * 0.54, y, size * 0.35)
    }
    ctx.globalAlpha = 1
  }
  return { event, draw }
}
