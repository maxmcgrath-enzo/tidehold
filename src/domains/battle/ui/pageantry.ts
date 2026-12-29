import { colors, isTroop, stats, type Battle, type Side } from '../catalog'
import { tilt } from '../world'
import { oval } from './terrain'

export const numerals = ['I', 'II', 'III', 'IV']
type Brush = CanvasRenderingContext2D
const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)')

// A field standard at the entrance stays legible over every house's architecture.
export function standard(g: Brush, side: Side, age: number, tick: number) {
  const wave = reduced && reduced.matches ? 0 : Math.sin(tick * 0.35) * 2
  g.save()
  g.translate(-76, -25)
  const height = 72 + age * 8
  g.fillStyle = '#372310'
  g.fillRect(-2, -height, 5, height)
  g.fillStyle = '#ffc65b'
  g.fillRect(-1, -height, 1.6, height)
  g.translate(0, -height)
  g.strokeStyle = '#422e17'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(0, -9)
  g.lineTo(4, 0)
  g.lineTo(0, 4)
  g.lineTo(-4, 0)
  g.closePath()
  g.stroke()
  g.fill()
  g.beginPath()
  g.moveTo(1, 6)
  g.quadraticCurveTo(18, 2 + wave, 38, 6)
  g.lineTo(38, 43)
  g.lineTo(20 + wave, 54)
  g.lineTo(1, 43)
  g.closePath()
  g.fillStyle = '#0b1728'
  g.fill()
  g.strokeStyle = '#301f14'
  g.lineWidth = 4
  g.stroke()
  g.strokeStyle = age < 2 ? '#edca83' : '#ffe066'
  g.lineWidth = age < 2 ? 1.6 : 2.7
  g.stroke()
  g.globalAlpha = 0.58
  g.fillStyle = colors[side]
  g.fill()
  g.globalAlpha = 1
  g.textAlign = 'center'
  g.font = 'bold 21px Georgia'
  g.lineWidth = 2.8
  g.strokeStyle = '#100b05'
  g.strokeText(numerals[age], 19, 34)
  g.fillStyle = '#fff8cf'
  g.fillText(numerals[age], 19, 34)
  g.restore()
}

// One advancing ring and rising gold sparks. All times are in real milliseconds,
// so the celebration lasts the same amount of time at every game speed.
export function celebrate(g: Brush, b: Battle, side: Side, elapsed: number) {
  if (elapsed > 3600 || (reduced && reduced.matches)) return
  g.save()
  for (const p of b.pieces) {
    if (p.side !== side || p.progress < 1 || isTroop(p.kind) || p.kind === 'wall' || p.kind === 'farm') continue
    const hall = p.kind === 'hall'
    const t = (elapsed - (hall ? 0 : 120 + (p.id % 9) * 65)) / (hall ? 3200 : 1150)
    if (t < 0 || t >= 1) continue
    const { radius, size } = stats[p.kind]
    const x = p.x,
      y = p.y * tilt
    const phase = 1 - (1 - t) ** 3
    g.globalAlpha = (1 - t) ** 2
    g.lineWidth = hall ? 5 : 3
    oval(g, x, y, radius * (1 + phase * (hall ? 1.7 : 0.55)), '#ffde84', tilt, true)
    if (hall) {
      const glow = g.createRadialGradient(x, y - 60, 0, x, y - 60, 178)
      glow.addColorStop(0, '#ffcf68a8')
      glow.addColorStop(1, '#ffc04700')
      g.fillStyle = glow
      g.fillRect(x - 180, y - 240, 360, 360)
    }
    for (let i = 0; i < (hall ? 42 : 8); i++) {
      const angle = i * 2.4
      const f = t * 1.45 - (i % 7) * 0.07
      if (f <= 0 || f >= 1) continue
      const sx = x + Math.cos(angle) * radius * (0.9 + f * 0.6)
      const sy = y + Math.sin(angle) * radius * tilt - size * (1.25 * f - 0.24 * f * f)
      const r = (hall ? 5 : 3) * Math.sin(f * Math.PI)
      g.globalAlpha = Math.min(1, 5 * f, 4 * (1 - f))
      g.fillStyle = i % 2 ? '#ffcf50' : '#fff6cc'
      g.fillRect(sx - r, sy - 1, 2 * r, 2)
      g.fillRect(sx - 1, sy - 1.45 * r, 2, 2.9 * r)
    }
  }
  g.restore()
}
