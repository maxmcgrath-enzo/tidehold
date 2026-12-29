import { stats, type Battle, type Piece } from '../catalog'
import { clamp, remaining, tilt, type Deposit } from '../world'
import { cropSize, preparation, sowTime } from '../economy'
import { standard } from './pageantry'
import { buildingArt } from './effects'
import { artFor } from './sprites'
import { canvas, oval, sprite, type Art } from './terrain'
type Brush = CanvasRenderingContext2D

// The canvas origin is at the front edge of the footprint.
function mill(g: Brush, art: Art, p: Piece, z: number, tick: number) {
  const image = art.trades[p.side]
  g.drawImage(image, 0, 0, image.width * 0.31, image.height / 2, -z * 0.5, -z, z * 0.93, z)
  g.save()
  g.translate(-z * 0.085, -z * 0.565)
  g.transform(0.87, -0.18, 0, 1, 0, 0)
  g.rotate(tick * 0.046 + p.id)
  const u = z / 160
  g.scale(u, u)
  for (let i = 0; i < 4; i++) {
    g.rotate(Math.PI / 2)
    g.fillStyle = '#382014'
    g.fillRect(-2, -64, 5, 66)
    g.fillStyle = '#b17638'
    g.fillRect(-1, -64, 2, 64)
    g.beginPath()
    g.moveTo(2, -61)
    g.lineTo(21, -61)
    g.lineTo(11, -14)
    g.lineTo(2, -14)
    g.closePath()
    const light = g.createLinearGradient(2, 0, 20, 0)
    light.addColorStop(0, '#cda168')
    light.addColorStop(0.35, '#fff5d4')
    light.addColorStop(1, '#d7ae73')
    g.fillStyle = light
    g.fill()
    g.lineWidth = 1.8
    g.strokeStyle = '#6c3e1e'
    g.stroke()
    g.lineWidth = 0.95
    g.strokeStyle = '#946135'
    for (let j = 0; j < 5; j++) {
      g.beginPath()
      g.moveTo(0, -61 + j * 10)
      g.lineTo(22 - j * 2.2, -61 + j * 10)
      g.stroke()
    }
    g.beginPath()
    g.moveTo(11, -61)
    g.lineTo(6, -14)
    g.stroke()
  }
  oval(g, 0, 0, 7, '#3f251b', 1)
  oval(g, 0, 0, 5.3, '#c68843', 1)
  oval(g, 0, 0, 3, '#493633', 1)
  oval(g, 1, -1, 1.45, '#eccc86', 1)
  g.restore()
}

function crops(g: Brush, art: Art, p: Piece, z: number) {
  const sheet = art.works[p.side]
  const fraction = p.progress < 1 ? 0 : (p.crop ?? cropSize) / cropSize
  sprite(g, sheet, 3, 0, 0, z)
  if (p.sowing) {
    g.save()
    g.globalAlpha *= 1 - p.sowing / sowTime
    sprite(g, sheet, 4, 0, 0, z)
    g.restore()
    return
  }
  if (!fraction) return
  // Uncut rows follow the diagonal of the field's furrows.
  const edge = Math.ceil(fraction * 12) / 12
  g.save()
  g.beginPath()
  g.moveTo(-z, -1.4 * z)
  g.lineTo(z, -1.4 * z)
  g.lineTo(z, (edge - 1.5) * z)
  g.lineTo(-z, (edge - 0.5) * z)
  g.closePath()
  g.clip()
  sprite(g, sheet, 5, 0, 0, z)
  g.restore()
}

