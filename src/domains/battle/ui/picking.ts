import { isTroop, isMilitary, type Piece, type Point } from '../catalog'
import type { Field, Target } from './field'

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
    ? units.filter((p) => (!military || isMilitary(p.kind)) && field.inBox(p, box, at))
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
