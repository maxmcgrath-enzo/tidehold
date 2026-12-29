import {
  allied,
  type Battle,
  type Camp,
  type Pack,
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
  type Faction,
  isTroop,
  neutral,
  packs,
  items,
} from './catalog'
import {
  type Deposit,
  dist,
  landOf,
  landWidth,
  maxCols,
  maxRows,
  nodesOf,
  random,
  roadGap,
  rowHeight,
} from './land'
export { type Deposit, dist, random }

import { align } from './layout'

export function trace(b: Battle, e: Trace) {
  const events = (b.traces ??= [])
  if (events.length >= 70) events.shift()
  events.push(e)
}
export const W = 3600,
  H = 2880,
  tilt = 0.68,
  riverHalf = 94
// Seeded matches from before the random land use this width.
const wide = 4320
export const maxWidth = landWidth(maxCols),
  maxHeight = rowHeight * maxRows
export const worldWidth = (b: Board) => landOf(b.options)?.W ?? (b.options.seed === undefined ? W : wide)
export function river(y: number, map?: number | Board) {
  const land = typeof map === 'object' ? landOf(map.options) : undefined
  if (land) return land.river(y)
  const center = typeof map === 'object' && map.options.seed !== undefined ? worldHeight(map) / 2 : H / 2
  const width = typeof map === 'object' ? worldWidth(map) : W
  return width / 2 + Math.sin((y - center) / 224) * 85 + Math.sin((y - center) / 63) * 16
}
type Board = Pick<Battle, 'options'>
const rowCount = (b: Board) =>
  Math.max(b.options.seed === undefined ? 1 : 3, Math.ceil((b.options.players?.length ?? 2) / 2))
const heightFor = (rows: number, large = false) => (large ? 1296 * rows : Math.max(H, 1200 * rows))
export const worldHeight = (b: Board) =>
  landOf(b.options)?.H ?? heightFor(rowCount(b), b.options.seed !== undefined)
