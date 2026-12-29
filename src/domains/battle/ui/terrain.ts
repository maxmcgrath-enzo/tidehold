import { colors, type Battle, type Point } from '../catalog'
import { enzoMotions, enzoSheets, motions, type Motion } from './sprites'
import { type Ground } from '../tiles'
import {
  ground,
  worldWidth,
  worldHeight,
  tilt,
  river,
  riverHalf,
  home,
  crossings,
  random,
  deposits,
} from '../world'
export function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')!
}
// The colors of each region. The river goes from the outer bank to the middle.
type Look = {
  map: string
  tree: string
  base: string
  grass: number
  wash: string
  river: string[]
  rock: string
  // The row of the cliffs in crags.webp.
  crag: number
  spots: string[]
  trees?: number[]
}
const water = ['#82b9a8', '#408a8d', '#327886', '#225973']
const sand = ['#725b37', '#bd9d6b', '#efcf8d']
const meadows = {
  base: '#71854a',
  grass: 0.58,
  river: [...sand, ...water],
  rock: '#6f6a5c',
  crag: 0,
  spots: ['#33452352', '#fce58545'],
}
export const looks: Look[] = [
  { ...meadows, map: '#899452', tree: '#37492b', wash: '#19424136' },
  { ...meadows, map: '#b39554', tree: '#813e19', wash: '#a865264f' },
  { ...meadows, map: '#63785e', tree: '#1d3c36', wash: '#08374256' },
  {
    map: '#dfe8ee',
    tree: '#5d7f8c',
    base: '#dfe9f1',
    grass: 0.1,
    wash: '#dcebf666',
    rock: '#8296a5',
    crag: 1,
    river: ['#8fa3b0', '#c3d3de', '#f4fbff', '#bfe3f0', '#8cc4dc', '#6cabc9', '#4f8fb3'],
    spots: ['#8fb0c84a', '#ffffff70'],
    trees: [1, 0, 0],
  },
  {
    map: '#d9b578',
    tree: '#6d7a35',
    base: '#d8b070',
    grass: 0.08,
    wash: '#e3b56a55',
    rock: '#a8623a',
    crag: 2,
    river: ['#8a6536', '#c79a58', '#f0d391', '#7fc4b4', '#3f9d9b', '#2f8791', '#246a7c'],
    spots: ['#a8743a45', '#ffe9b060'],
    trees: [2, 3, 3],
  },
  {
    map: '#4d4442',
    tree: '#1f1a19',
    base: '#4a4240',
    grass: 0.12,
    wash: '#2a1c1c66',
    rock: '#1d1a1a',
    crag: 3,
    river: ['#1d1514', '#33211c', '#5a2415', '#a5331a', '#e0561b', '#f58a24', '#ffc247'],
    spots: ['#1c151566', '#8a5a4038'],
    trees: [4, 4, 4],
  },
  {
    map: '#55663f',
    tree: '#26361f',
    base: '#4f6038',
    grass: 0.4,
    wash: '#1f3a2566',
    rock: '#6d6b4e',
    crag: 0,
    river: ['#3d3a22', '#5d5a33', '#7c7a48', '#7f9f6a', '#5f9a86', '#417568', '#1f3f3a'],
    spots: ['#1e2f1c60', '#b9c46a35'],
    trees: [5, 5, 5],
  },
]
export async function loadArt(factions: { house: number }[], map = 0) {
  const count = factions.length
  const load = async (key: string) => {
    const image = new Image()
    image.src = '/art/' + key + '.webp'
    await image.decode()
    return image
  }
  // A match without house Enzo does not load its eight sheets.
  const enzo = await Promise.all(factions.some((f) => f.house === 6) ? enzoSheets.map(load) : [])
  const [
    army,
    labor,
    village,
    ages,
    wilds,
    meadow,
    bridge,
    guilds,
    strongholds,
    vanguard,
    trades,
    frontier,
    expedition,
    dominion,
    veterans,
    houses,
    heroes,
    champion,
    creatures,
    works,
    remnants,
    assault,
    masonry,
    beasts,
    shrines,
    trees,
    crags,
    effects,
  ] = await Promise.all(
    [
      'army',
      'labor',
      'village',
      'ages',
      'wilds',
      'meadow',
      'bridge',
      'guilds',
      'strongholds',
      'vanguard',
      'trades',
      'frontier',
      'expedition',
      'dominion',
      'veterans',
      'houses',
      'heroes',
      'champion',
      'creatures',
      'works',
      'remnants',
      'assault',
      'masonry',
      'beasts',
      'shrines',
      'trees',
      'crags',
      'effects',
    ].map(load),
  )
  const moving: Motion[] = [...motions, ...(factions.some((f) => f.house === 6) ? enzoMotions : [])]
  const strips = await Promise.all(moving.map((kind) => load(kind + 'Motion')))
  // Recolor only the cloth, leaving metal, timber and faces intact.
  function tint(src: HTMLImageElement, side: number) {
    // The frames of a motion sheet are already small, so only a large match makes them smaller.
    const scale = side > 1 && (count > 4 || !strips.includes(src)) ? 0.5 : 1
    const rgb = colors[side]
      .slice(1)
      .match(/../g)!
      .map((s) => parseInt(s, 16))
    const ctx = canvas(src.width * scale, src.height * scale)
    ctx.drawImage(src, 0, 0, ctx.canvas.width, ctx.canvas.height)
    const img = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height)
    const a = img.data
    for (let i = 0; i < a.length; i += 4) {
      if (src === strongholds) a[i + 3] = Math.max(0, (a[i + 3] - 210) * 6)
      if (side && a[i + 2] > a[i] * 1.18 && a[i + 2] > a[i + 1] * 1.12) {
        const intensity = a[i + 2] / 230
        for (let j = 0; j < 3; j++) a[i + j] = Math.max(0, rgb[j] - 32) * intensity
      }
    }
    ctx.putImageData(img, 0, 0)
    return ctx.canvas
  }
  // The same sheet with the trees of this region in its first three cells.
  function grove() {
    const cells = looks[map].trees
    if (!cells) return wilds
    const g = canvas(wilds.width, wilds.height),
      w = wilds.width / 3,
      h = wilds.height / 2
    g.drawImage(wilds, 0, 0)
    g.clearRect(0, 0, wilds.width, h)
    cells.forEach((cell, i) => {
      const from = [(cell % 3) * (trees.width / 3), Math.floor(cell / 3) * (trees.height / 2)]
      g.drawImage(trees, from[0], from[1], trees.width / 3, trees.height / 2, i * w, 0, w, h)
    })
    return g.canvas
  }
  function banners(src: HTMLImageElement) {
    return Array.from({ length: count }, (_, side) => (!side && src !== strongholds ? src : tint(src, side)))
  }
  // The magic burst is painted in white. Each kind of spell colors it.
  function spells(src: HTMLImageElement) {
    const h = src.height / effectRows.length
    const dye = (color: string) => {
      const g = canvas(src.width, h)
      g.drawImage(src, 0, -h * effectRows.indexOf('magic'))
      // Colored light with a white heart.
      g.globalCompositeOperation = 'source-atop'
      g.globalAlpha = 0.62
      g.fillStyle = color
      g.fillRect(0, 0, src.width, h)
      return g.canvas
    }
    return { heal: dye('#5dff8a'), ward: dye('#58b4ff'), stun: dye('#ffd84a'), harm: dye('#ff6a35') }
  }
  // A side gets the colors of a motion sheet when its first unit of that kind comes into view.
  const dyed = new Map<string, HTMLImageElement | HTMLCanvasElement>()
  function motion(kind: Motion, side: number) {
    const key = kind + side
    if (!dyed.has(key)) {
      const src = strips[moving.indexOf(kind)]
      dyed.set(key, side ? tint(src, side) : src)
    }
    return dyed.get(key)!
  }
  // Only the commanders of house Enzo need these colors.
  const care = Object.fromEntries(
    enzoSheets.map((key, i) => [
      key,
      factions.map((f, side) => (f.house !== 6 ? undefined : side ? tint(enzo[i], side) : enzo[i])),
    ]),
  ) as Record<(typeof enzoSheets)[number], (HTMLImageElement | HTMLCanvasElement)[]>
  return {
    ...care,
    army: banners(army),
    labor: banners(labor),
    village: banners(village),
    ages: banners(ages),
    guilds: banners(guilds),
    strongholds: banners(strongholds),
    vanguard: banners(vanguard),
    trades: banners(trades),
    expedition: banners(expedition),
    dominion: banners(dominion),
    veterans: banners(veterans),
    houses: banners(houses),
    heroes: banners(heroes),
    champion: banners(champion),
    creatures: [creatures],
    beasts: [beasts],
    shrines,
    works: banners(works),
    assault: banners(assault),
    motion,
    masonry: banners(masonry),
    remnants,
    frontier,
    wilds: grove(),
    meadow,
    bridge,
    crags,
    effects,
    magic: spells(effects),
  }
}
export type Art = Awaited<ReturnType<typeof loadArt>>
export function sprite(
  g: CanvasRenderingContext2D,
  sheet: HTMLImageElement | HTMLCanvasElement,
  index: number,
  x: number,
  y: number,
  size: number,
) {
  const w = sheet.width / 3,
    h = sheet.height / 2
  g.drawImage(sheet, w * (index % 3), h * Math.floor(index / 3), w, h, x - size / 2, y - size, size, size)
}
// A motion sheet has 8 frames in each row: the walk, the blow, and for villagers the wait. Its cells of 320 hold a still picture of 256 and more room
// for weapons, 24 of it below. See scripts/motion-sheet.py.
export function frame(
  g: CanvasRenderingContext2D,
  sheet: HTMLImageElement | HTMLCanvasElement,
  row: number,
  index: number,
  size: number,
) {
  const w = sheet.width / 8
  const z = size * 1.25
  g.drawImage(sheet, w * index, w * row, w, w, -z / 2, (size * 24) / 256 - z, z, z)
}
// Each row of the effects sheet has 8 frames. The ground is at 75 percent of a cell.
export const effectRows = ['spark', 'dust', 'fire', 'blast', 'magic'] as const
export function burst(
  g: CanvasRenderingContext2D,
  art: Pick<Art, 'effects' | 'magic'>,
  kind: Exclude<(typeof effectRows)[number], 'magic'> | keyof Art['magic'],
  // From 0 for the start to 1 for the end.
  t: number,
  x: number,
  y: number,
  size: number,
) {
  if (t < 0 || t >= 1) return
  const row = effectRows.findIndex((r) => r === kind)
  const sheet = row < 0 ? art.magic[kind as keyof Art['magic']] : art.effects
  const w = sheet.width / 8,
    h = row < 0 ? sheet.height : sheet.height / effectRows.length
  const height = (size * h) / w
  g.drawImage(
    sheet,
    w * Math.floor(t * 8),
    h * Math.max(0, row),
    w,
    h,
    x - size / 2,
    y - height * 0.75,
    size,
    height,
  )
}
export function oval(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  h = 0.52,
  stroke = false,
) {
  g.beginPath()
  g.ellipse(x, y, r, r * h, 0, 0, Math.PI * 2)
  if (stroke) {
    g.strokeStyle = color
    g.stroke()
  } else {
    g.fillStyle = color
    g.fill()
  }
}
// Browsers limit the size of a canvas, so a huge map has slightly softer ground.
export const groundScale = (b: Battle) => Math.min(1, Math.sqrt(4e7 / (worldWidth(b) * worldHeight(b) * tilt)))
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
// Paint the water or the rock of a layout with tiles. One dot covers 6 by 6 units of the land.
function edges(
  g: CanvasRenderingContext2D,
  tiles: Ground,
  b: Battle,
  look: (typeof looks)[number],
  crags: Art['crags'],
) {
  const dot = 6,
    size = 30
  const W = worldWidth(b),
    H = worldHeight(b),
    w = Math.ceil(W / dot),
    h = Math.ceil(H / dot)
  const cols = Math.ceil(W / size) + 2,
    rows = Math.ceil(H / size) + 2
  const gaps = Float32Array.from({ length: cols * rows }, (_, i) =>
    tiles.gap({ x: ((i % cols) - 0.5) * size, y: (Math.floor(i / cols) - 0.5) * size }),
  )
  // The distance to the edge without steps between the tiles.
  const level = (x: number, y: number) => {
    const u = Math.max(0, x / size + 0.5),
      v = Math.max(0, y / size + 0.5)
    const i = Math.floor(v) * cols + Math.floor(u),
      a = u % 1,
      c = v % 1
    return (
      (gaps[i] * (1 - a) + gaps[i + 1] * a) * (1 - c) + (gaps[i + cols] * (1 - a) + gaps[i + cols + 1] * a) * c
    )
  }
  const layer = canvas(w, h),
    image = layer.createImageData(w, h)
  const rng = random(77),
    water = look.river.map(rgb),
    rock = rgb(look.rock)
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i += 4) {
      const px = x * dot,
        py = y * dot,
        noise = rng()
      const d = level(px, py) + Math.sin(px / 23 + Math.sin(py / 31) * 2) * 5 + Math.sin(py / 19) * 4
      if (d > 26) continue
      let color = water[0],
        light = 1,
        alpha = 255
      if (!tiles.rock) {
        const n = [20, 7, 1, -9, -21, -42].filter((edge) => d < edge).length
        const [next, far] = [water[Math.min(n + 1, 6)], [26, 20, 7, 1, -9, -21, -42, -80]]
        const mix = Math.min(1, Math.max(0, (far[n] - d) / (far[n] - far[n + 1])))
        color = water[n].map((c, j) => c + (next[j] - c) * mix * 0.8)
        light = 0.96 + noise * 0.08
        if (d > 7) alpha = 255 * Math.min(1, (26 - d) / 14)
      } else {
        // The cliffs stand on dark ground with a soft edge.
        color = rock
        light = 0.5 + noise * 0.14
        alpha = Math.min(230, (26 - d) * 6)
      }
      for (let j = 0; j < 3; j++) image.data[i + j] = color[j] * light
      image.data[i + 3] = alpha
    }
  layer.putImageData(image, 0, 0)
  g.drawImage(layer.canvas, 0, 0, w * dot, h * dot)
  if (!tiles.rock) return
  // Cliffs from north to south, so that the near ones cover the far ones. The ground is flat, but cliffs stand up.
  g.save()
  g.scale(1, 1 / tilt)
  const cw = crags.width / 4,
    ch = crags.height / 4
  for (let y = 20; y < H; y += 42)
    for (let x = rng() * 60; x < W; x += 62) {
      const at = { x: x + rng() * 30 - 15, y: y + rng() * 24 - 12 }
      const inside = -level(Math.max(0, Math.min(at.x, W)), Math.max(0, Math.min(at.y, H)))
      if (inside < 14) continue
      const width = Math.min(250, 95 + inside * 1.5) * (0.85 + rng() * 0.3)
      const height = (width * ch) / cw
      const top = at.y * tilt + width * 0.17 - height
      g.drawImage(crags, Math.floor(rng() * 4) * cw, look.crag * ch, cw, ch, at.x - width / 2, top, width, height)
    }
  g.restore()
}
export function terrain(b: Battle, art: Art) {
  const W = worldWidth(b),
    H = worldHeight(b)
  const s = groundScale(b)
  const g = canvas(Math.round(W * s), Math.ceil(H * tilt * s)),
    rng = random((b.options.seed ?? 0) ^ 991),
    // The amount of detail for the map that these counts were made for.
    more = Math.max(1, (W * H) / (4320 * 5184))
  const look = looks[b.options.map]
  g.scale(s, tilt * s)
  g.fillStyle = look.base
  g.fillRect(0, 0, W, H)
  g.globalAlpha = look.grass
  g.fillStyle = g.createPattern(art.meadow, 'repeat')!
  g.fillRect(0, 0, W, H)
  g.globalAlpha = 1
  g.fillStyle = look.wash
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < 390 * more; i++) {
    const x = rng() * W,
      y = rng() * H,
      r = 65 + rng() * 270
    const grad = g.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, look.spots[rng() > 0.5 ? 0 : 1])
    grad.addColorStop(1, 'transparent')
    g.fillStyle = grad
    g.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  for (const d of deposits(b)) {
    if (d.sprite > 2) continue
    oval(g, d.x + 15, d.y - 12, d.size * 0.61, '#173a231f', 0.93)
  }
  function path(a: Point, z: Point, size = 38) {
    const dx = z.x - a.x,
      dy = z.y - a.y
    const length = Math.ceil(Math.hypot(dx, dy) / 6)
    for (let i = 0; i <= length; i++) {
      const t = i / length,
        wave = Math.sin(Math.PI * t) * Math.sin(t * 8) * 18
      const x = a.x + dx * t + wave,
        y = a.y + dy * t - wave
      oval(g, x, y, size * (rng() * 0.36 + 0.57), '#b38b5b34', 1.1)
      oval(g, x, y, size * 0.59, '#e8c08336', 1)
      for (let n = 0; n < 30; n++) {
        oval(
          g,
          x + (rng() - 0.5) * size * 2,
          y + (rng() - 0.5) * size * 2,
          rng() * 2.9,
          n % 3 ? '#643e2133' : '#f6d99e66',
          0.85,
        )
      }
    }
  }
  for (const side of b.factions.keys()) {
    const a = home(side, b)
    if (b.options.seed === undefined) for (const y of crossings(b)) path(a, { x: river(y, b), y }, 50)
    for (const p of b.pieces)
      if (
        p.side === side &&
        [
          'house',
          'farm',
          'barracks',
          'mill',
          'keep',
          'forge',
          'market',
          'stable',
          'range',
          'academy',
          'workshop',
        ].includes(p.kind)
      )
        path(a, p)
    for (let i = 0; i < 420; i++) {
      const t = rng() * Math.PI * 2,
        r = rng() * 150
      oval(g, a.x + Math.sin(t) * r, a.y + Math.cos(t) * r, 8 + rng() * 36, '#bc965439', 1)
    }
  }
  for (let i = 0; i < 17500 * more; i++) {
    const x = rng() * W,
      y = rng() * H
    g.fillStyle = rng() < 0.6 ? '#253c2860' : '#e7dc875c'
    for (let j = 0; j < 4; j++) g.fillRect(x + rng() * 11, y + rng() * 6, 1.6, -rng() * 8)
    if (i % 12 === 0) oval(g, x, y, rng() * 2.8, '#ffefadbb', 1)
    if (i % 109 === 0) sprite(g, art.wilds, 4, x, y, 9 + rng() * 17)
  }
  const tiles = ground(b)
  if (tiles) edges(g, tiles, b, look, art.crags)
  else {
    look.river.forEach((color, i) => {
      g.fillStyle = color
      g.filter = i > 1 ? 'blur(4px)' : 'none'
      g.beginPath()
      const width = riverHalf + [26, 20, 7, 1, -9, -21, -42][i]
      for (const s of [1, -1])
        for (let j = 0; j <= H; j += 4) {
          const y = s === 1 ? j : H - j
          g.lineTo(river(y, b) + s * (width + rng() * 8 + Math.sin(y / 19) * 5), y)
        }
      g.closePath()
      g.fill()
    })
    g.filter = 'none'
    for (let i = 0; i < 4500; i++) {
      const y = rng() * H,
        s = i % 2 ? 1 : -1,
        x = river(y, b) + s * (97 + Math.sin(y / 19) * 5 + (rng() - 0.5) * 19)
      oval(g, x, y, 1 + rng() * 3, '#f2ffff66', 0.5)
      if (i % 13 === 0) {
        const tx = x + s * (23 + rng() * 18)
        g.fillStyle = '#44501c89'
        for (let n = 0; n < 13; n++) g.fillRect(tx + rng() * 13, y + rng() * 5, 2, -rng() * 18)
      }
    }
    for (let i = 0; i < 9500; i++) {
      const y = rng() * H,
        x = river(y, b) + (rng() - 0.5) * 185
      g.fillStyle = rng() > 0.5 ? '#052d482c' : '#bdfffb38'
      g.fillRect(x, y, rng() * 16, 1.5)
      if (i % 15 === 0)
        sprite(g, art.wilds, 4, river(y, b) + (i % 2 ? 1 : -1) * (108 + rng() * 20), y, 10 + rng() * 24)
    }
    for (const y of crossings(b)) {
      const x = river(y, b)
      g.shadowColor = '#122422aa'
      g.shadowBlur = 10
      g.shadowOffsetY = 7
      g.drawImage(art.bridge, x - 168, y - 112, 336, 228)
    }
  }
  g.setTransform(s, 0, 0, s, 0, 0)
  g.shadowOffsetY = 3
  for (const side of b.factions.keys()) {
    const a = home(side, b),
      sign = a.x > W / 2 ? -1 : 1
    if (b.options.start !== 'Frontier') {
      sprite(g, art.frontier, 3, a.x - sign * 85, (a.y + sign * 110) * tilt, 56)
      sprite(g, art.frontier, 4, a.x + sign * 128, (a.y + sign * 16) * tilt, 49)
    }
  }
  return g.canvas
}

export function shadow() {
  const g = canvas(160, 100)
  const gradient = g.createRadialGradient(80, 80, 12, 80, 80, 80)
  gradient.addColorStop(0, '#1d1509aa')
  gradient.addColorStop(1, '#21160500')
  g.scale(1, 0.625)
  g.fillStyle = gradient
  g.fillRect(0, 0, 160, 160)
  return g.canvas
}