function scaffolding(g: Brush, z: number, progress: number) {
  const top = Math.min(0.81, 0.14 + Math.floor(progress * 9) * 0.1) * z
  const near = -z * 0.046
  const x = z * 0.16
  function beam(a: number, b: number, c: number, d: number, w: number) {
    g.beginPath()
    g.moveTo(a, b)
    g.lineTo(c, d)
    g.strokeStyle = '#422112'
    g.lineWidth = w + 1.6
    g.stroke()
    g.strokeStyle = '#ad6b33'
    g.lineWidth = w
    g.stroke()
    g.beginPath()
    g.moveTo(a - 0.6, b - 1)
    g.lineTo(c - 0.6, d - 1)
    g.strokeStyle = '#efbd77'
    g.lineWidth = 0.9
    g.stroke()
  }
  g.save()
  g.globalAlpha *= clamp((1 - progress) * 7, 0, 1)
  for (let i = 0; i < 3; i++) {
    const t = x * 1.5 * i
    beam(t, near - t * 0.5, t, near - top - t * 0.5, 3.5)
    if (i < 2) beam(t, near - z * 0.08 - t * 0.5, t + x * 1.5, near - top * 0.88 - (t + x * 1.5) * 0.5, 2)
  }
  for (let t = 0.05 * z; t < top; t += 0.19 * z) beam(-3, near - t, x * 3 + 3, near - t - x * 1.5, 3.7)
  if (top > 0.26 * z) {
    beam(-x * 0.91, near, -x * 0.48, near - top, 2)
    beam(-x * 0.35, near, -x * 0.08, near - top, 2)
    for (let i = 1; i < top / 7; i++) {
      const t = (i * 7) / top
      beam(x * (-0.91 + t * 0.43), near - i * 7, x * (-0.35 + t * 0.27), near - i * 7, 1.35)
    }
  }
  g.restore()
}

function hoist(g: Brush, art: Art, p: Piece, z: number) {
  const phase = (p.progress * Math.max(2, Math.round(stats[p.kind].seconds / 4))) % 1
  const size = z * 0.7
  const x = -z * 0.47
  const hook = x + 0.37 * size
  const y = -z * 0.19
  const lift = (1 - Math.cos(phase * Math.PI * 2)) * 0.5
  const end = y - size * (0.12 + 0.6 * lift)
  const sway = Math.sin(phase * Math.PI * 2) * size * 0.034
  g.save()
  g.globalAlpha *= Math.min(1, (1 - p.progress) * 8, p.progress * 8)
  g.drawImage(art.trades[0], 0, 512, 500, 512, x - size * 0.5, y - size, size * 0.98, size)
  g.strokeStyle = '#3d2413'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(hook, y - 0.83 * size)
  g.lineTo(hook + sway, end)
  g.lineTo(hook + sway - 10, end + 9)
  g.moveTo(hook + sway, end)
  g.lineTo(hook + sway + 10, end + 9)
  g.stroke()
  g.fillStyle = '#472b1d'
  g.fillRect(hook + sway - 14, end + 8, 28, 4)
  if (phase < 0.53) {
    g.fillStyle = stats[p.kind].cost.stone ? '#baa795' : '#b7743a'
    g.fillRect(hook + sway - 11, end + 2, 22, 7)
    g.fillStyle = '#ffe3ac'
    g.fillRect(hook + sway - 11, end + 2, 22, 1)
    g.fillStyle = '#422813'
    g.fillRect(hook + sway - 6, end + 2, 1, 7)
    g.fillRect(hook + sway + 6, end + 2, 1, 7)
  }
  g.restore()
}
export function structure(g: Brush, b: Battle, p: Piece, art: Art, z: number, tick: number) {
  const progress = p.progress
  const faction = b.factions[p.side]
  if (p.kind === 'farm') return crops(g, art, p, z)
  if (progress === 1) {
    if (p.kind === 'mill') return mill(g, art, p, z, tick)
    const a = buildingArt(p, b)
    if ('flip' in a && a.flip) g.scale(-1, 1)
    sprite(g, art[a.sheet][p.side], a.index, 0, 0, z)
    if (p.kind === 'hall') standard(g, p.side, faction.age, tick)
    if (p.kind === 'forge') {
      const glow = g.createRadialGradient(-5, -z * 0.4, 1, -5, -z * 0.4, z * 0.18)
      glow.addColorStop(0, '#fff068ec')
      glow.addColorStop(1, '#ff561000')
      oval(g, -5, -z * 0.4, z * (0.14 + 0.032 * Math.sin(tick * 2)), '#ff640034', 1)
      g.fillStyle = glow
      g.fillRect(-z * 0.26, -z * 0.64, z * 0.52, z * 0.52)
    }
    return
  }
  const a = artFor(p.kind, faction.age, faction)
  const stone = stats[p.kind].cost.stone
  g.save()
  g.globalAlpha *= clamp((1 - progress) * 3, 0, 1)
  if (stone) sprite(g, art.masonry[p.side], 3, 0, 0, z)
  else sprite(g, art.works[p.side], 0, 0, 0, z)
  g.restore()
  const roof = clamp((progress - 0.1) * 1.19, 0, 1) * z
  g.save()
  g.beginPath()
  g.rect(-z, -roof, z * 2, roof)
  g.clip()
  if (p.kind === 'mill') mill(g, art, p, z, 0)
  else sprite(g, art[a.sheet][p.side], a.index, 0, 0, z)
  g.restore()
  if (z >= 145) hoist(g, art, p, z)
  if (progress > 0.08 && p.kind !== 'wall') scaffolding(g, z, progress)
  if (progress < 0.93 && z >= 100) sprite(g, art.trades[0], 4, -z * 0.31, 3, z * (0.39 - 0.17 * progress))
}

