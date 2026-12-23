import {
  type Battle,
  type Trace,
  type Kind,
  type Side,
  type Piece,
  type Point,
  type Material,
  type Options,
  stats,
  maxHp,
  type Research,
} from './catalog'

export function trace(b: Battle, e: Trace) {
  const events = (b.traces ??= [])
  if (events.length >= 70) events.shift()
  events.push(e)
}
export const W = 3600,
  H = 2880,
  tilt = 0.68,
  riverHalf = 94
export function river(y: number) {
  return W / 2 + Math.sin((y - H / 2) / 224) * 85 + Math.sin((y - H / 2) / 63) * 16
}
export function crossings(map: number) {
  return [[825, 2055], [1440], [525, 1440, 2355]][map]
}
export const onBridge = (p: Point, map: number) => crossings(map).some((y) => Math.abs(p.y - y) < 48)
export function water(p: Point, map: number) {
  return Math.abs(p.x - river(p.y)) < riverHalf && !onBridge(p, map)
}
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi))
export const opposite = (side: Side) => (side === 0 ? 1 : 0)
export function home(side: Side) {
  return side ? { x: W - 825, y: 995 } : { x: 825, y: H - 995 }
}
export function random(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
export type Deposit = Point & { id: number; key: Material; amount: number; sprite: number; size: number }
function generate(map: number) {
  const rand = random(254 + map * 181)
  const list: Deposit[] = []
  function add(x: number, y: number, key: Material) {
    if (
      x < 35 ||
      x > W / 2 - 246 ||
      y < 55 ||
      y > H - 25 ||
      list.some((r) => dist(r, { x, y }) < (key === 'wood' ? 33 : 59))
    )
      return
    const sprite =
      key === 'stone'
        ? 4
        : key === 'gold'
          ? 5
          : key === 'food'
            ? 3
            : rand() < [0.16, 0.61, 0.12][map]
              ? 2
              : rand() < [0.44, 0.32, 0.86][map]
                ? 1
                : 0
    const size = (key === 'wood' ? 126 : key === 'food' ? 72 : 90) * (0.76 + rand() * 0.4)
    for (const side of [0, 1])
      list.push({
        id: -list.length - 1,
        x: side ? W - x : x,
        y: side ? H - y : y,
        key,
        amount: key === 'wood' ? 180 : key === 'food' ? 320 : 600,
        sprite,
        size,
      })
  }
  function cluster(x: number, y: number, n: number, r: number, key: Material = 'wood') {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2,
        d = r * Math.sqrt(rand())
      add(x + Math.cos(a) * d, y + Math.sin(a) * d, key)
    }
  }
  const { x, y } = home(0)
  cluster(x - 407, y - 120, 41, 161)
  cluster(x + 378, y - 330, 36, 148)
  cluster(x - 310, y + 440, 34, 171)
  cluster(x + 277, y + 174, 13, 98, 'food')
  cluster(x - 261, y + 195, 12, 93, 'gold')
  cluster(x + 45, y - 385, 12, 90, 'stone')
  for (let i = 0; i < 23; i++) {
    const v = { x: rand() * 1540, y: rand() * H }
    if (dist(v, home(0)) > 740) cluster(v.x, v.y, 35, 100 + rand() * 130)
  }
  for (const [x, y] of [
    [1290, 955],
    [450, 545],
    [1350, 2480],
    [920, 350],
  ]) {
    cluster(x, y, 14, 132, 'gold')
    cluster(x - 180, y + 75, 10, 83, 'stone')
  }
  // Keep static node IDs stable across older saves.
  for (const [dx, dy, animal] of [
    [-65, 375, 1],
    [-124, 354, 1],
    [438, -70, 0],
    [490, -120, 0],
    [560, 210, 2],
    [-195, -438, 2],
  ]) {
    for (const sign of [1, -1]) {
      const at = home(sign === 1 ? 0 : 1)
      list.push({
        x: at.x + sign * dx,
        y: at.y + sign * dy,
        id: -list.length - 1,
        key: 'food',
        amount: [265, 180, 390][animal],
        sprite: 6 + animal,
        size: [74, 55, 65][animal],
      })
    }
  }
  return list
}
const terrains = [0, 1, 2].map(generate)
export const deposits = (b: Pick<Battle, 'options'>) => terrains[b.options.map]
export const remaining = (b: Battle, d: Deposit) => Math.max(0, d.amount - (b.taken[d.id] || 0))
export const sight = (p: Piece) =>
  p.kind === 'scout' || p.kind === 'beacon'
    ? 630
    : p.kind === 'trebuchet'
      ? 660
      : p.kind === 'borough'
        ? 530
        : p.kind === 'hall'
          ? 760
          : p.kind === 'tower' || p.kind === 'keep'
            ? 540
            : p.kind === 'knight'
              ? 455
              : 340