const bridges = [[825, 2055], [1440], [525, 1440, 2355]]
export function crossings(map: number | Board) {
  if (typeof map === 'number') return bridges[map]
  const land = landOf(map.options)
  if (land) return land.bridges
  const size = worldHeight(map)
  const base = bridges[map.options.map]
  if (size === H) return base
  // A very tall map repeats the bridges, or the way to the other bank becomes too long.
  const parts = Math.max(1, Math.round(size / 4800))
  return Array.from({ length: parts }, (_, i) => base.map((y) => Math.round(((i + y / H) * size) / parts))).flat()
}
export const onBridge = (p: Point, map: number | Board) => crossings(map).some((y) => Math.abs(p.y - y) < 48)
export function water(p: Point, map: number | Board) {
  const tiles = ground(map)
  return tiles ? tiles.gap(p) <= 0 : Math.abs(p.x - river(p.y, map)) < riverHalf && !onBridge(p, map)
}
export const ground = (map: number | Board) => (typeof map === 'object' ? landOf(map.options)?.ground : undefined)
// The distance to the water or the rock. A bridge counts as water here.
export const shore = (p: Point, map: Board) => ground(map)?.gap(p) ?? Math.abs(p.x - river(p.y, map)) - riverHalf
// The nearest place with this much dry ground around it.
export function dryPlace(p: Point, map: Board, gap: number): Point {
  for (let r = 0; r < 3000; r += 20)
    for (let i = 0; i < (r ? 16 : 1); i++) {
      const at = { x: p.x + Math.cos((i * Math.PI) / 8) * r, y: p.y + Math.sin((i * Math.PI) / 8) * r }
      const inside = at.x > 20 && at.y > 20 && at.x < worldWidth(map) - 20 && at.y < worldHeight(map) - 20
      if (inside && shore(at, map) > gap) return at
    }
  return p
}
// True if both places are on the same side of the water.
export const sameBank = (a: Point, z: Point, map: Board) => {
  const tiles = ground(map)
  return tiles ? tiles.step(a, z) === z : (a.x - river(a.y, map)) * (z.x - river(z.y, map)) > 0
}
// The nearest dry ground for an order that points into the river.
export function ashore(p: Point, map: number | Board): Point {
  if (!water(p, map)) return p
  if (ground(map)) return dryPlace(p, map as Board, 12)
  const mid = river(p.y, map)
  return { x: mid + (p.x < mid ? -1 : 1) * (riverHalf + 14), y: p.y }
}
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi))
export const opposite = (side: Side) => (side === 0 ? 1 : 0)
// Keep each alliance together along one bank whenever its size permits.
function rank(options: Options, side: Side) {
  const players = options.players!
  const groups = new Map<number, number[]>()
  players.forEach((p, i) => {
    const team = p.team || -i - 1
    if (!groups.has(team)) groups.set(team, [])
    groups.get(team)!.push(i)
  })
  const banks: number[][] = [[], []]
  const rows = Math.ceil(players.length / 2)
  for (const group of [...groups.values()].sort((a, z) => z.length - a.length)) {
    const n = banks[0].length <= banks[1].length ? 0 : 1
    for (const i of group) banks[banks[n].length < rows ? n : 1 - n].push(i)
  }
  const east = banks[1].includes(side)
  return { east, row: banks[+east].indexOf(side), rows }
}
function camp(row: number, rows: number, large = false) {
  return {
    x: large ? (row % 2 ? 1060 : 800) : row % 2 ? 880 : 670,
    y: Math.round((heightFor(rows, large) * (row + 0.5)) / rows) - 50,
  }
}
export function home(side: Side, b?: Pick<Battle, 'options'>) {
  if (b && b.options.seed !== undefined) {
    const { seed, players } = b.options
    const slot = players ? rank(b.options, side) : { east: side === 1, row: 0 }
    const east = slot.east !== !!(seed & 1)
    const land = landOf(b.options)
    if (land) return { ...land.order[+east][slot.row] }
    const rows = rowCount(b)
    // Shuffle each bank independently, leaving allies together and unused camps vacant.
    const rng = random(seed ^ (east ? 0x72743c5d : 0x8525ef21))
    const slots = Array.from({ length: rows }, (_, i) => i)
    for (let i = rows - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[slots[i], slots[j]] = [slots[j], slots[i]]
    }
    const { x, y } = camp(slots[slot.row], rows, true)
    return east ? { x: worldWidth(b) - x, y: worldHeight(b) - y } : { x, y }
  }
  if ((b?.options.players?.length ?? 0) > 2) {
    const { east, row, rows } = rank(b!.options, side)
    const { x, y } = camp(row, rows)
    return east ? { x: W - x, y: heightFor(rows) - y } : { x, y }
  }
  return side ? { x: W - 825, y: 995 } : { x: 825, y: H - 995 }
}
function generate(map: number, rows: number, W: number) {
  const large = W === wide
  const H = heightFor(rows, large)
  const rand = random(254 + map * 181)
  const list: Deposit[] = []
  const yieldPerNode = large
    ? { wood: 300, food: 400, stone: 810, gold: 1500 }
    : { wood: 180, food: 320, stone: 600, gold: 600 }
  function add(x: number, y: number, key: Material) {
    const gap = key === 'wood' ? (large ? 42 : 33) : large ? 74 : 59
    if (x < 35 || x > W / 2 - 246 || y < 55 || y > H - 25 || list.some((r) => dist(r, { x, y }) < gap)) return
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
    const size = (key === 'wood' ? (large ? 114 : 126) : key === 'food' ? 72 : 90) * (0.76 + rand() * 0.4)
    for (const side of [0, 1])
      list.push({
        id: -list.length - 1,
        x: side ? W - x : x,
        y: side ? H - y : y,
        key,
        amount: yieldPerNode[key],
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
  if (rows > 1) {
    for (let row = 0; row < rows; row++) {
      const { x, y } = camp(row, rows, large)
      if (large) {
        // Equal starting supplies. Leave walking lanes between the mines and the town.
        for (const [dx, dy] of [
          [-435, 190],
          [-344, 160],
          [-301, 261],
          [-415, 306],
        ])
          add(x + dx, y + dy, 'gold')
        for (const [dx, dy] of [
          [-415, -334],
          [-342, -416],
          [-271, -323],
          [-368, -251],
        ])
          add(x + dx, y + dy, 'stone')
        for (const [dx, dy] of [
          [248, 187],
          [321, 131],
          [407, 158],
          [297, 246],
        ])
          add(x + dx, y + dy, 'food')
        cluster(x - 500, y - 5, 48, 158)
        cluster(x + 537, y - 210, 24, 124)
        cluster(1630, y + 275, 19, 135)
        cluster(1700, y - 360, 11, 90, 'gold')
        cluster(1450, y - 470, 9, 86, 'stone')
        cluster(310, y + 435, 29, 160)
      } else {
        cluster(x - 456, y - 32, 44, 150)
        cluster(x - 285, y + 175, 14, 78, 'gold')
        cluster(x - 335, y - 234, 13, 80, 'stone')
        cluster(x + 280, y + 165, 12, 78, 'food')
        cluster(x + 525, y - 225, 20, 100)
      }
      for (const sign of [1, -1])
        for (const [dx, dy, sprite] of [
          [120, 220, 7],
          [large ? 62 : 55, 240, 7],
          [545, 230, 6],
          [-235, -38, 8],
        ]) {
          list.push({
            x: sign === 1 ? x + dx : W - x - dx,
            y: sign === 1 ? y + dy : H - y - dy,
            id: -list.length - 1,
            key: 'food',
            amount: large ? 300 : 240,
            sprite,
            size: 62,
          })
        }
    }
    return list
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
const terrains = new Map<number, Deposit[]>()
export function deposits(b: Pick<Battle, 'options'>) {
  const land = landOf(b.options)
  if (land) return nodesOf(land)
  const { map } = b.options
  const rows = rowCount(b)
  const key = worldWidth(b) * 100 + map * 10 + rows
  if (!terrains.has(key)) terrains.set(key, generate(map, rows, worldWidth(b)))
  return terrains.get(key)!
}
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
// Pieces stand in the order of their numbers, so a lookup does not read them all.
export function pieceOf(b: Battle, id?: number) {
  if (!id || id < 0) return
  let lo = 0,
    hi = b.pieces.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (b.pieces[mid].id < id) lo = mid + 1
    else hi = mid
  }
  return b.pieces[lo]?.id === id ? b.pieces[lo] : undefined
}
export function visible(b: Battle, side: Side, at: Point) {
  return b.pieces.some((p) => allied(b, p.side, side) && !p.sheltered && dist(p, at) <= sight(p))
}
// Enemy buildings as this side last saw them, with the look of their owner at that time.
export type Sighting = { piece: Piece; faction: Faction }
export type Sightings = Map<number, Sighting>
export function remember(b: Battle, side: Side, seen: Piece[], memory: Sightings) {
  for (const [id, { piece }] of memory)
    if (b.factions[piece.side].defeated || visible(b, side, piece)) memory.delete(id)
  for (const p of seen) {
    if (isTroop(p.kind) || allied(b, p.side, side)) continue
    const f = b.factions[p.side]
    memory.set(p.id, {
      piece: { ...p, queue: [], training: 0, cooldown: 0, hit: undefined, healed: undefined, windup: undefined },
      faction: { ...f, research: [...f.research] },
    })
  }
}
// Use the same view for the map, hit testing, sounds and camera shortcuts.
export function observations(b: Battle, side: Side, memory: Sightings) {
  const allies = b.pieces.filter((p) => !p.sheltered && allied(b, side, p.side))
  // Each map square lists the allies that can see a part of it, so far places need no check.
  const eyes = new Map<number, { x: number; y: number; r: number }[]>()
  const square = (n: number) => Math.floor(n / 300)
  for (const p of allies) {
    const eye = { x: p.x, y: p.y, r: sight(p) }
    for (let y = square(p.y - eye.r); y <= square(p.y + eye.r); y++)
      for (let x = square(p.x - eye.r); x <= square(p.x + eye.r); x++) {
        const list = eyes.get(y * 1000 + x)
        if (list) list.push(eye)
        else eyes.set(y * 1000 + x, [eye])
      }
  }
  const inSight = (at: Point) => !!eyes.get(square(at.y) * 1000 + square(at.x))?.some((p) => dist(p, at) <= p.r)
  const units = b.pieces.filter((p) => !p.sheltered && (p.side === side || inSight(p)))
  remember(b, side, units, memory)
  const inView = new Set(units.map((p) => p.id))
  const recalled = [...memory.values()].map((m) => m.piece).filter((p) => !inView.has(p.id))
  const nodes = deposits(b).filter((d) => remaining(b, d) && (explored(b, side, d) || inSight(d)))
  return { units, things: [...nodes, ...units, ...recalled] }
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
function shrineSites(map: Board) {
  const H = worldHeight(map)
  if (ground(map)) {
    const at = dryPlace({ x: worldWidth(map) / 2 - 260, y: H * 0.36 }, map, 130)
    return [
      { ...at, control: 0 },
      { x: worldWidth(map) - at.x, y: H - at.y, control: 0 },
    ]
  }
  const bridges = crossings(map)
  const y = bridges[bridges.length - 1] - 135
  const x = river(y, map) - 220
  return [
    { x, y, control: 0 },
    { x: worldWidth(map) - x, y: H - y, control: 0 },
  ]
}
function travel(b: Battle, from: Point, to: Point) {
  if (ground(b) || sameBank(from, to, b)) return dist(from, to)
  return Math.min(...crossings(b).map((y) => dist(from, { x: river(y, b), y }) + dist({ x: river(y, b), y }, to)))
}
function populate(b: Battle, { x, y, pack, item }: Camp, camp?: number) {
  packs[pack].troops.forEach((kind, i) => {
    const p = spawn(b, neutral, kind, {
      x: x + (i ? (i % 2 ? -48 : 48) : 0),
      y: y + (i ? 34 + 44 * Math.floor((i - 1) / 2) : 0),
    })
    p.stance = 'Defensive'
    if (camp !== undefined) p.camp = camp
    if (!i) p.item = item
  })
}
// Five minutes after a camp falls, new creatures come, but never next to a commander's pieces.
export function repopulate(b: Battle) {
  const alive = new Set(b.pieces.map((p) => p.camp))
  b.camps?.forEach((camp, i) => {
    if (alive.has(i)) return
    camp.due ??= b.tick + 3000
    if (b.tick < camp.due || b.pieces.some((p) => p.side !== neutral && dist(p, camp) < 600)) return
    camp.due = undefined
    populate(b, camp, i)
  })
}
// Camps come in mirrored pairs with equal items. The dragon lies equally far from both banks' towns.
function placeCamps(b: Battle) {
  const W = worldWidth(b),
    H = worldHeight(b),
    large = b.options.seed !== undefined
  const rows = rowCount(b)
  const mirror = (p: Point) => ({ x: W - p.x, y: H - p.y })
  const land = landOf(b.options),
    rng = random((b.options.seed ?? 0) ^ 0x3c6ef37)
  const west = land
    ? land.sites
    : rows > 1
      ? Array.from({ length: rows }, (_, row) => camp(row, rows, large))
      : [home(0)]
  const east = west.map(mirror)
  const homes = [...west, ...east]
  const nodes = deposits(b)
    .filter((d) => remaining(b, d))
    .map((d) => ({ x: d.x, y: d.y, gap: homes.some((h) => dist(h, d) < 600) ? 215 : 85 }))
  const roads = homes.flatMap((h) => crossings(b).map((y) => [h, { x: river(y, b), y }]))
  const taken: Point[] = []
  const open = (p: Point) =>
    shore(p, b) > 100 &&
    homes.every((h) => dist(h, p) > 560) &&
    b.shrines!.every((s) => dist(s, p) > 320) &&
    roads.every(([a, z]) => roadGap(p, a, z) > 150) &&
    b.pieces.every((q) => dist(q, p) > (isTroop(q.kind) ? 250 : 380)) &&
    nodes.every((d) => dist(d, p) > d.gap)
  const spots: Point[] = []
  const gap = land ? 60 : 40
  for (let x = 120; x <= W - 120; x += gap)
    for (let y = 120; y <= H - 120; y += gap) if (open({ x, y })) spots.push({ x, y })
  const twins = spots.filter((p) => p.x <= W / 2 && open(mirror(p)))
  // Forest covers most of the wild land, so there a camp stands in a clearing. Settled towns keep all their trees.
  const towns = b.factions.map((_, i) => home(i, b))
  const wild: Point[] = []
  if (land) {
    const mines = deposits(b).filter((d) => d.key !== 'wood')
    const ways = towns.flatMap((h) =>
      crossings(b)
        .map((y) => ({ x: river(y, b), y }))
        .sort((p, q) => dist(h, p) - dist(h, q))
        .slice(0, 2)
        .map((z) => [h, z]),
    )
    const quiet = (p: Point) =>
      towns.every((h) => dist(h, p) > 810) && ways.every(([a, z]) => roadGap(p, a, z) > 150)
    for (let x = 120; x < W / 2; x += gap)
      for (let y = 120; y <= H - 120; y += gap) {
        const p = { x, y }
        if (
          (ground(b) || x < river(y, b)) &&
          shore(p, b) > 100 &&
          b.shrines!.every((s) => dist(s, p) > 320) &&
          quiet(p) &&
          quiet(mirror(p)) &&
          mines.every((d) => dist(d, p) > 110)
        )
          wild.push(p)
      }
  }
  const pick = (score: (p: Point) => number, paired: boolean, from = paired ? twins : spots) => {
    let best: Point | undefined
    let least = Infinity
    for (const p of from) {
      if (taken.some((t) => dist(t, p) < 440)) continue
      const n = score(p)
      if (n < least) [best, least] = [p, n]
    }
    if (best) taken.push(best, ...(paired ? [mirror(best)] : []))
    return best
  }
  // On random land the camps become stronger with the distance from the nearest commander.
  const strength = (p: Point): Pack => {
    const gap = Math.min(...towns.map((h) => dist(h, p)))
    return gap < 1200 ? 'weak' : gap < 2200 ? 'troll' : 'golem'
  }
  const settle = (at: Point | undefined, base: Pack, item: number, paired = true) => {
    if (!at) return
    const any = <T>(list: T[]) => list[Math.floor(rng() * list.length)]
    let pack = base,
      last: number | undefined
    for (const { x, y } of paired ? [at, mirror(at)] : [at]) {
      if (land) {
        // Random land takes any pack and any item of the right strength. Twins of equal strength are the same.
        const { tier } = packs[base === 'dragon' ? base : strength({ x, y })]
        if (tier !== last) {
          pack = any((Object.keys(packs) as Pack[]).filter((k) => packs[k].tier === tier))
          item = any([...items.keys()].filter((i) => items[i].tier === tier))
          last = tier
        }
      }
      const camp: Camp = { x, y, pack, item }
      if (land) for (const d of deposits(b)) if (d.key === 'wood' && dist(camp, d) < 100) b.taken[d.id] = d.amount
      if (land) (b.camps ??= []).push(camp)
      populate(b, camp, land && b.camps!.length - 1)
    }
  }
  const seed = land ? Math.floor(rng() * 12) : b.factions.reduce((n, f) => n + f.house, b.options.map)
  // Random land also moves the camps a little.
  const stray = () => (land ? rng() * 260 : 0)
  west.forEach((h, i) => {
    const at = pick((p) => Math.abs(dist(h, p) - 650) + stray(), true)
    settle(at, 'weak', (seed + i) % 4)
  })
  const nearest = (towns: Point[], p: Point) => Math.min(...towns.map((h) => travel(b, h, p)))
  const lair = pick(
    (p) => Math.abs(nearest(west, p) - nearest(east, p)) + dist(p, { x: W / 2, y: H / 2 }) / 4,
    false,
    land ? [...spots, ...wild, ...wild.map(mirror)] : spots,
  )
  settle(lair, 'dragon', 7, false)
  const pairs = Math.max(2, rows - 1)
  for (let i = 0; i < pairs; i++) {
    const at = pick(
      (p) => dist(p, { x: W / 2 - 450, y: (H * (i + 0.5)) / pairs }) + stray(),
      true,
      land ? [...twins, ...wild] : twins,
    )
    settle(at, i % 2 ? 'golem' : 'troll', 4 + ((seed + i) % 3))
  }
  if (!land) return
  // Guards hold each free town site, so a new settlement must be won first.
  west.forEach((h, i) => {
    for (const site of [h, mirror(h)]) {
      if (towns.some((t) => dist(t, site) < 300)) continue
      settle(site, i % 7 === 6 ? 'dragon' : 'troll', 0, false)
      taken.push(site)
    }
  })
  const area = W * H
  if (area > 4e7)
    settle(
      pick((p) => Math.abs(p.x - W / 4) + stray() * 9, true, wild),
      'dragon',
      7,
    )
  // Each wild shrine pays one resource, and creatures guard it.
  for (let i = 0; i < Math.max(2, Math.round(area / 1.6e7)); i++) {
    const at = pick(() => rng(), true, wild)
    if (!at) break
    const key = (['wood', 'food', 'stone', 'gold'] as const)[i % 4]
    for (const site of [at, mirror(at)]) {
      b.shrines!.push({ ...site, control: 0, key })
      for (const d of deposits(b)) if (dist(site, d) < 112) b.taken[d.id] = d.amount
    }
    settle(at, 'troll', 0)
  }
  for (let i = 0; i < Math.round(area / 4e6); i++) {
    const at = pick(() => rng(), true, wild)
    if (!at) break
    settle(at, 'troll', 0)
  }
}
export function newMatch(options: Options) {
  return createBattle({
    ...options,
    start: options.start ?? 'Frontier',
    seed: options.seed ?? Math.floor(Math.random() * 0x100000000),
    size: options.size ?? 0,
  })
}

// Campaign scenarios and older instant-duel clients use the original fixed geography and have no camps.
export function createBattle(
  options: Options,
  camps = !!options.players || options.difficulty !== 'Duel',
): Battle {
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
        : options.seed !== undefined
          ? { food: 180, wood: 220, gold: 40, stone: 160 }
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
    factions: options.players?.map((v) => faction(v.house)) ?? [
      faction(options.house ?? 0),
      faction(options.rival ?? ((options.house ?? 0) + 1) % 3),
    ],
    shrines: shrineSites({ options }),
  }
  for (const side of b.factions.keys()) {
    const { x, y } = home(side, b),
      sign = x > worldWidth(b) / 2 ? -1 : 1
    const grid = options.seed !== undefined
    const place = (kind: Kind, dx: number, dy: number) => {
      const offset = grid && !isTroop(kind) ? align({ x: 0, y: 0 }, kind, { x: dx, y: dy }) : { x: dx, y: dy }
      return spawn(b, side, kind, { x: x + offset.x * sign, y: y + offset.y * sign })
    }
    place('hall', 0, 0)
    if (!frontier) {
      place('house', grid ? -240 : -206, grid ? -144 : -112)
      place('mill', 220, 24)
      place('barracks', 257, -158)
      place('farm', -26, 239)
      place('sword', 300, 10)
      place('pike', 342, -4)
    }
    place(frontier ? 'scout' : 'knight', 376, 61)
    if (advanced) {
      place('keep', 75, grid ? -288 : -255)
      place('range', -127, -261)
      place('house', -170, 258)
      place('house', -8, 463)
      place('forge', -162, 432)
      place('market', 151, 341)
      place('stable', 418, 278)
      place('tower', 514, 35)
      place('medic', 301, -66)
      place('ram', 430, 50)
      for (let i = 0; i < 3; i++) {
        place('bowman', 354, -38 - i * 44)
        place('sword', 418, -16 - i * 44)
      }
    }
    if (imperial) {
      place('academy', -234, 60)
      place('workshop', 312, 462)
      place('trebuchet', 501, 140)
      place('gunner', 452, 110)
      place('gunner', 401, 110)
      place('scout', 492, -29)
      place('archer', 345, 94)
    }
    // Clear paths around the starting town before assigning workers. Keep deposit IDs stable for saves.
    const town = b.pieces.filter((p) => p.side === side && !isTroop(p.kind))
    for (const d of deposits(b))
      if (town.some((p) => dist(d, p) < stats[p.kind].radius + 29)) b.taken[d.id] = d.amount
    if (!advanced && options.seed !== undefined) {
      for (const dx of [-87, -29, 29, 87]) place('worker', dx, 131 * sign)
      continue
    }
    for (const [dx, dy, key] of [
      [120, 135, 'food'],
      [-170, 141, 'gold'],
      [-145, 45, 'wood'],
      [55, -145, 'stone'],
      [-100, 105, 'wood'],
      [60, 121, null],
    ] as const) {
      if (frontier && (key === 'stone' || dx === -100 || !key)) continue
      const w = place('worker', dx, dy)
      if (key) {
        const node = deposits(b)
          .filter((d) => d.key === key && remaining(b, d))
          .sort((a, c) => dist(a, w) - dist(c, w))[0]
        w.order = { type: 'target', id: node.id }
      }
    }
  }
  // Reserve a clear footprint at both river shrines without renumbering deposits.
  for (const d of deposits(b)) if (b.shrines?.some((s) => dist(s, d) < 112)) b.taken[d.id] = d.amount
  if (camps) placeCamps(b)
  survey(b)
  return b
}

// A 30-column grid travels with the save or network snapshot. Each row is a bit mask.
export const sectorSize = (b: Board) => worldWidth(b) / 30
export function explored(b: Battle, side: Side, p: Point) {
  const size = sectorSize(b)
  const row = b.factions[side].known?.[Math.floor(p.y / size)] ?? 0
  return !!(row & (1 << Math.floor(p.x / size)))
}
export function survey(b: Battle) {
  const sector = sectorSize(b)
  const rows = Math.ceil(worldHeight(b) / sector)
  for (const p of b.pieces) {
    if (p.sheltered || p.progress < 1 || p.side === neutral) continue
    const known = (b.factions[p.side].known ??= Array(rows).fill(0))
    const r = sight(p)
    for (let y = Math.max(0, Math.floor((p.y - r) / sector)); y < rows && y * sector < p.y + r; y++) {
      const dy = (y + 0.5) * sector - p.y
      if (Math.abs(dy) > r) continue
      const dx = Math.sqrt(r * r - dy * dy)
      const start = Math.max(0, Math.ceil((p.x - dx) / sector - 0.5))
      const end = Math.min(29, Math.floor((p.x + dx) / sector - 0.5))
      if (end >= start) known[y] |= ((1 << (end - start + 1)) - 1) << start
    }
  }
  if (b.options.players)
    for (const [i, f] of b.factions.entries()) {
      const known = (f.known ??= Array(rows).fill(0))
      b.factions.forEach((ally, j) => {
        if (i !== j && allied(b, i, j)) ally.known?.forEach((bits, row) => (known[row] |= bits))
      })
    }
}
export function scoutingGoal(b: Battle, p: Piece) {
  const sector = sectorSize(b)
  const known = b.factions[p.side].known
  let best: Point | undefined,
    score = Infinity
  for (let row = 0; row < worldHeight(b) / sector; row++)
    for (let col = 0; col < 30; col++) {
      if ((known?.[row] ?? 0) & (1 << col)) continue
      const to = { x: (col + 0.5) * sector, y: (row + 0.5) * sector }
      if (water(to, b)) continue
      const value = dist(p, to) + (ground(b) || sameBank(p, to, b) ? 0 : 300)
      if (value < score) {
        score = value
        best = to
      }
    }
  return best
}

// Aim for the nearest viable bridge entrance, then cross along its centerline.
export function waypoint(p: Point, to: Point, map: number | Board): Point {
  const tiles = ground(map)
  if (tiles) return tiles.step(p, to)
  const bank = p.x - river(p.y, map),
    dest = to.x - river(to.y, map)
  const mid = crossings(map).reduce((best, y) =>
    Math.abs(y - p.y) + Math.abs(y - to.y) < Math.abs(best - p.y) + Math.abs(best - to.y) ? y : best,
  )
  const bridge = onBridge(p, map) ? crossings(map).find((y) => Math.abs(y - p.y) < 48)! : mid
  const exit = Math.sign(dest) || 1
  if (onBridge(p, map) && Math.abs(bank) < riverHalf + 50) {
    if (onBridge(to, map) && Math.abs(to.y - p.y) < 96) return to
    return { x: river(bridge, map) + exit * 180, y: bridge }
  }
  if (bank * dest <= 0 || water(to, map) || Math.abs(dest) < riverHalf) {
    return { x: river(bridge, map) + Math.sign(bank) * 133, y: bridge }
  }
  if (Math.abs(bank) < riverHalf + 45 && Math.abs(p.y - to.y) > 70)
    return { x: river(p.y, map) + exit * 185, y: to.y }
  return to
}
