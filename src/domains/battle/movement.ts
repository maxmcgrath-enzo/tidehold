import {
  allied,
  type Battle,
  type Point,
  type Piece,
  type Troop,
  speed as pace,
  isTroop,
  stats,
  maxRadius,
  stepMs,
} from './catalog'
import { dist, waypoint, water, river, worldWidth, worldHeight, deposits, remaining, clamp } from './world'
import { strike } from './combat'
import { barrier } from './layout'
const dt = stepMs / 1000
// Prefer the front door, then fan out on either side. A crowded exit must never cost a trained unit.
export function trainingExit(b: Battle, from: Piece, kind: Troop) {
  const r = stats[kind].radius,
    door = stats[from.kind].radius + 25
  const bottom = worldHeight(b) - r
  let open: Point | undefined
  for (const radius of [door, door + 46]) {
    for (let i = 0; i < 20; i++) {
      const angle = (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI) / 10
      const at = { x: from.x + radius * Math.sin(angle), y: from.y + radius * Math.cos(angle) }
      if (at.x < r || at.x > worldWidth(b) - r || at.y < r || at.y > bottom || water(at, b)) continue
      if (b.pieces.some((p) => !isTroop(p.kind) && dist(p, at) < stats[p.kind].radius + r + 5)) continue
      if (deposits(b).some((d) => remaining(b, d) && dist(at, d) < 24 + r)) continue
      open ??= at
      if (!b.pieces.some((p) => isTroop(p.kind) && !p.sheltered && dist(at, p) < stats[p.kind].radius + r + 14))
        return at
    }
  }
  return open ?? { x: from.x, y: clamp(from.y + door, r, bottom) }
}

// A turn around one segment or a push from a crowd must not clip through its neighbor.
export function blocked(b: Battle, p: Piece, next: Point) {
  return b.pieces.some((w) => {
    if (!barrier(w.kind) || (w.kind === 'gate' && allied(b, w.side, p.side) && w.progress === 1)) return false
    const r = stats[w.kind].radius + 3
    if (Math.abs(w.x - next.x) >= r || Math.abs(w.y - next.y) >= r) return false
    const d = dist(w, next)
    return d < r && d < dist(w, p)
  })
}
// Approach a friendly gate squarely so adjacent masonry cannot trap a unit on a diagonal.
function gateRoute(b: Battle, p: Piece, goal: Point) {
  for (const gate of b.pieces) {
    if (gate.kind !== 'gate' || !allied(b, gate.side, p.side) || gate.progress < 1 || dist(p, gate) > 465) continue
    const wall = b.pieces.find((t) => t.kind === 'wall' && allied(b, t.side, p.side) && dist(t, gate) < 90)
    if (!wall) continue
    const len = dist(wall, gate)
    if (!len) continue
    const nx = (wall.y - gate.y) / len,
      ny = (gate.x - wall.x) / len
    const normal = (t: Point) => (t.x - gate.x) * nx + (t.y - gate.y) * ny
    const along = (t: Point) => (t.x - gate.x) * ny - (t.y - gate.y) * nx
    const a = normal(p),
      z = normal(goal)
    if (a * z >= 0 || Math.abs(z) < 15 || Math.abs(a) > 125) continue
    const crossing = (along(goal) * a - along(p) * z) / (a - z)
    if (Math.abs(crossing) > 320 || Math.abs(crossing) < 19) continue
    if (
      !b.pieces.some(
        (w) =>
          w.kind === 'wall' &&
          allied(b, w.side, p.side) &&
          Math.abs(normal(w)) < 20 &&
          Math.abs(along(w) - crossing) < 44,
      )
    )
      continue
    const offset = Math.sign(a) * (Math.abs(along(p)) < 16 ? -34 : 68)
    return { x: gate.x + nx * offset, y: gate.y + ny * offset }
  }
  return goal
}
export function walk(b: Battle, p: Piece, goal: Point, range: number) {
  if (dist(p, goal) <= range) return true
  const to = gateRoute(b, p, waypoint(p, goal, b))
  const length = dist(p, to) || 1
  let dx = (to.x - p.x) / length,
    dy = (to.y - p.y) / length
  const speed = Math.min(length, pace(b, p) * dt)
  // Follow a tangent around the footprint of large buildings.
  const bound = maxRadius + 5 + speed
  for (const q of b.pieces) {
    if (Math.abs(q.x - p.x) > bound || Math.abs(q.y - p.y) > bound) continue
    if (q === goal || isTroop(q.kind) || q.kind === 'farm') continue
    if (q.kind === 'gate' && allied(b, p.side, q.side) && q.progress === 1) continue
    const r = stats[q.kind].radius + 5,
      x = q.x - p.x,
      y = q.y - p.y
    if (Math.abs(x) > r + speed || Math.abs(y) > r + speed || x * dx + y * dy <= 0) continue
    if (Math.hypot(x - dx * speed, y - dy * speed) < r) {
      if (!barrier(q.kind) && dist(q, goal) < r + 1) continue
      if (
        barrier(q.kind) &&
        !allied(b, q.side, p.side) &&
        p.kind !== 'trebuchet' &&
        p.order?.type !== 'move' &&
        stats[p.kind].power
      ) {
        if (!p.cooldown) strike(b, p, q)
        return false
      }
      const sign = x * dy - y * dx < 0 ? -1 : 1
      const len = Math.hypot(x, y) || 1
      dx = (-sign * y) / len
      dy = (sign * x) / len
    }
  }
  const next = { x: p.x + dx * speed, y: p.y + dy * speed }
  if (blocked(b, p, next)) return false
  if (water(next, b)) {
    p.x += Math.sign(p.x - river(p.y, b)) * speed
  } else {
    p.x = next.x
    p.y = next.y
  }
  if (Math.abs(dx) > 0.1) p.facing = Math.sign(dx)
  p.moving = true
  return false
}
