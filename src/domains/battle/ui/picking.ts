import { isTroop, isMilitary, stats, type Piece, type Point } from '../catalog'
import { tilt } from '../world'
import type { Field, Target } from './field'

// Use displayed positions and include the sprite above each unit's feet.
export function inBox(field: Field, p: Piece, a: Point, z: Point) {
  const at = field.pos.get(p.id) ?? p
  const r = stats[p.kind].size
  return (
    at.x + r * 0.24 >= Math.min(a.x, z.x) &&
    at.x - r * 0.24 <= Math.max(a.x, z.x) &&
    at.y + 3 >= Math.min(a.y, z.y) &&
    at.y - (r * 0.8) / tilt <= Math.max(a.y, z.y)
  )
}

export function pickGroup(
  field: Field,
  mine: Piece[],
  selected: number[],
  at: Point,
  hit: Target | undefined,
  box: Point | undefined,
  shift: boolean,
  military: boolean,
) {
  const units = mine.filter((p) => isTroop(p.kind))
  const hits = box
    ? units.filter((p) => (!military || isMilitary(p.kind)) && inBox(field, p, box, at))
    : hit
      ? [hit]
      : []
  if (!shift) return hits
  if (!hits.length) return selected.map((id) => ({ id }))
  const ids = new Set(units.map((p) => p.id))
  if (!hits.every((p) => ids.has(p.id)) || !selected.every((id) => ids.has(id))) return hits
  const group = new Set(selected)
  for (const p of hits) {
    if (!box && group.has(p.id)) group.delete(p.id)
    else group.add(p.id)
  }
  return Array.from(group, (id) => ({ id }))
}