export function visible(b: Battle, side: Side, at: Point) {
  return b.pieces.some((p) => p.side === side && !p.sheltered && dist(p, at) <= sight(p))
}
export function spawn(b: Battle, side: Side, kind: Kind, at: Point, progress = 1) {
  const p: Piece = {
    id: b.nextId++,
    x: at.x,
    y: at.y,
    kind,
    side,
    hp: stats[kind].hp * (0.08 + 0.92 * progress),
    progress,
    queue: [],
    training: 0,
    cooldown: 0,
  }
  if (progress === 1) p.hp = maxHp(b, p)
  b.pieces.push(p)
  return p
}
function shrineSites(map: number) {
  const bridges = crossings(map)
  const y = bridges[bridges.length - 1] - 135
  const x = river(y) - 220
  return [
    { x, y, control: 0 },
    { x: W - x, y: H - y, control: 0 },
  ]
}
export function createBattle(options: Options): Battle {
  const imperial = options.start === 'Imperial',
    advanced = imperial || options.start === 'Stronghold',
    frontier = options.start === 'Frontier'
  const faction = (house: number) => ({
    house,
    age: imperial ? 3 : advanced ? 2 : 0,
    stock: imperial
      ? { food: 1450, wood: 1750, gold: 1350, stone: 1100 }
      : advanced
        ? { food: 950, wood: 1100, gold: 800, stone: 550 }
        : { food: 330, wood: 320, gold: 160, stone: 160 },
    research: (imperial ? ['tools', 'guards', 'halberds', 'marksmen', 'estates'] : []) as Research[],
    kills: 0,
    gathered: 0,
  })
  const b: Battle = {
    tick: 0,
    nextId: 1,
    options,
    pieces: [],
    taken: {},
    factions: [faction(options.house ?? 0), faction(options.rival ?? ((options.house ?? 0) + 1) % 3)],
    raid: 0,
    shrines: shrineSites(options.map),
  }
  for (const side of [0, 1] as const) {
    const { x, y } = home(side),
      sign = side ? -1 : 1
    const place = (kind: Kind, dx: number, dy: number) =>
      spawn(b, side, kind, { x: x + dx * sign, y: y + dy * sign })
    place('hall', 0, 0)
    if (!frontier) {
      place('house', -181, -130)
      place('mill', 220, 60)
      place('barracks', 232, -102)
      place('farm', -42, 248)
      place('sword', 300, 10)
      place('pike', 342, -4)
    }
    place(frontier ? 'scout' : 'knight', 376, 61)
    if (advanced) {
      place('keep', 122, -228)
      place('range', -76, -225)
      place('house', -182, 245)
      place('house', -45, 430)
      place('forge', -167, 408)
      place('market', 148, 315)
      place('stable', 395, 292)
      place('tower', 514, 35)
      place('medic', 290, -45)
      place('ram', 430, 50)
      for (let i = 0; i < 3; i++) {
        place('bowman', 354, -38 - i * 44)
        place('sword', 418, -16 - i * 44)
      }
    }
    if (imperial) {
      place('academy', -260, 38)
      place('workshop', 310, 455)
      place('trebuchet', 501, 140)
      place('gunner', 435, 138)
      place('gunner', 391, 133)
      place('scout', 516, -83)
      place('archer', 284, -21)
    }
    for (const [dx, dy, key] of [
      [120, 135, 'food'],
      [-205, 90, 'gold'],
      [-145, 45, 'wood'],
      [55, -145, 'stone'],
      [-121, 128, 'wood'],
      [60, 121, null],
    ] as const) {
      if (frontier && (key === 'stone' || dx === -121 || !key)) continue
      const w = place('worker', dx, dy)
      if (key) {
        const node = deposits(b)
          .filter((d) => d.key === key)
          .sort((a, c) => dist(a, w) - dist(c, w))[0]
        w.order = { type: 'target', id: node.id }
      }
    }
  }
  // Reserve a clear footprint at both river shrines without renumbering deposits.
  for (const d of deposits(b)) if (b.shrines?.some((s) => dist(s, d) < 112)) b.taken[d.id] = d.amount
  survey(b)
  return b
}

