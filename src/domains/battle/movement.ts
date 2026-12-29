import {
  allied,
  neutral,
  type Battle,
  type Point,
  type Piece,
  type Side,
  type Kind,
  type Troop,
  type Command,
  speed as pace,
  isTroop,
  isHealer,
  stats,
  stepMs,
} from './catalog'
import {
  dist,
  waypoint,
  water,
  river,
  ground,
  sameBank,
  ashore,
  clamp,
  maxWidth,
  worldWidth,
  worldHeight,
  deposits,
  remaining,
} from './world'
import { strike, artillery } from './combat'
import { barrier } from './layout'
const dt = stepMs / 1000
const passable = (b: Battle, side: Side, w: Piece) =>
  w.kind === 'gate' && w.progress === 1 && allied(b, w.side, side)

// Buildings do not move, so one list serves a whole tick. A command can add a building between ticks and must scan again.
const scan = (b: Battle) => {
  const solids = b.pieces.filter((q) => !isTroop(q.kind) && q.kind !== 'farm')
  return { b, tick: b.tick, solids, barriers: solids.filter((q) => barrier(q.kind)) }
}
let current: (ReturnType<typeof scan> & { grids: Map<Side, Uint8Array>; spent: number }) | undefined
function scene(b: Battle) {
  if (current?.b !== b || current.tick !== b.tick) current = { ...scan(b), grids: new Map(), spent: 0 }
  return current
}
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
  return scene(b).barriers.some((w) => {
    const r = stats[w.kind].radius + 3
    if (Math.abs(w.x - next.x) >= r || Math.abs(w.y - next.y) >= r || passable(b, p.side, w)) return false
    const d = dist(w, next)
    return d < r && d < dist(w, p)
  })
}
// True if no wall touches the straight line, except the goal and a wall that already touches the start.
function clear(b: Battle, side: Side, barriers: Piece[], from: Point, to: Point, goal?: Point) {
  const dx = to.x - from.x,
    dy = to.y - from.y
  const square = dx * dx + dy * dy || 1
  return !barriers.some((w) => {
    if (w === goal) return false
    const r = stats[w.kind].radius + 2,
      x = w.x - from.x,
      y = w.y - from.y
    const t = clamp((x * dx + y * dy) / square, 0, 1)
    return Math.hypot(x - dx * t, y - dy * t) < r && Math.hypot(x, y) >= r && !passable(b, side, w)
  })
}

const cell = 30,
  cols = maxWidth / cell
// The last row can lie partly below the map.
const rowsOf = (b: Battle) => Math.ceil(worldHeight(b) / cell)
const center = (i: number) => ({ x: ((i % cols) + 0.5) * cell, y: (Math.floor(i / cols) + 0.5) * cell })
// The river never moves, so its cells serve every tick of a map.
let shore: { key: unknown; cells: Uint8Array } | undefined
function land(b: Battle) {
  const key = deposits(b)
  if (shore?.key !== key) {
    const cells = Uint8Array.from({ length: cols * rowsOf(b) }, (_, i) =>
      center(i).x > worldWidth(b) || water(center(i), b) ? 2 : 0,
    )
    shore = { key, cells }
  }
  return shore.cells.slice()
}
// Each cell is 0 when open, 1 near a building, and 2 when closed.
function grid(b: Battle, side: Side) {
  const { grids, solids } = scene(b)
  let cells = grids.get(side)
  if (cells) return cells
  const rows = rowsOf(b)
  cells = land(b)
  for (const q of solids) {
    if (passable(b, side, q)) continue
    const r = stats[q.kind].radius + 3,
      hard = barrier(q.kind) ? r : r * 0.7
    for (let y = Math.max(0, Math.floor((q.y - r) / cell)); y < rows && y * cell < q.y + r; y++)
      for (let x = Math.max(0, Math.floor((q.x - r) / cell)); x < cols && x * cell < q.x + r; x++) {
        const i = y * cols + x,
          d = dist(q, center(i))
        if (d < r) cells[i] = Math.max(cells[i], d < hard ? 2 : 1)
      }
  }
  grids.set(side, cells)
  return cells
}
// A* to the goal, or to the nearest place that the search reached. Returns only the corners.
const searchLimit = 8000,
  tickLimit = 4000