export function resource(g: Brush, b: Battle, d: Deposit, art: Art, tick: number) {
  const left = remaining(b, d) / d.amount
  const animal = d.sprite >= 6
  const ground = d.y * tilt
  const size = d.size * (0.65 + 0.35 * left)
  if (d.key === 'wood') {
    const ready = !preparation(b, d)
    if (ready) {
      const fall = b.traces?.find((t) => t.type === 'timber' && t.node === d.id)
      if (fall?.type === 'timber' && tick - fall.tick < 9) {
        const t = (tick - fall.tick) / 9
        g.save()
        g.translate(d.x, ground)
        g.rotate(fall.direction * t * t * Math.PI * 0.48)
        g.globalAlpha *= Math.min(1, (1 - t) * 3)
        sprite(g, art.wilds, d.sprite, 0, 3, d.size)
        g.restore()
      }
      sprite(g, art.trades[0], 1, d.x, ground + 26, 37 + left * 34)
      return
    }
    const swing = b.worked?.[d.id] ? Math.sin(tick * 1.8) * 0.032 : 0
    g.save()
    g.translate(d.x, ground)
    g.rotate(swing)
    sprite(g, art.wilds, d.sprite, 0, 3, size)
    g.restore()
    return
  }
  if (animal && !preparation(b, d)) {
    sprite(g, art.trades[0], 2, d.x, ground + 14, 49 * left + 22)
    return
  }
  const y = ground + d.size * 0.27
  sprite(
    g,
    animal ? art.frontier : art.wilds,
    d.sprite % 6,
    d.x,
    y + (animal ? Math.sin(tick / 5.7 + d.id) * 1.3 : 0),
    size,
  )
  if (d.key === 'gold' && left < 0.999) sprite(g, art.trades[0], 5, d.x + 22, ground + 18, 35)
}

// Punch a soft window through the foreground only where it hides a friendly unit.
export class Cutaway {
  private layer = canvas(760, 760)
  private mask = canvas(160, 160)
  constructor() {
    const fade = this.mask.createRadialGradient(80, 80, 31, 80, 80, 80)
    fade.addColorStop(0, '#000')
    fade.addColorStop(0.6, '#000c')
    fade.addColorStop(1, '#0000')
    this.mask.fillStyle = fade
    this.mask.fillRect(0, 0, 160, 160)
  }
  draw(g: Brush, x: number, y: number, z: number, units: Piece[], paint: (ctx: Brush) => void) {
    const hidden = units.filter((p) => Math.abs(p.x - x) < z * 0.46 + 12 && p.y * tilt < y && p.y * tilt > y - z)
    if (!hidden.length) return paint(g)
    const l = this.layer
    l.clearRect(0, 0, 760, 760)
    l.save()
    l.translate(380, 620)
    l.scale(2, 2)
    paint(l)
    l.globalCompositeOperation = 'destination-out'
    for (const p of hidden) {
      const r = stats[p.kind].size
      l.drawImage(this.mask.canvas, p.x - x - r, p.y * tilt - y - 0.38 * stats[p.kind].size - r, 2 * r, 2 * r)
    }
    l.restore()
    g.drawImage(l.canvas, -190, -310, 380, 380)
  }
}
