import type { Point } from './catalog'

// The ground of a layout as squares: 1 is closed (water or rock) and 0 is open.
// A recipe paints the squares, and everything else only asks how far a place is from closed ground.
export const tileSize = 30
const block = 90
export type Ground = {
  rock: boolean
  // The distance to closed ground. It is negative inside water or rock.
  gap: (p: Point) => number
  // The next point on the shortest open way. It is `to` itself when the straight line is open.
  step: (p: Point, to: Point) => Point
}
type Plan = { W: number; H: number; bands: number; rowHeight: number; sites: Point[]; rng: () => number }

function canvas({ W, H, rng }: Plan, full: boolean) {
  const cols = Math.ceil(W / tileSize),
    rows = Math.ceil(H / tileSize)
  const cells = new Uint8Array(cols * rows).fill(full ? 1 : 0)
  const center = (i: number) => ({ x: ((i % cols) + 0.5) * tileSize, y: (Math.floor(i / cols) + 0.5) * tileSize })
  function disc(at: Point, value: number, reach: number, radius: (angle: number) => number) {
    for (const p of [at, { x: W - at.x, y: H - at.y }]) {
      const turn = p === at ? 0 : Math.PI
      for (let y = Math.max(0, Math.floor((p.y - reach) / tileSize)); y < rows && y * tileSize < p.y + reach; y++)
        for (
          let x = Math.max(0, Math.floor((p.x - reach) / tileSize));
          x < cols && x * tileSize < p.x + reach;
          x++
        ) {
          const c = center(y * cols + x)
          const d = Math.hypot(c.x - p.x, c.y - p.y)
          if (d < reach && d < radius(Math.atan2(c.y - p.y, c.x - p.x) + turn)) cells[y * cols + x] = value
        }
    }
  }
  // Each shape also paints its twin, turned by half a turn, so that both halves are equal.
  const blob = (at: Point, r: number, value = 1) => {
    const a = rng() * 7,
      b = rng() * 7
    disc(at, value, r * 1.35, (t) => r * (1 + 0.2 * Math.sin(2 * t + a) + 0.13 * Math.sin(3 * t + b)))
  }
  const line = (points: Point[], half: number, value = 1) => {
    points.slice(1).forEach((z, i) => {
      const a = points[i],
        n = Math.ceil(Math.hypot(z.x - a.x, z.y - a.y) / tileSize) || 1
      for (let k = 0; k <= n; k++)
        disc({ x: a.x + ((z.x - a.x) * k) / n, y: a.y + ((z.y - a.y) * k) / n }, value, half, () => half)
    })
  }
  return { cells, cols, rows, center, blob, line }
}
type Tools = Plan & ReturnType<typeof canvas>
const anywhere = ({ W, H, rng }: Plan) => ({ x: rng() * W, y: rng() * H })
const times = (n: number, act: (i: number) => void) => Array.from({ length: Math.round(n) }, (_, i) => act(i))
// A wave from top to bottom through the center, the same after half a turn.
const spine = ({ W, H, rng }: Plan, sway: number) => {
  const bend = 260 + rng() * 260
  return Array.from({ length: Math.ceil(H / 60) + 1 }, (_, i) => {
    const y = (H * i) / Math.ceil(H / 60)
    return { x: W / 2 + sway * Math.sin((y - H / 2) / bend), y }
  })
}

