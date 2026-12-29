import {
  formations,
  type Battle,
  type Side,
  type Piece,
  type Point,
  type Building,
  allied,
  colors,
  stats,
  isTroop,
  resources,
} from '../catalog'
import { clamp, dist, tilt, deposits, remaining, visible } from '../world'
import { blast } from '../combat'
import type { View } from './field'
import { formUp } from '../movement'
import { plan, buildingSite } from '../orders'
import { barrier, gridSpacing, halfWidth } from '../layout'
import { buildQueue, cropSize, depot } from '../economy'
import { artFor } from './sprites'
import { type Art, burst, oval, sprite } from './terrain'

type Brush = CanvasRenderingContext2D

// Keep new arrivals and the selected builder's route legible above the scenery at every zoom.
export function orderMarkers(g: Brush, b: Battle, units: Piece[], v: View, zoom: number, tick: number) {
  const { selected } = v
  g.save()
  g.lineWidth = 2 / zoom
  if (v.march && v.march !== 'bombard' && selected.length) {
    const group = b.pieces.filter((p) => isTroop(p.kind) && selected.includes(p.id))
    const spots = group.length ? formUp(b, group, v.cursor, formations[v.formation]).places : []
    const color = v.march === 'march' ? '#ffaf7e' : '#ffe198'
    for (const at of spots) {
      oval(g, at.x, at.y * tilt, 8 / zoom, '#152027ad', tilt)
      oval(g, at.x, at.y * tilt, 6 / zoom, color, tilt, true)
    }
  }
  for (const event of b.reports ?? []) {
    if (!event.unitId || tick - event.tick > 40) continue
    const p = units.find((q) => q.id === event.unitId)
    if (!p) continue
    const pulse = Math.sin((tick - event.tick) * 0.46)
    oval(g, p.x, p.y * tilt, stats[p.kind].radius + 11 + pulse * 4, '#ffe499', tilt, true)
    const y = p.y * tilt - stats[p.kind].size - (14 + pulse * 3) / zoom
    g.beginPath()
    g.moveTo(p.x - 6 / zoom, y)
    g.lineTo(p.x + 6 / zoom, y)
    g.lineTo(p.x, y + 7 / zoom)
    g.closePath()
    g.strokeStyle = '#442b10'
    g.stroke()
    g.fillStyle = '#ffe499'
    g.fill()
  }
  const worker = units.find((p) => p.kind === 'worker' && selected.includes(p.id))
  if (worker) {
    const sites = buildQueue(b, worker)
    g.font = 'bold ' + 13 / zoom + 'px Source'
    g.textAlign = 'center'
    for (const [i, site] of sites.entries()) {
      const y = site.y * tilt
      oval(g, site.x, y, 11 / zoom, '#132132', 1)
      oval(g, site.x, y, 11 / zoom, '#ffce78', 1, true)
      g.fillStyle = '#fff4d1'
      g.fillText(String(i + 1), site.x, y + 4 / zoom)
    }
  }
  g.restore()
}

