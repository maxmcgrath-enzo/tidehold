import { stats, type Building, type Point } from './catalog'

export const gridSpacing = 48
export const barrier = (kind: string) => kind === 'wall' || kind === 'gate'
// Odd widths center on a tile, even widths on an intersection. Both share the same edges.
export function halfWidth(kind: Building) {
  return (Math.round((stats[kind].radius * 2) / gridSpacing) * gridSpacing) / 2
}
export function align(origin: Point, kind: Building, at: Point) {
  const offset = halfWidth(kind) % gridSpacing
  const snap = (v: number) => Math.round((v - offset) / gridSpacing) * gridSpacing + offset
  return { x: origin.x + snap(at.x - origin.x), y: origin.y + snap(at.y - origin.y) }
}
export function overlaps(a: Point, kind: Building, b: Point, other: Building) {
  if (barrier(kind) || barrier(other)) {
    const joint = barrier(kind) && barrier(other)
    return Math.hypot(a.x - b.x, a.y - b.y) < stats[kind].radius + stats[other].radius - (joint ? 13 : 0)
  }
  const span = halfWidth(kind) + halfWidth(other)
  return Math.abs(a.x - b.x) < span && Math.abs(a.y - b.y) < span
}