function search(b: Battle, p: Piece, goal: Point, range: number) {
  const now = scene(b),
    cells = grid(b, p.side)
  const rows = cells.length / cols
  const index = (n: number, size: number) => clamp(Math.floor(n / cell), 0, size - 1)
  const gx = index(goal.x, cols),
    gy = index(goal.y, rows)
  const left = (i: number) => {
    const x = Math.abs((i % cols) - gx),
      y = Math.abs(Math.floor(i / cols) - gy)
    return 10 * Math.max(x, y) + 4 * Math.min(x, y)
  }
  const start = index(p.y, rows) * cols + index(p.x, cols)
  const cost = new Uint32Array(cells.length),
    from = new Int32Array(cells.length)
  cost[start] = 1
  // Costs are small integers, so a list for each total replaces a heap.
  const open: number[][] = []
  open[left(start) + 1] = [start]
  let end = start
  search: for (let f = left(start) + 1, visited = 0; f < open.length; f++) {
    for (let i = open[f]?.pop(); i !== undefined; i = open[f].pop()) {
      if (cost[i] + left(i) !== f) continue
      if (left(i) < left(end)) end = i
      now.spent++
      if (dist(center(i), goal) <= range + cell / 2) {
        end = i
        break search
      }
      if (++visited > searchLimit) break search
      const x = i % cols
      const free = (dx: number, dy: number) => x + dx >= 0 && x + dx < cols && (cells[i + dx + dy * cols] ?? 2) < 2
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!free(dx, dy) || (dx && dy && !(free(dx, 0) && free(0, dy)))) continue
          const n = i + dx + dy * cols
          const total = cost[i] + (dx && dy ? 14 : 10) + cells[n] * 30
          if (cost[n] && cost[n] <= total) continue
          cost[n] = total
          from[n] = i
          ;(open[total + left(n)] ??= []).push(n)
        }
    }
  }
  // Too close to a wall for the grid. Steer straight until the unit is clear of it.
  if (end === start && cells[start] === 2) return [{ x: goal.x, y: goal.y }]
  const points: Point[] = []
  for (let i = end; i !== start; i = from[i]) points.unshift(center(i))
  const via: Point[] = []
  for (let at: Point = p, i = 0; i < points.length; i++) {
    let far = points.length - 1
    while (
      far > i &&
      !(waypoint(at, points[far], b) === points[far] && clear(b, p.side, now.barriers, at, points[far]))
    )
      far--
    via.push((at = points[(i = far)]))
  }
  return via
}
// The next point to steer for, or nothing if a move order is as near to its goal as it can get.
function route(b: Battle, p: Piece, goal: Point, range: number) {
  const now = scene(b)
  const sees = (to: Point, stop = 0) => {
    const next = waypoint(p, to, b)
    const part = next === to ? Math.max(0, 1 - stop / (dist(p, to) || 1)) : 1
    const at = { x: p.x + (next.x - p.x) * part, y: p.y + (next.y - p.y) * part }
    return clear(b, p.side, now.barriers, p, at, goal)
  }
  const near = (q: Point) => dist(q, goal) <= Math.max(60, dist(p, goal) / 4)
  if (p.path && !near(p.path.to)) p.path = undefined
  const via = p.path?.via
  if (via?.length) {
    while (via.length && (dist(p, via[0]) < 20 || (via[1] ? sees(via[1]) : sees(goal, range)))) via.shift()
    if (!via.length) p.path = undefined
  }
  if (p.path && !p.path.via.length && b.tick - p.path.tick < 50) return p.order?.type === 'move' ? undefined : goal
  const next = p.path?.via[0] ?? goal
  if (sees(next, next === goal ? range : 0) || (p.path && b.tick - p.path.tick < 10)) return next
  // A group shares one search.
  const guide = b.pieces.find(
    (q) =>
      q !== p &&
      q.side === p.side &&
      q.path &&
      near(q.path.to) &&
      (q.path.via.length
        ? sees(q.path.via[0]) && clear(b, p.side, now.barriers, q.path.via.at(-1)!, goal, goal)
        : dist(p, q) < 60),
  )
  if (!guide && now.spent >= tickLimit) return next
  p.path = {
    to: { x: goal.x, y: goal.y },
    via: guide ? [...guide.path!.via] : search(b, p, goal, range),
    tick: guide ? guide.path!.tick : b.tick,
  }
  return p.path.via[0] ?? goal
}
export function walk(b: Battle, p: Piece, goal: Point, range: number) {
  const march = p.order && 'to' in p.order && p.order.to === goal ? p.order.march : undefined
  if (march) march.end ??= b.tick + march.ticks
  const next = dist(p, goal) > range && route(b, p, goal, range)
  if (!next) {
    p.path = undefined
    // Until the group is complete, a unit goes back to its place if the others push it away.
    return !march || b.tick >= march.end!
  }
  const to = waypoint(p, next, b)
  const length = dist(p, to) || 1
  let dx = (to.x - p.x) / length,
    dy = (to.y - p.y) / length
  let limit = pace(b, p)
  if (march && march.end! > b.tick)
    limit = Math.min(limit, Math.max(march.pace, (length + dist(to, goal)) / (march.end! - b.tick) / dt))
  const speed = Math.min(length, limit * dt)
  // Follow a tangent around the footprint of large buildings.
  for (const q of scene(b).solids) {
    if (q === goal) continue
    const r = stats[q.kind].radius + 5,
      x = q.x - p.x,
      y = q.y - p.y
    if (Math.abs(x) > r + speed || Math.abs(y) > r + speed || x * dx + y * dy <= 0) continue
    if (passable(b, p.side, q) || (!barrier(q.kind) && dist(q, goal) < r + 1)) continue
    if (Math.hypot(x - dx * speed, y - dy * speed) < r) {
      if (
        barrier(q.kind) &&
        !allied(b, q.side, p.side) &&
        p.side !== neutral &&
        p.kind !== 'trebuchet' &&
        p.order?.type !== 'move' &&
        !p.path?.via.length &&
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
  const place = { x: p.x + dx * speed, y: p.y + dy * speed }
  if (blocked(b, p, place)) return false
  if (water(place, b)) {
    if (ground(b)) {
      // Slide along the edge. A unit that somebody pushed into it steps out.
      const slide = [
        { x: place.x, y: p.y },
        { x: p.x, y: place.y },
      ].find((q) => !water(q, b) && dist(q, p) > speed / 4)
      Object.assign(p, slide ?? (water(p, b) ? ashore(p, b) : p))
    } else p.x += Math.sign(p.x - river(p.y, b)) * speed
  } else {
    p.x = place.x
    p.y = place.y
  }
  if (Math.abs(dx) > 0.1) p.facing = Math.sign(dx)
  p.moving = true
  return false
}

const rank = (k: Kind) =>
  artillery(k) || isHealer(k) || ['ram', 'worker', 'cart'].includes(k) ? 2 : stats[k].range >= 100 ? 1 : 0
// Places for a group that faces its direction of travel: melee in front, then ranged, then siege and healers.
// All arrive together: a unit that is behind catches up, and the others keep the speed of the slowest unit.
export function formUp(
  b: Battle,
  units: Piece[],
  to: Point,
  formation: Extract<Command, { type: 'order' }>['formation'],
  append?: boolean,
) {
  const H = worldHeight(b),
    n = units.length
  const width = formation === 'Line' ? Math.min(n, 12) : Math.ceil(Math.sqrt(n))
  const spacing = formation === 'Spread' ? 72 : 39
  // Only buildings in reach of the formation and of the search for a free place.
  const near = scan(b).solids.filter((q) => dist(q, to) < 400 + width * spacing)
  const barriers = near.filter((q) => barrier(q.kind))
  const starts = units.map((p): Point => {
    const last = append && [p.order, ...(p.next ?? [])].findLast((o) => o && 'to' in o)
    return last && 'to' in last ? last.to : p
  })
  const dx = to.x - starts.reduce((sum, p) => sum + p.x, 0) / n,
    dy = to.y - starts.reduce((sum, p) => sum + p.y, 0) / n
  const length = Math.hypot(dx, dy)
  const x = length ? dx / length : 1,
    y = length ? dy / length : 0
  const taken: Point[] = []
  // The nearest place on this side of the river and of any wall that has room to stand.
  const settle = (at: Point) => {
    for (let ring = 0; ring < 14; ring++)
      for (let i = 0; i < (ring ? 12 : 1); i++) {
        const angle = (i * Math.PI) / 6
        const spot = {
          x: clamp(at.x + Math.cos(angle) * ring * 20, 16, worldWidth(b) - 16),
          y: clamp(at.y + Math.sin(angle) * ring * 20, 16, H - 16),
        }
        if (
          !water(spot, b) &&
          sameBank(spot, to, b) &&
          !taken.some((t) => dist(t, spot) < 30) &&
          !near.some((q) => dist(q, spot) < stats[q.kind].radius + 8) &&
          clear(b, units[0].side, barriers, to, spot)
        )
          return spot
      }
    return to
  }
  const order = units
    .map((_, i) => i)
    .sort((i, j) => {
      const ahead = (starts[j].x - starts[i].x) * x + (starts[j].y - starts[i].y) * y
      return rank(units[i].kind) - rank(units[j].kind) || ahead || i - j
    })
  const places: Point[] = []
  for (let start = 0; start < n; start += width) {
    const row = order.slice(start, start + width)
    row.sort((i, j) => (starts[j].x - starts[i].x) * y - (starts[j].y - starts[i].y) * x || i - j)
    const back = (start / width - (Math.ceil(n / width) - 1) / 2) * spacing
    row.forEach((i, k) => {
      const side = (k - (row.length - 1) / 2) * spacing
      taken.push((places[i] = settle({ x: to.x - x * back - y * side, y: to.y - y * back + x * side })))
    })
  }
  if (n < 2) return { places }
  const times = units.map((p, i) => {
    const turn = waypoint(starts[i], places[i], b)
    return (dist(starts[i], turn) + dist(turn, places[i])) / pace(b, p)
  })
  const march = { pace: Math.min(...units.map((p) => pace(b, p))), ticks: Math.ceil(Math.max(...times) / dt) }
  return { places, march }
}