export const recipes: { full?: boolean; rock?: boolean; paint: (t: Tools) => void }[] = [
  // Open plains: a few ponds.
  { paint: (t) => void times(Math.max(2, (t.W * t.H) / 9e6), () => t.blob(anywhere(t), 110 + t.rng() * 90)) },
  // Lakes
  { paint: (t) => void times(Math.max(4, (t.W * t.H) / 3e6), () => t.blob(anywhere(t), 190 + t.rng() * 200)) },
  // Great lake: many overlapping shapes around the center.
  {
    paint: (t) => {
      const rx = t.W * 0.17,
        ry = t.H * 0.24
      times(22, () => {
        const a = t.rng() * Math.PI * 2,
          d = Math.sqrt(t.rng())
        t.blob({ x: t.W / 2 + Math.cos(a) * rx * d, y: t.H / 2 + Math.sin(a) * ry * d }, Math.min(rx, ry) * 0.5)
      })
    },
  },
  // Crossroads: two rivers that meet in the center, with fords on each arm.
  {
    paint: (t) => {
      const { W, H, rowHeight } = t
      const down = spine(t, 70)
      const y = Math.floor(t.bands / 2) * rowHeight
      const across = Array.from({ length: 33 }, (_, i) => {
        const x = (W / 2) * (i / 32),
          turn = Math.max(0, (x - W / 2 + 620) / 620)
        return { x, y: y + (H / 2 - y) * turn + 26 * Math.sin(x / 170) * (1 - turn) }
      })
      t.line(down, 95)
      t.line(across, 95)
      const ford = (p: Point) => t.line([p, p], 165, 0)
      const parts = Math.max(1, Math.round(H / 3800))
      times(parts, (i) => ford(down[Math.round((down.length / 2) * ((i + 0.35 + t.rng() * 0.3) / parts))]))
      const steps = Math.max(1, Math.round(W / 5200))
      times(steps, (i) => ford(across[Math.round(28 * ((i + 0.4 + t.rng() * 0.25) / steps))]))
    },
  },
  // Islands: water everywhere, and land around the towns with ways between them.
  {
    full: true,
    paint: (t) => {
      times((t.W * t.H) / 1.7e6, () => t.blob(anywhere(t), 190 + t.rng() * 190, 0))
      const all = [...t.sites, ...t.sites.map((p) => ({ x: t.W - p.x, y: t.H - p.y }))]
      for (const p of t.sites) {
        t.blob(p, 640, 0)
        const near = all
          .filter((q) => q !== p)
          .sort((a, z) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(z.x - p.x, z.y - p.y))
        for (const q of near.slice(0, 2)) t.line([p, q], 135, 0)
        t.line([p, all.slice(t.sites.length).sort((a, z) => Math.abs(a.y - p.y) - Math.abs(z.y - p.y))[0]], 135, 0)
      }
    },
  },
  // Mountain passes: long ridges between the towns with narrow gaps.
  {
    rock: true,
    paint: (t) => {
      const { W, H, rowHeight, rng } = t
      const ridge = (points: Point[]) => {
        t.line(points, 85 + rng() * 25)
        const pass = Math.max(4, Math.round(1000 / 60))
        for (let i = Math.floor(pass * (0.3 + rng() * 0.4)); i < points.length; i += pass)
          t.line([points[i], points[i]], 175, 0)
      }
      ridge(spine(t, 120))
      for (let y = rowHeight; y <= H / 2 + 1; y += rowHeight) {
        const wave = rng() * 7
        ridge(
          Array.from({ length: Math.ceil(W / 60) + 1 }, (_, i) => ({
            x: i * 60,
            y: y + 45 * Math.sin(i / 5 + wave),
          })),
        )
      }
    },
  },
  // Highlands: many short cliffs.
  {
    rock: true,
    paint: (t) =>
      void times((t.W * t.H) / 1.5e6, () => {
        const p = anywhere(t),
          a = t.rng() * Math.PI,
          r = 100 + t.rng() * 260
        const end = (s: number) => ({ x: p.x + s * Math.cos(a) * r, y: p.y + s * Math.sin(a) * r })
        t.line([end(-1), { x: p.x + 60, y: p.y - 40 }, end(1)], 55 + t.rng() * 65)
      }),
  },
]

// Join all towns, then close the open ground that nobody can reach.
function connect(t: Tools) {
  const { cells, cols, sites, W, H } = t
  const at = (p: Point) => Math.floor(p.y / tileSize) * cols + Math.floor(p.x / tileSize)
  const towns = [...sites, ...sites.map((p) => ({ x: W - p.x, y: H - p.y }))]
  for (;;) {
    const seen = new Uint8Array(cells.length),
      open = [at(towns[0])]
    seen[open[0]] = 1
    while (open.length) {
      const i = open.pop()!,
        x = i % cols
      for (const n of [x ? i - 1 : -1, x < cols - 1 ? i + 1 : -1, i - cols, i + cols])
        if (n >= 0 && n < cells.length && !cells[n] && !seen[n]) {
          seen[n] = 1
          open.push(n)
        }
    }
    const lost = towns.filter((p) => !seen[at(p)])
    if (!lost.length) {
      for (let i = 0; i < cells.length; i++) if (!seen[i]) cells[i] = 1
      return
    }
    const found = towns.filter((p) => seen[at(p)])
    const [a, z] = lost
      .flatMap((p) => found.map((q) => [p, q]))
      .sort(([a, b], [c, d]) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - d.x, c.y - d.y))[0]
    t.line([a, z], 120, 0)
  }
}

// The distance from each square to the nearest square of the other kind.
function depth({ cells, cols }: Tools) {
  const far = new Float32Array(cells.length)
  for (const kind of [0, 1]) {
    const d = Float32Array.from(cells, (c) => (c === kind ? 1e6 : 0))
    const pass = (order: 1 | -1) => {
      for (let k = 0; k < d.length; k++) {
        const i = order === 1 ? k : d.length - 1 - k,
          x = i % cols
        if (!d[i]) continue
        const side = order === 1 ? x > 0 : x < cols - 1,
          other = order === 1 ? x < cols - 1 : x > 0
        const up = i - cols * order
        const inside = up >= 0 && up < d.length
        if (side) d[i] = Math.min(d[i], d[i - order] + tileSize)
        if (inside) d[i] = Math.min(d[i], d[up] + tileSize)
        if (inside && side) d[i] = Math.min(d[i], d[up - order] + tileSize * 1.414)
        if (inside && other) d[i] = Math.min(d[i], d[up + order] + tileSize * 1.414)
      }
    }
    pass(1)
    pass(-1)
    for (let i = 0; i < d.length; i++) if (cells[i] === kind) far[i] = (d[i] - tileSize / 2) * (kind ? -1 : 1)
  }
  return far
}

