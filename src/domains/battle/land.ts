import { align } from './layout'
import { makeGround, type Ground } from './tiles'
import { regions, type Material, type Options, type Point } from './catalog'

export function random(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const roadGap = (p: Point, a: Point, z: Point) => {
  const t = ((p.x - a.x) * (z.x - a.x) + (p.y - a.y) * (z.y - a.y)) / dist(a, z) ** 2
  const s = Math.max(0, Math.min(t, 1))
  return dist(p, { x: a.x + (z.x - a.x) * s, y: a.y + (z.y - a.y) * s })
}
export type Deposit = Point & { id: number; key: Material; amount: number; sprite: number; size: number }
// Each match makes its own land from its seed. The east bank is the west bank turned by half a turn, so both are equal.
export type Land = {
  seed: number
  map: number
  // An advanced start covers more ground with buildings.
  built: boolean
  W: number
  H: number
  river: (y: number) => number
  bridges: number[]
  // Town sites of the west bank, and the order in which each bank fills them. Unused sites are free to settle.
  sites: Point[]
  order: [Point[], Point[]]
  nodes?: Deposit[]
  // Layouts without the one river in the middle have tiles instead.
  ground?: Ground
}
export const rowHeight = 1296,
  maxCols = 4,
  maxRows = 10
export const landWidth = (cols: number) => 2160 * (cols + 1)

function survey({ map, layout = 0, seed = 0, size = 0, start, players }: Options): Land {
  const rng = random(seed ^ 0x2f6e2b1)
  const between = (a: number, z: number) => a + (z - a) * rng()
  const towns = Math.max(3, Math.ceil((players?.length ?? 2) / 2)),
    crowd = towns > 3 ? 1 : 0
  // Only the largest size uses the full area, so that older matches keep their land.
  const vast = size === 3
  const cols = Math.min(vast ? maxCols : 3, 1 + crowd + size)
  const rows = Math.min(vast ? maxRows : 8, Math.max(3, Math.ceil(towns / cols) + crowd) + [0, 1, 3, 7][size])
  const W = landWidth(cols),
    H = rowHeight * rows
  const bend = between(260, 520) * (rng() < 0.5 ? -1 : 1),
    sway = bend * between(0.2, 0.45) * (regions[map].sway ?? 1),
    ripple = between(60, 110),
    drift = ripple * between(0.1, 0.25)
  // Only odd waves, or the two banks would differ.
  const river = (y: number) =>
    W / 2 + Math.abs(sway) * Math.sin((y - H / 2) / bend) + drift * Math.sin((y - H / 2) / ripple)

  // Tall maps repeat the bridges. Each bridge has a twin at the same distance from the other end.
  const parts = Math.max(1, Math.round(H / 4800))
  const all = Array.from({ length: parts }, (_, i) =>
    [
      ...regions[map].bridges,
      ...(regions[map].middle ? [0.5] : []),
      ...regions[map].bridges.map((f) => 1 - f).reverse(),
    ].map((f) => (i + f) / parts),
  ).flat()
  const north = all
    .slice(0, Math.floor(all.length / 2))
    .map((f) => Math.round((f + between(-0.08, 0.08) / parts) * H))
  const bridges = [...north, ...(all.length % 2 ? [H / 2] : []), ...north.map((y) => H - y).reverse()]

  const near = 740,
    far = W / 2 - 1130
  const sites = Array.from({ length: rows * cols }, (_, i) => {
    const x = cols > 1 ? near + ((far - near) * (i % cols)) / (cols - 1) + between(-60, 60) : between(near, far)
    const y = (Math.floor(i / cols) + 0.5) * rowHeight + between(-90, 90)
    return {
      x: Math.round(Math.max(near - 20, Math.min(x, far + 20))),
      y: Math.round(Math.max(640, Math.min(y, H - 640))),
    }
  })
  // Allies settle around one random site, so that they can help each other.
  const settle = (bank: Point[]) => {
    const first = bank[Math.floor(rng() * bank.length)]
    return [...bank].sort((a, z) => dist(a, first) - dist(z, first))
  }
  const order: Land['order'] = [settle(sites), settle(sites.map((p) => ({ x: W - p.x, y: H - p.y })))]
  const built = start === 'Stronghold' || start === 'Imperial'
  if (!layout) return { seed, map, built, W, H, river, bridges, sites, order }
  const ground = makeGround(layout, { W, H, bands: rows, rowHeight, sites, rng: random(seed ^ 0x51ab3c9) })
  return { seed, map, built, W, H, river: () => W / 2, bridges: [], sites, order, ground }
}

const amounts = { wood: 300, food: 400, stone: 810, gold: 1500 }
// Where createBattle puts the buildings of an advanced start. Mines must not lie there.
const quarter = (
  [
    ['keep', 75, -288],
    ['range', -127, -261],
    ['house', -8, 463],
    ['forge', -162, 432],
    ['market', 151, 341],
    ['stable', 418, 278],
    ['tower', 514, 35],
    ['barracks', 257, -158],
    ['academy', -234, 60],
    ['workshop', 312, 462],
  ] as const
).map(([kind, x, y]) => {
  const at = align({ x: 0, y: 0 }, kind, { x, y })
  return [at.x, at.y]
})
const patch = [
  [-55, -10],
  [25, -50],
  [55, 30],
  [-20, 60],
]
export function nodesOf(land: Land) {
  if (land.nodes) return land.nodes
  const { map, built, W, H, river, bridges, sites, ground } = land
  // How much room a place has before the water. Nodes stay on the west half, and their twins fill the other.
  const room = (x: number, y: number) =>
    ground ? Math.min(W / 2 - 45 - x, ground.gap({ x, y }) - 60) : river(y) - 246 - x
  const rng = random(land.seed ^ 0x6a09e67)
  const list: Deposit[] = []
  // A map of squares, so that each new node only looks at its neighbors.
  const squares = new Map<number, Point[]>()
  const square = (x: number, y: number) => Math.floor(y / 80) * 200 + Math.floor(x / 80)
  function put(x: number, y: number, key: Material, sprite: number, size: number, amount = amounts[key]) {
    for (const side of [0, 1])
      list.push({ id: -list.length - 1, x: side ? W - x : x, y: side ? H - y : y, key, amount, sprite, size })
    const i = square(x, y)
    if (!squares.has(i)) squares.set(i, [])
    squares.get(i)!.push({ x, y })
  }
  function add(x: number, y: number, key: Material) {
    const gap = key === 'wood' ? 42 : 74
    if (x < 35 || room(x, y) < 0 || y < 55 || y > H - 55) return
    for (let dy = -80; dy <= 80; dy += 80)
      for (let dx = -80; dx <= 80; dx += 80)
        if (squares.get(square(x + dx, y + dy))?.some((r) => dist(r, { x, y }) < gap)) return
    const tree = rng() < regions[map].trees[0] ? 2 : rng() < regions[map].trees[1] ? 1 : 0
    const sprite = key === 'stone' ? 4 : key === 'gold' ? 5 : key === 'food' ? 3 : tree
    put(x, y, key, sprite, (key === 'wood' ? 114 : key === 'food' ? 72 : 90) * (0.76 + rng() * 0.4))
  }
  function cluster(at: Point, n: number, r: number, key: Material, open?: (p: Point) => boolean) {
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2,
        d = r * Math.sqrt(rng())
      const p = { x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d }
      if (!open || open(p)) add(p.x, p.y, key)
    }
  }
  const free = (p: Point) =>
    sites.every((s) => quarter.every(([dx, dy]) => dist(p, { x: s.x + dx, y: s.y + dy }) > 100))
  function grow(at: Point, n: number, r: number) {
    for (let i = 0, end = list.length + 2 * n; i < 900 && list.length < end; i++)
      cluster(at, 1, built ? r + 40 : r, 'wood', built ? free : undefined)
  }
  // Each town gets the same supplies at the same distances, but in a different order around it.
  const taken: (Point & { key: string })[] = []
  const supplies = (site: Point) => {
    const turn = rng() * Math.PI * 2
    const around = Object.entries({ gold: 470, stone: 470, food: 470, wood: 500, grove: 530, deer: 540 })
    for (let i = 5; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[around[i], around[j]] = [around[j], around[i]]
    }
    const spots = around.map(([key, r], i) => {
      const angle = turn + (i * Math.PI) / 3
      return { key, x: site.x + Math.cos(angle) * r, y: site.y + Math.sin(angle) * r }
    })
    // The room between these supplies and the river, the map edge and the supplies of other towns.
    const space = Math.min(
      ...spots.flatMap((p) => [
        p.x - 35,
        p.y - 55,
        H - 55 - p.y,
        ...(ground
          ? // Every mine of the patch needs dry ground. The wood can lie at the edge.
            patch.map(
              ([dx, dy]) => room(p.x + dx, p.y + dy) * 9 + (p.key === 'wood' || p.key === 'grove' ? 400 : 0),
            )
          : [-150, 0, 150].map((dy) => room(p.x, p.y + dy))),
        ...taken.map((q) => dist(p, q) - 150),
        ...(built && p.key !== 'wood' && p.key !== 'grove'
          ? quarter.map(([dx, dy]) => dist(p, { x: site.x + dx, y: site.y + dy }) + (p.key === 'deer' ? 45 : -25))
          : []),
      ]),
    )
    return { spots, room: space }
  }
  for (const site of sites) {
    let best = supplies(site)
    for (let i = 0; i < 1500 && best.room < 150; i++) {
      const next = supplies(site)
      if (next.room > best.room) best = next
    }
    taken.push(...best.spots)
    for (const p of best.spots)
      if (p.key === 'deer') put(p.x, p.y, 'food', 6, 62, 300)
      else if (p.key !== 'wood' && p.key !== 'grove')
        for (const [dx, dy] of patch) add(p.x + dx, p.y + dy, p.key as Material)
    for (const [dx, dy, sprite] of [
      [120, 220, 7],
      [62, 240, 7],
      [-235, -38, 8],
    ])
      put(site.x + dx, site.y + dy, 'food', sprite, 62, 300)
  }
  // Trees come last, so that they never take the place of a mine.
  for (const p of taken)
    if (p.key === 'wood') grow(p, 22, 150)
    else if (p.key === 'grove') grow(p, 14, 125)
  // Wild land between the towns. Roads stay open, so that no forest can close off a town.
  const ways = bridges.map((y) => ({ x: river(y), y }))
  const roads = sites.flatMap((a) =>
    (ground ? sites.filter((p) => p !== a) : [...ways])
      .sort((p, q) => dist(a, p) - dist(a, q))
      .slice(0, 2)
      .map((z) => [a, z]),
  )
  const open = (p: Point) =>
    ways.every((w) => dist(w, p) > 330) &&
    sites.every((s) => dist(s, p) > 640) &&
    roads.every(([a, z]) => roadGap(p, a, z) > 80)
  const count = Math.round((W * H) / 330000)
  const { forest = 1, mines = 1 } = regions[map]
  for (let i = 0; i < count; i++) {
    const at = { x: 60 + rng() * (W / 2 - 330), y: 60 + rng() * (H - 120) }
    const kind = i % 6
    if (kind === 0) cluster(at, 12 * mines, 90 * Math.sqrt(mines), 'gold', open)
    else if (kind === 1) cluster(at, 10 * mines, 90 * Math.sqrt(mines), 'stone', open)
    else if (kind === 2) {
      cluster(at, 6, 80, 'food', open)
      const deer = { x: at.x + 130, y: at.y }
      if (room(deer.x, deer.y) > 14 && open(deer)) put(deer.x, deer.y, 'food', 6, 62, 300)
    } else {
      const r = 110 + rng() * 170
      cluster(at, Math.round((r * r * forest) / 620), r, 'wood', open)
    }
  }
  return (land.nodes = list)
}

// Clients read a new copy of the match from the network many times each second, so keep the land by its settings too.
const known = new WeakMap<Options, Land>(),
  lands = new Map<string, Land>()
export function landOf(options: Options) {
  if (options.size === undefined) return
  let land = known.get(options)
  if (land) return land
  const key = [
    options.map,
    options.seed,
    options.size,
    options.layout,
    options.start,
    options.players?.length,
  ].join()
  land = lands.get(key) ?? survey(options)
  lands.delete(key)
  lands.set(key, land)
  if (lands.size > 16) lands.delete(lands.keys().next().value!)
  known.set(options, land)
  return land
}