export function buildingArt(p: Piece, b: Battle) {
  const f = b.factions[p.side]
  if (p.kind === 'farm') {
    const food = p.crop ?? cropSize
    return { sheet: 'works', index: p.sowing ? 4 : p.progress < 1 || !food ? 3 : 5 } as const
  }
  if (p.progress < 1 && p.kind === 'wall')
    return p.progress < 0.25 ? ({ sheet: 'works', index: 0 } as const) : ({ sheet: 'masonry', index: 0 } as const)
  if (p.progress < 1 && stats[p.kind].cost.stone)
    return { sheet: 'masonry', index: 3 + Math.floor(p.progress * 3) } as const
  if (p.kind === 'wall') {
    const neighbor = b.pieces.find(
      (q) => q !== p && (q.kind === 'wall' || q.kind === 'gate') && q.side === p.side && dist(q, p) < 89,
    )
    if (neighbor) {
      const dx = neighbor.x - p.x,
        dy = neighbor.y - p.y
      if (Math.abs(dy) > Math.abs(dx) * 2) return { sheet: 'masonry', index: 1 } as const
      if (Math.abs(dy) > 0.4 * Math.abs(dx)) return { sheet: 'masonry', index: 2, flip: dx * dy < 0 } as const
    }
  }
  if (p.progress < 1) return { sheet: 'works', index: Math.floor(p.progress * 3) } as const
  return artFor(p.kind, f.age, f)
}
export function supplyLine(g: Brush, b: Battle, p: Piece) {
  const d = p.order?.type === 'target' ? deposits(b)[-p.order.id - 1] : undefined
  const id = p.order?.type === 'target' ? p.order.id : undefined
  const field =
    id && id > 0 ? b.pieces.find((q) => q.id === id && q.kind === 'farm' && q.progress === 1) : undefined
  const key = p.cargo?.key ?? d?.key ?? (field ? 'food' : undefined)
  if (!key) return
  const q = depot(b, p, key)
  if (!q) return
  const origin = p.returning || p.delivery ? p : (d ?? field ?? p)
  g.save()
  g.beginPath()
  g.strokeStyle = '#a8ffce'
  g.setLineDash([4, 6])
  g.lineDashOffset = -b.tick * 2
  g.moveTo(origin.x, origin.y * tilt)
  g.lineTo(q.x, q.y * tilt)
  g.stroke()
  oval(g, q.x, q.y * tilt, stats[q.kind].radius + 9, '#a8ffce', tilt, true)
  g.restore()
}
function tag(g: Brush, text: string, x: number, y: number, color: string) {
  g.font = 'bold 16px Source'
  g.textAlign = 'center'
  const w = g.measureText(text).width + 21
  g.fillStyle = '#0d1924e8'
  g.fillRect(x - w / 2, y - 18, w, 24)
  g.fillStyle = color
  g.fillText(text, x, y)
}
function buildingGrid(g: Brush, center: Point, radius: number) {
  const reach = 7 * gridSpacing
  g.save()
  g.translate(center.x, center.y * tilt)
  g.scale(1, tilt)
  const fade = g.createRadialGradient(0, 0, gridSpacing, 0, 0, reach)
  fade.addColorStop(0, '#fff2c795')
  fade.addColorStop(0.6, '#fff2c74a')
  fade.addColorStop(1, '#fff2c700')
  g.strokeStyle = fade
  g.lineWidth = 2
  g.beginPath()
  for (let n = -reach + (radius % gridSpacing); n <= reach; n += gridSpacing) {
    g.moveTo(n, -reach)
    g.lineTo(n, reach)
    g.moveTo(-reach, n)
    g.lineTo(reach, n)
  }
  g.stroke()
  g.restore()
}
export function blueprint(g: Brush, b: Battle, side: Side, art: Art, k: Building, at: Point, start?: Point) {
  const center = buildingSite(b, side, k, start ?? at)
  const { sites, error, cost } = plan(b, side, k, center, start ? at : undefined)
  const r = barrier(k) ? stats[k].radius : halfWidth(k)
  if (!barrier(k)) buildingGrid(g, center, r)
  const bad = error || resources.some((r) => (cost[r] ?? 0) > b.factions[side].stock[r])
  const st = stats[k]
  const a = artFor(k, b.factions[side].age, b.factions[side])
  g.save()
  for (const pt of sites) {
    const y = pt.y * tilt
    const color = bad ? '#ff715e' : '#a8ffb2'
    g.beginPath()
    if (barrier(k)) g.ellipse(pt.x, y, r, r * tilt, 0, 0, Math.PI * 2)
    else g.rect(pt.x - r, y - r * tilt, 2 * r, 2 * r * tilt)
    g.globalAlpha = 0.38
    g.fillStyle = color
    g.fill()
    g.globalAlpha = 0.72
    sprite(g, art[a.sheet][side], a.index, pt.x, y + r * 0.6, st.size)
    g.globalAlpha = 1
    g.lineWidth = 2.5
    g.strokeStyle = color
    g.stroke()
  }
  const last = sites[sites.length - 1]
  const value = resources
    .filter((r) => cost[r])
    .map((r) => cost[r] + ' ' + r)
    .join(' · ')
  tag(
    g,
    error || (sites.length > 1 ? sites.length + ' sections · ' : '') + value,
    last.x,
    last.y * tilt + st.radius + 28,
    bad ? '#ff998a' : '#ffdf90',
  )
  g.restore()
}
export function crosshair(g: Brush, p: Point, r: number) {
  const y = p.y * tilt
  g.lineWidth = 2
  oval(g, p.x, y, r, '#ff632d40', tilt)
  oval(g, p.x, y, r, '#ffbc69', tilt, true)
  g.fillStyle = '#ffdb9d'
  g.fillRect(p.x - 15, y - 1, 30, 2)
  g.fillRect(p.x - 1, y - 12, 2, 24)
}
export function remains(g: Brush, b: Battle, side: Side, art: Art, tick: number) {
  for (const key in b.taken) {
    const d = deposits(b)[-Number(key) - 1]
    if (!d || remaining(b, d) || d.key === 'food') continue
    sprite(
      g,
      art.remnants,
      d.key === 'wood' ? 0 : d.key === 'stone' ? 1 : 2,
      d.x,
      d.y * tilt + 13,
      d.key === 'wood' ? 33 : 63,
    )
  }
  for (const t of b.traces ?? []) {
    if (t.type === 'income' || t.type === 'timber' || t.type === 'complete' || !visible(b, side, t)) continue
    const age = tick - t.tick
    g.globalAlpha = clamp(((t.type === 'ruin' ? 240 : 85) - age) / 22, 0, 1)
    // The soldier drops first.
    if (t.type === 'fallen') g.globalAlpha *= clamp((age - 3) / 4, 0, 1)
    const size = t.type === 'ruin' ? t.size * 0.89 : t.type === 'fallen' ? 38 : t.size
    sprite(
      g,
      art.remnants,
      t.type === 'ruin' ? 3 : t.type === 'fallen' ? 4 : 5,
      t.x,
      t.y * tilt + size * 0.36,
      size,
    )
    g.globalAlpha = 1
  }
}
export function effects(g: Brush, b: Battle, side: Side, frac: number, art: Art) {
  g.save()
  for (const s of b.shots ?? []) {
    const t = Math.min(1, (b.tick + frac - s.start) / (s.end - s.start))
    const x = s.from.x + (s.to.x - s.from.x) * t
    const y = s.from.y + (s.to.y - s.from.y) * t
    if (!allied(b, s.side, side) && !visible(b, side, { x, y })) continue
    const rock = blast(s.kind) > 0
    const rise = isTroop(s.kind) ? 34 : stats[s.kind].size * 0.58
    const arc = s.kind === 'gunner' ? 0 : Math.min(rock ? 150 : 48, dist(s.from, s.to) * (rock ? 0.38 : 0.15))
    const h = y * tilt - rise * (1 - t) - Math.sin(t * Math.PI) * arc - 12 * t
    if (rock) oval(g, x, y * tilt, 8, '#29211c71', 0.6)
    const angle = Math.atan2(
      (s.to.y - s.from.y) * tilt + rise - 12 - Math.cos(t * Math.PI) * arc * Math.PI,
      s.to.x - s.from.x,
    )
    g.save()
    g.translate(x, h)
    g.rotate(angle)
    const tail = g.createLinearGradient(-38, 0, 0, 0)
    tail.addColorStop(0, '#ffdba500')
    tail.addColorStop(1, rock ? '#ff9e42ee' : '#ffffe5')
    g.fillStyle = tail
    g.fillRect(-38, rock ? -3 : -1.2, 38, rock ? 6 : 2.4)
    if (rock) {
      oval(g, 0, 0, s.kind === 'trebuchet' ? 10 : 7, '#3b322b', 1)
      oval(g, 0, -2, 4, '#d49860', 1)
    } else {
      if (s.kind === 'breaker') {
        g.rotate(t * Math.PI * 4)
        g.fillStyle = '#5c310f'
        g.fillRect(-11, -1.5, 19, 3)
        g.fillStyle = '#bec6cf'
        g.fillRect(3, -6, 6, 11)
      } else if (s.kind === 'gunner') {
        oval(g, 1, 0, 4, '#ffcf61', 0.55)
      } else {
        const len = s.kind === 'skirmisher' ? 32 : 18
        g.fillStyle = '#512b15'
        g.fillRect(-len, -1, len, 2)
        g.fillStyle = '#f3d8ab'
        g.fillRect(-len, -2, 5, 4)
        g.fillStyle = '#fdf5da'
        g.beginPath()
        g.moveTo(6, 0)
        g.lineTo(-2, -2.6)
        g.lineTo(-2, 2.6)
        g.fill()
      }
    }
    g.restore()
  }
  for (const e of b.traces ?? []) {
    const age = b.tick - e.tick + frac
    if (e.type === 'income') {
      if (side !== e.side || e.amount < 1) continue
      g.globalAlpha = Math.min(1, (13 - age) / 4)
      tag(g, '+' + Math.round(e.amount) + ' ' + e.key, e.x, e.y * tilt - 47 - age * 3, '#ffe293')
      g.globalAlpha = 1
    } else if (
      (e.type === 'complete' || e.type === 'ruin' || e.type === 'timber') &&
      age < 12 &&
      visible(b, side, e)
    ) {
      const falling = e.type === 'timber'
      const rubble = e.type === 'ruin'
      const t = falling ? (age - 6) / 6 : age / 12
      if (t < 0) continue
      const size = falling ? 72 : e.size
      burst(
        g,
        art,
        'dust',
        t,
        e.x + (falling ? e.direction * 29 : 0),
        e.y * tilt + size * 0.12,
        size * (rubble ? 2.4 : 1.7),
      )
      if (!rubble) continue
      g.globalAlpha = 1 - t
      for (let i = 0; i < 23; i++) {
        const r = size * (0.28 + t * 0.26) * (0.7 + (i % 5) * 0.07)
        const x = e.x + r * Math.cos(i * 17)
        const y = e.y * tilt + r * 0.53 * Math.sin(i * 17) - t * size * 0.5
        g.fillStyle = i % 2 ? '#8a7666' : '#85431e'
        g.fillRect(x, y - 35 * Math.sin(t * Math.PI), 7, 6)
      }
      g.globalAlpha = 1
    } else if (e.type === 'power' && visible(b, side, e)) {
      const t = Math.min(1, age / 13)
      const y = e.y * tilt
      const reach = e.size * Math.min(1, t * 2)
      // The ring shows who is inside, in the color of the player.
      g.globalAlpha = (1 - t) * 0.25
      oval(g, e.x, y, reach, colors[e.side], tilt)
      g.globalAlpha = 1 - t
      oval(g, e.x, y, reach, '#fff3c4', tilt, true)
      g.globalAlpha = 1
      const look = e.look ?? (e.healing ? 'heal' : 'harm')
      // A larger burst would hide the fight.
      burst(g, art, look, t, e.x, y, Math.min(260, e.size * 1.5))
      // Small bursts around the hero fill the area one after the other.
      const around = e.size > 100 ? 7 : 0
      for (let n = 0; n < around; n++) {
        const a = (n / around) * Math.PI * 2 + e.tick
        const at = { x: e.x + Math.cos(a) * e.size * 0.68, y: y + Math.sin(a) * e.size * 0.68 * tilt }
        burst(g, art, look, (t - 0.12 - (n % 3) * 0.08) / 0.7, at.x, at.y, e.size * 0.55)
        if (look === 'harm') burst(g, art, 'blast', (t - 0.2 - (n % 3) * 0.08) / 0.7, at.x, at.y, e.size * 0.42)
      }
    } else if (e.type === 'impact' && visible(b, side, e)) {
      burst(g, art, 'blast', age / 10, e.x, e.y * tilt, e.size * 2.6)
    }
  }
  g.restore()
}