export function makeGround(layout: number, plan: Plan): Ground {
  const { full = false, rock = false, paint } = recipes[layout - 1]
  const { W, H, sites } = plan
  const t = { ...plan, ...canvas(plan, full) }
  paint(t)
  // Every town has room for its buildings and supplies.
  for (const p of sites) t.line([p, p], rock ? 580 : 620, 0)
  connect(t)
  const { cols, rows } = t
  const far = depth(t)
  const gap = (p: Point) => {
    // Read only one half, so that both halves are exactly equal.
    const turn = p.x > W / 2 || (p.x === W / 2 && p.y > H / 2)
    const x = Math.floor((turn ? W - p.x : p.x) / tileSize),
      y = Math.floor((turn ? H - p.y : p.y) / tileSize)
    return far[Math.max(0, Math.min(y, rows - 1)) * cols + Math.max(0, Math.min(x, cols - 1))]
  }
  const clear = (a: Point, z: Point) => {
    const length = Math.hypot(z.x - a.x, z.y - a.y)
    for (let s = 0; s < length;) {
      const free = gap({ x: a.x + ((z.x - a.x) * s) / length, y: a.y + ((z.y - a.y) * s) / length })
      if (free <= 0) return false
      s += Math.max(12, free - 30)
    }
    return gap(z) > 0
  }

  // Larger squares for the long ways around water and rock.
  const C = Math.ceil(W / block),
    R = Math.ceil(H / block)
  const middle = (i: number) => ({ x: ((i % C) + 0.5) * block, y: (Math.floor(i / C) + 0.5) * block })
  const free = Uint8Array.from({ length: C * R }, (_, i) => (gap(middle(i)) > 18 ? 1 : 0))
  const index = (p: Point) =>
    Math.max(0, Math.min(Math.floor(p.y / block), R - 1)) * C +
    Math.max(0, Math.min(Math.floor(p.x / block), C - 1))
  const near = (i: number) => {
    const x = i % C,
      list: number[] = []
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const n = i + dx + dy * C
        if ((dx || dy) && x + dx >= 0 && x + dx < C && n >= 0 && n < C * R) list.push(n)
      }
    return list
  }
  const links: number[][] = []
  const linked = (i: number) => (links[i] ??= near(i).filter((n) => free[n] && clear(middle(i), middle(n))))
  // The nearest free square that is in sight.
  const entry = (p: Point) => {
    const own = index(p)
    let best = -1,
      least = Infinity
    for (const i of [own, ...near(own), ...near(own).flatMap(near)]) {
      if (!free[i]) continue
      const m = middle(i),
        d = Math.hypot(m.x - p.x, m.y - p.y)
      if (d < least && clear(p, m)) [best, least] = [i, d]
    }
    return best
  }
  // The way to a goal from every square. Goals that are close together share it.
  const ways = new Map<number, Uint32Array>()
  function wayTo(goal: number) {
    let cost = ways.get(goal)
    if (cost) ways.delete(goal)
    else {
      cost = new Uint32Array(C * R)
      cost[goal] = 1
      const open: number[][] = []
      open[1] = [goal]
      for (let f = 1; f < open.length; f++)
        for (const i of open[f] ?? []) {
          if (cost[i] !== f) continue
          for (const n of linked(i)) {
            const total = f + (Math.abs(n - i) === 1 || Math.abs(n - i) === C ? 10 : 14)
            if (cost[n] && cost[n] <= total) continue
            cost[n] = total
            ;(open[total] ??= []).push(n)
          }
        }
    }
    ways.set(goal, cost)
    if (ways.size > 200) ways.delete(ways.keys().next().value!)
    return cost
  }
  function step(p: Point, to: Point): Point {
    if (clear(p, to)) return to
    const start = entry(p),
      end = entry(to)
    if (start < 0 || end < 0) return { x: to.x, y: to.y }
    const shared = Math.floor(Math.floor(end / C) / 3) * 3 * C + C + Math.floor((end % C) / 3) * 3 + 1
    const goal = free[shared] && clear(middle(shared), middle(end)) ? shared : end
    const cost = wayTo(goal)
    let at = start,
      next = middle(start)
    for (let i = 0; i < 16 && at !== goal; i++) {
      at = linked(at).reduce((a, n) => (cost[n] && cost[n] < cost[a] ? n : a), at)
      const m = middle(at)
      if (!clear(p, m)) break
      next = m
    }
    // At the shared square, the last part of the way is a straight line.
    return at === goal && Math.hypot(next.x - p.x, next.y - p.y) < 25 ? { x: to.x, y: to.y } : next
  }
  return { rock, gap, step }
}