// A 30 × 24 grid travels with the save or network snapshot. Each row is a bit mask.
export const sector = 120
export function survey(b: Battle) {
  for (const p of b.pieces) {
    if (p.sheltered || p.progress < 1) continue
    const known = (b.factions[p.side].known ??= Array(24).fill(0))
    const r = sight(p)
    for (let y = Math.max(0, Math.floor((p.y - r) / sector)); y < 24 && y * sector < p.y + r; y++) {
      const dy = (y + 0.5) * sector - p.y
      if (Math.abs(dy) > r) continue
      const dx = Math.sqrt(r * r - dy * dy)
      const start = Math.max(0, Math.ceil((p.x - dx) / sector - 0.5))
      const end = Math.min(29, Math.floor((p.x + dx) / sector - 0.5))
      if (end >= start) known[y] |= ((1 << (end - start + 1)) - 1) << start
    }
  }
}
export function scoutingGoal(b: Battle, p: Piece) {
  const known = b.factions[p.side].known
  let best: Point | undefined,
    score = Infinity
  for (let row = 0; row < 24; row++)
    for (let col = 0; col < 30; col++) {
      if ((known?.[row] ?? 0) & (1 << col)) continue
      const to = { x: (col + 0.5) * sector, y: (row + 0.5) * sector }
      if (water(to, b.options.map)) continue
      const value = dist(p, to) + (Math.sign(p.x - river(p.y)) !== Math.sign(to.x - river(to.y)) ? 300 : 0)
      if (value < score) {
        score = value
        best = to
      }
    }
  return best
}

// Aim for the nearest viable bridge entrance, then cross along its centerline.
export function waypoint(p: Point, to: Point, map: number): Point {
  const bank = p.x - river(p.y),
    dest = to.x - river(to.y)
  const mid = crossings(map).reduce((best, y) =>
    Math.abs(y - p.y) + Math.abs(y - to.y) < Math.abs(best - p.y) + Math.abs(best - to.y) ? y : best,
  )
  const bridge = onBridge(p, map) ? crossings(map).find((y) => Math.abs(y - p.y) < 48)! : mid
  const exit = Math.sign(dest) || 1
  if (onBridge(p, map) && Math.abs(bank) < riverHalf + 50) {
    if (onBridge(to, map) && Math.abs(to.y - p.y) < 96) return to
    return { x: river(bridge) + exit * 180, y: bridge }
  }
  if (bank * dest <= 0 || water(to, map) || Math.abs(dest) < riverHalf) {
    return { x: river(bridge) + Math.sign(bank) * 133, y: bridge }
  }
  if (Math.abs(bank) < riverHalf + 45 && Math.abs(p.y - to.y) > 70) return { x: river(p.y) + exit * 185, y: to.y }
  return to
}
