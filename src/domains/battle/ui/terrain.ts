import { type Battle, type Point } from '../catalog'
import { W, H, tilt, river, riverHalf, home, crossings, random, deposits } from '../world'
export function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c.getContext('2d')!
}
export async function loadArt() {
  const [
    army,
    village,
    wilds,
    meadow,
    bridge,
    guilds,
    strongholds,
    vanguard,
    labor,
    frontier,
    expedition,
    dominion,
    veterans,
    works,
    remnants,
    assault,
    masonry,
  ] = await Promise.all(
    [
      'army',
      'village',
      'wilds',
      'meadow',
      'bridge',
      'guilds',
      'strongholds',
      'vanguard',
      'labor',
      'frontier',
      'expedition',
      'dominion',
      'veterans',
      'works',
      'remnants',
      'assault',
      'masonry',
    ].map(async (key) => {
      const image = new Image()
      image.src = '/art/' + key + '.webp'
      await image.decode()
      return image
    }),
  )
  // Recolor only the cloth, leaving metal, timber and faces intact.
  function tint(src: HTMLImageElement, red = true) {
    const ctx = canvas(src.width, src.height)
    ctx.drawImage(src, 0, 0)
    const img = ctx.getImageData(0, 0, src.width, src.height)
    const a = img.data
    for (let i = 0; i < a.length; i += 4) {
      if (src === strongholds) a[i + 3] = Math.max(0, (a[i + 3] - 210) * 6)
      if (red && a[i + 2] > a[i] * 1.18 && a[i + 2] > a[i + 1] * 1.12) {
        const r = a[i],
          g = a[i + 1]
        a[i] = a[i + 2] * 1.2
        a[i + 1] = r * 0.85
        a[i + 2] = g * 0.61
      }
    }
    ctx.putImageData(img, 0, 0)
    return ctx.canvas
  }
  return {
    army: [army, tint(army)],
    village: [village, tint(village)],
    guilds: [guilds, tint(guilds)],
    strongholds: [tint(strongholds, false), tint(strongholds)],
    vanguard: [vanguard, tint(vanguard)],
    labor: [labor, tint(labor)],
    expedition: [expedition, tint(expedition)],
    dominion: [dominion, tint(dominion)],
    veterans: [veterans, tint(veterans)],
    works: [works, tint(works)],
    remnants,
    assault: [assault, tint(assault)],
    masonry: [masonry, tint(masonry)],
    frontier,
    wilds,
    meadow,
    bridge,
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
export function terrain(b: Battle, art: Art) {
  const g = canvas(W, Math.ceil(H * tilt)),
    rng = random(991)
  const map = b.options.map
  g.scale(1, tilt)
  g.fillStyle = '#71854a'
  g.fillRect(0, 0, W, H)
  g.globalAlpha = 0.58
  g.fillStyle = g.createPattern(art.meadow, 'repeat')!
  g.fillRect(0, 0, W, H)
  g.globalAlpha = 1
  g.fillStyle = ['#19424136', '#a865264f', '#08374256'][map]
  g.fillRect(0, 0, W, H)
  for (let i = 0; i < 390; i++) {
    const x = rng() * W,
      y = rng() * H,
      r = 65 + rng() * 270
    const grad = g.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, rng() > 0.5 ? '#33452352' : '#fce58545')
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
  for (const side of [0, 1] as const) {
    const a = home(side)
    for (const y of crossings(map)) path(a, { x: river(y), y }, 50)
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
  for (let i = 0; i < 17500; i++) {
    const x = rng() * W,
      y = rng() * H
    g.fillStyle = rng() < 0.6 ? '#253c2860' : '#e7dc875c'
    for (let j = 0; j < 4; j++) g.fillRect(x + rng() * 11, y + rng() * 6, 1.6, -rng() * 8)
    if (i % 12 === 0) oval(g, x, y, rng() * 2.8, '#ffefadbb', 1)
    if (i % 109 === 0) sprite(g, art.wilds, 4, x, y, 9 + rng() * 17)
  }
  const colors = ['#725b37', '#bd9d6b', '#efcf8d', '#82b9a8', '#408a8d', '#327886', '#225973']
  colors.forEach((color, i) => {
    g.fillStyle = color
    g.filter = i > 1 ? 'blur(4px)' : 'none'
    g.beginPath()
    const width = riverHalf + [26, 20, 7, 1, -9, -21, -42][i]
    for (const s of [1, -1])
      for (let j = 0; j <= H; j += 4) {
        const y = s === 1 ? j : H - j
        g.lineTo(river(y) + s * (width + rng() * 8 + Math.sin(y / 19) * 5), y)
      }
    g.closePath()
    g.fill()
  })
  g.filter = 'none'
  for (let i = 0; i < 4500; i++) {
    const y = rng() * H,
      s = i % 2 ? 1 : -1,
      x = river(y) + s * (97 + Math.sin(y / 19) * 5 + (rng() - 0.5) * 19)
    oval(g, x, y, 1 + rng() * 3, '#f2ffff66', 0.5)
    if (i % 13 === 0) {
      const tx = x + s * (23 + rng() * 18)
      g.fillStyle = '#44501c89'
      for (let n = 0; n < 13; n++) g.fillRect(tx + rng() * 13, y + rng() * 5, 2, -rng() * 18)
    }
  }
  for (let i = 0; i < 9500; i++) {
    const y = rng() * H,
      x = river(y) + (rng() - 0.5) * 185
    g.fillStyle = rng() > 0.5 ? '#052d482c' : '#bdfffb38'
    g.fillRect(x, y, rng() * 16, 1.5)
    if (i % 15 === 0) sprite(g, art.wilds, 4, river(y) + (i % 2 ? 1 : -1) * (108 + rng() * 20), y, 10 + rng() * 24)
  }
  for (const y of crossings(map)) {
    const x = river(y)
    g.shadowColor = '#122422aa'
    g.shadowBlur = 10
    g.shadowOffsetY = 7
    g.drawImage(art.bridge, x - 168, y - 112, 336, 228)
  }
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.shadowOffsetY = 3
  for (const side of [0, 1] as const) {
    const a = home(side),
      sign = side ? -1 : 1
    if (b.options.start !== 'Frontier') {
      sprite(g, art.frontier, 3, a.x - sign * 85, (a.y + sign * 110) * tilt, 56)
      sprite(g, art.frontier, 4, a.x + sign * 128, (a.y + sign * 16) * tilt, 49)
    }
  }
  return g.canvas
}
