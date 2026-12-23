import { colors, type Battle, type Point, type Side } from '../catalog'
import { canRally, gathersAtRally } from '../orders'
import { deposits, tilt, water } from '../world'
import { oval } from './terrain'
import type { View } from './field'

type Flag = Point & { edge: string }
const gold = '#ffda76'

export function drawRallies(
  g: CanvasRenderingContext2D,
  b: Battle,
  side: Side,
  v: View,
  zoom: number,
  time: number,
) {
  const flags: Flag[] = []
  if (!v.selected.length) return flags
  const preview = v.preview
  const resource = preview && v.hover && v.hover < 0 ? deposits(b)[-v.hover - 1] : undefined
  for (const p of b.pieces) {
    if (p.side !== side || !v.selected.includes(p.id) || !canRally(p)) continue
    const node = resource && gathersAtRally(p) ? resource : undefined
    const to = node ?? preview ?? p.rally
    if (!to) continue
    const edge = !node && water(to, b) ? '#ff6755' : gold
    g.save()
    g.globalAlpha = preview ? 0.75 : 0.92
    g.setLineDash([7 / zoom, 5 / zoom])
    g.lineDashOffset = -time / (44 * zoom)
    g.beginPath()
    g.moveTo(p.x, p.y * tilt)
    g.lineTo(to.x, to.y * tilt)
    g.strokeStyle = '#21180eaf'
    g.lineWidth = 3.5 / zoom
    g.stroke()
    g.strokeStyle = edge
    g.lineWidth = 1.6 / zoom
    g.stroke()
    g.restore()
    if (!flags.some((f) => f.x === to.x && f.y === to.y)) flags.push({ x: to.x, y: to.y, edge })
  }
  for (const { x, y, edge } of flags) {
    g.save()
    g.translate(x, y * tilt)
    g.scale(1 / zoom, 1 / zoom)
    g.lineJoin = 'round'
    g.lineWidth = 2
    oval(g, 0, 0, 14, '#21170899', 0.5)
    oval(g, 0, 0, 14, edge, 0.5, true)
    g.fillStyle = '#251811'
    g.fillRect(-2, -43, 5, 44)
    g.fillStyle = edge
    g.fillRect(-1, -43, 2, 44)
    oval(g, 0, -43, 3, edge, 1)
    const wave = 2.5 * Math.sin(time / 175)
    g.beginPath()
    g.moveTo(1, -40)
    g.bezierCurveTo(11, -44, 15, -34 + wave, 27, -38 + wave)
    g.lineTo(20, -31 + wave)
    g.lineTo(27, -24 + wave)
    g.bezierCurveTo(15, -20 + wave, 11, -30, 1, -26)
    g.closePath()
    g.fillStyle = colors[side]
    g.shadowColor = '#140e09'
    g.shadowBlur = 4
    g.fill()
    g.strokeStyle = edge
    g.stroke()
    g.restore()
  }
  return flags
}

export function miniRallies(m: CanvasRenderingContext2D, flags: Flag[]) {
  for (const { x, y, edge } of flags) {
    oval(m, x / 10, y / 10, 9, '#201509', 1)
    oval(m, x / 10, y / 10, 7, edge, 1)
    oval(m, x / 10, y / 10, 3, '#3c290e', 1)
  }
}
