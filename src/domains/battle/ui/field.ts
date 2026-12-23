import {
  allied,
  colors,
  type Battle,
  type Building,
  type Point,
  type Piece,
  type Side,
  reach,
  maxHp,
  troops,
  shrineOwner,
  captureTicks,
  stats,
  isTroop,
} from '../catalog'
import {
  W,
  worldHeight,
  tilt,
  river,
  home,
  clamp,
  random,
  visible,
  sight,
  sector,
  remaining,
  deposits,
  type Deposit,
} from '../world'
import { artFor, workerArt } from './sprites'
import { blast, reload } from '../combat'
import { buildingArt, crosshair, blueprint, remains, effects, supplyLine } from './effects'
import { type Art, canvas, oval, sprite, terrain } from './terrain'

export type Target = Piece | Deposit
export type View = {
  selected: number[]
  hover?: number
  cursor: Point
  box?: Point
  placing?: Building
  signalling?: boolean
  wallStart?: Point
  march?: 'march' | 'patrol' | 'bombard'
  ping?: Point & { start: number; hostile: boolean }
}
export function size(p: Target) {
  return 'kind' in p ? stats[p.kind].size : p.size
}
function base(p: Target) {
  return 'kind' in p && !isTroop(p.kind)
    ? stats[p.kind].radius * 0.59
    : 'key' in p && p.sprite > 2
      ? p.size * 0.27
      : 3
}
function shadow() {
  const g = canvas(160, 100)
  const gradient = g.createRadialGradient(80, 80, 12, 80, 80, 80)
  gradient.addColorStop(0, '#1d1509aa')
  gradient.addColorStop(1, '#21160500')
  g.scale(1, 0.625)
  g.fillStyle = gradient
  g.fillRect(0, 0, 160, 160)
  return g.canvas
}
export class Field {
  shadow = shadow()
  g: CanvasRenderingContext2D
  mini: CanvasRenderingContext2D
  ground: HTMLCanvasElement
  height: number
  fog: CanvasRenderingContext2D
  seen: CanvasRenderingContext2D
  dots: CanvasRenderingContext2D
  center: Point
  zoom = 1
  w = 0
  h = 0
  things: Target[] = []
  changed = 0
  lastTick = -1
  side: Side
  art: Art
  pos = new Map<number, Point>()
  sparks = Array.from({ length: 115 }, (_, i) => {
    const rng = random(i * 1723)
    return { y: rng(), x: rng() * 160 - 80 }
  })
  constructor(main: HTMLCanvasElement, mini: HTMLCanvasElement, b: Battle, side: Side, art: Art) {
    const H = (this.height = worldHeight(b))
    this.fog = canvas(W / 6, H / 6)
    this.seen = canvas(W / 6, H / 6)
    this.dots = canvas(360, H / 10)
    this.g = main.getContext('2d')!
    this.mini = mini.getContext('2d')!
    this.mini.setTransform(1, 0, 0, 2880 / H, 0, 0)
    this.art = art
    this.side = side
    this.center = home(side, b)
    this.zoom = clamp(innerWidth / 1320, 0.78, 1.25)
    if (b.options.start === 'Stronghold' || b.options.start === 'Imperial')
      this.zoom = Math.max(0.6, Math.min(this.zoom, innerHeight / 880))
    this.ground = terrain(b, art)
    this.resize()
    this.dots.drawImage(this.ground, 0, 0, 360, H / 10)
    for (const d of deposits(b))
      oval(
        this.dots,
        d.x / 10,
        d.y / 10,
        3,
        ['#31462c', '#334b33', '#984e29', '#a22c23', '#c5bdb0', '#fbcd48', '#efd2a8', '#eee4d1', '#a98058'][
          d.sprite
        ],
        1,
      )
    this.seen.fillStyle = '#111c27c9'
    this.seen.fillRect(0, 0, W, H)
    const step = sector / 6
    b.factions[side].known?.forEach((mask, y) => {
      for (let x = 0; x < 30; x++) if (mask & (1 << x)) this.seen.clearRect(x * step, y * step, step, step)
    })
  }
  resize() {
    const dpr = Math.min(2, devicePixelRatio)
    this.w = this.g.canvas.clientWidth
    this.h = this.g.canvas.clientHeight
    this.g.canvas.width = Math.round(this.w * dpr)
    this.g.canvas.height = Math.round(this.h * dpr)
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.scale(1)
  }
  point(x: number, y: number) {
    return {
      x: (x - this.w / 2) / this.zoom + this.center.x,
      y: (y - this.h / 2) / (this.zoom * tilt) + this.center.y,
    }
  }
  pan(x: number, y: number) {
    const dx = Math.min(this.w / 2 / this.zoom, W / 2),
      dy = Math.min(this.h / 2 / this.zoom / tilt, this.height / 2)
    this.center = { x: clamp(x, dx, W - dx), y: clamp(y, dy, this.height - dy) }
  }
  scale(amount: number, point?: Point) {
    const prev = this.zoom
    this.zoom = clamp(this.zoom * amount, Math.max(0.48, this.w / W, this.h / this.height / tilt), 2)
    if (!point) this.pan(this.center.x, this.center.y)
    else
      this.pan(
        point.x + ((this.center.x - point.x) * prev) / this.zoom,
        point.y + ((this.center.y - point.y) * prev) / this.zoom,
      )
  }
  pick(at: Point) {
    let hit: Target | undefined,
      score = Infinity
    for (const p of this.things) {
      const r = size(p)
      const dx = (p.x - at.x) / (r * 0.42),
        dy = ((p.y - at.y) * tilt + base(p) - r * 0.43) / (r * 0.51)
      const s = (dx * dx + dy * dy) * ('kind' in p && isTroop(p.kind) ? 0.6 : 1)
      if (s < 1.15 && s < score) {
        hit = p
        score = s
      }
    }
    return hit
  }
  refresh(b: Battle) {
    const H = this.height
    const units = b.pieces.filter((p) => !p.sheltered && (p.side === this.side || visible(b, this.side, p)))
    this.things = [...deposits(b).filter((d) => remaining(b, d) > 0), ...units].sort((a, b) => a.y - b.y)
    const f = this.fog,
      s = this.seen
    f.fillStyle = '#15233482'
    f.clearRect(0, 0, W, H)
    f.fillRect(0, 0, W, H)
    f.globalCompositeOperation = s.globalCompositeOperation = 'destination-out'
    for (const p of units)
      if (allied(b, p.side, this.side)) {
        const r = sight(p) / 6,
          x = p.x / 6,
          y = p.y / 6
        const grad = f.createRadialGradient(x, y, r * 0.75, x, y, r * 1.04)
        grad.addColorStop(0, 'black')
        grad.addColorStop(1, 'transparent')
        f.fillStyle = grad
        f.fillRect(x - 2 * r, y - 2 * r, 4 * r, 4 * r)
        oval(s, x, y, r * 0.96, '#000', 1)
      }
    f.globalCompositeOperation = 'source-over'
    f.filter = 'blur(9px)'
    f.drawImage(s.canvas, 0, 0)
    f.filter = 'none'
    this.lastTick = b.tick
  }
  piece(p: Piece, v: View, b: Battle, time: number) {
    const g = this.g,
      st = stats[p.kind],
      isUnit = isTroop(p.kind),
      r = st.radius
    const loc = this.pos.get(p.id) ?? { x: p.x, y: p.y }
    loc.x += (p.x - loc.x) * 0.26
    loc.y += (p.y - loc.y) * 0.26
    this.pos.set(p.id, loc)
    const x = loc.x,
      y = loc.y * tilt,
      sel = v.selected.includes(p.id),
      hover = v.hover === p.id
    const friendly = allied(b, p.side, this.side),
      color = colors[p.side]
    if (!isUnit && p.kind !== 'farm' && p.kind !== 'wall') {
      oval(g, x, y, r * 1.15, '#98724751', 0.7)
      oval(g, x, y, r * 1.04, '#d0aa685a', 0.66)
    }
    g.drawImage(this.shadow, x - r * 1.37, y - r * 0.82, r * 3.05, r * 1.85)
    if (b.options.players && (isUnit || p.kind === 'hall')) {
      g.lineWidth = 2
      oval(g, x, y, r + 2, color + 'bb', 0.65, true)
    }
    if (sel && st.range > 100) {
      g.setLineDash([5, 7])
      g.lineWidth = 1.4 / this.zoom
      oval(g, x, y, reach(b, p), '#ffecc876', tilt, true)
      if (p.kind === 'trebuchet') oval(g, x, y, 135, '#e88469bb', tilt, true)
      g.setLineDash([])
    }
    if (sel || hover) {
      g.lineWidth = 2.4 / this.zoom
      oval(g, x, y, r + 6, friendly ? '#fff2b6' : '#fc6c55', 0.64, true)
      g.lineWidth = 1.1 / this.zoom
      oval(g, x, y, r + 9, '#291a0caa', 0.64, true)
      if (sel && p.rally) {
        g.fillStyle = color
        g.fillRect(p.rally.x, p.rally.y * tilt - 27, 3, 27)
        g.fillRect(p.rally.x, p.rally.y * tilt - 27, 16, 10)
      }
    }
    if (sel && friendly && v.selected.length < 7) {
      g.save()
      g.lineWidth = 1.6 / this.zoom
      if (p.kind === 'worker') supplyLine(g, b, p)
      g.strokeStyle = '#ffe7a9d9'
      g.setLineDash([6, 5])
      g.beginPath()
      g.moveTo(x, y)
      for (const o of [p.order, ...(p.next ?? [])]) {
        if (!o) continue
        const to = o.type === 'target' ? this.things.find((t) => t.id === o.id) : o.to
        if (to) g.lineTo(to.x, to.y * tilt)
      }
      if (p.destination) g.lineTo(p.destination.x, p.destination.y * tilt)
      if (p.rally) g.lineTo(p.rally.x, p.rally.y * tilt)
      g.stroke()
      g.restore()
    }
    const action = reload(b, p) - p.cooldown
    const swing = p.working ? Math.sin(time / 93) * 0.09 : action < 0.3 ? Math.sin(action * 10) * 0.22 : 0
    const bounce = p.moving ? Math.abs(Math.sin(time / (p.kind === 'knight' ? 57 : 74) + p.id)) * 4 : 0
    const z = p.kind === 'trebuchet' && p.deployed ? 146 : st.size
    const f = b.factions[p.side]
    g.save()
    g.translate(x, y + base(p) - bounce)
    if (isUnit) {
      g.scale((p.facing ?? (p.side ? 1 : -1)) > 0 ? -1 : 1, 1)
      g.rotate(-swing)
      const a = p.kind === 'worker' ? workerArt(p, f, b) : artFor(p.kind, f.age, f, !!p.deployed)
      const pose = troops.findIndex((k) => k === p.kind)
      const farming =
        p.kind === 'worker' &&
        p.working &&
        p.order?.type === 'target' &&
        b.pieces.some((q) => q.id === (p.order?.type === 'target' ? p.order.id : 0) && q.kind === 'farm')
      if (farming || (p.fired && b.tick - p.fired < 4 && pose > 0 && pose < 6 && a.sheet === 'army'))
        sprite(g, this.art.assault[p.side], pose, 0, 0, z)
      else sprite(g, this.art[a.sheet][p.side], a.index, 0, 0, z)
    } else {
      const a = buildingArt(p, b)
      if ('flip' in a && a.flip) g.scale(-1, 1)
      sprite(g, this.art[a.sheet][p.side], a.index, 0, 0, z)
    }
    g.restore()
    if (
      !isUnit &&
      p.kind !== 'farm' &&
      (p.kind === 'house' || p.kind === 'forge' || p.kind === 'hall' || p.hp < st.hp * 0.45) &&
      p.progress === 1
    ) {
      for (let i = 0; i < 6; i++) {
        const phase = (time / 2700 + i / 6 + p.id) % 1
        oval(
          g,
          x + z * (p.kind === 'house' ? 0.13 : -0.03) + phase * 22,
          y + base(p) - z * 0.72 - phase * 52,
          3 + phase * 10,
          'rgba(232,226,204,' + 0.29 * (1 - phase) + ')',
          1,
        )
      }
    }
    if (!isUnit && p.progress === 1 && p.hp < st.hp * 0.4) {
      for (let i = 0; i < 15; i++) {
        const phase = (time / 580 + i / 15) % 1
        const fx = x + Math.cos(i * 82) * z * 0.23 + phase * 6
        const fy = y - z * 0.31 - phase * z * 0.26
        oval(g, fx, fy, (1 - phase) * z * 0.046, i % 3 ? '#fe7614ac' : '#ffdf52c7', 2.2)
      }
    }
    if (p.healed && b.tick - p.healed < 9) {
      g.fillStyle = '#adff95'
      const top = y - z - 12 - (b.tick - p.healed) * 2
      g.fillRect(x - 2, top - 6, 4, 12)
      g.fillRect(x - 6, top - 2, 12, 4)
    }
    if (p.hit && b.tick - p.hit < 3) oval(g, x, y - z * 0.45, 12, '#ffb54990', 1)
    if (p.setup || p.scout || p.caravan?.loaded) {
      g.fillStyle = '#142132ed'
      g.fillRect(x - 26, y - z - 32, 52, 17)
      g.font = 'bold 12px Source'
      g.fillStyle = '#ffda89'
      g.textAlign = 'center'
      g.fillText(p.setup ? Math.ceil(p.setup / 10) + 's' : p.scout ? 'Scout' : 'Gold', x, y - z - 19)
    }
    const cap = maxHp(b, p)
    if (sel || hover || (p.progress > 0 && p.hp < cap - 0.1) || p.training > 0) {
      const width = (isUnit ? 36 : 80) / this.zoom,
        top = y + base(p) - z - 7
      g.fillStyle = '#151a1e'
      g.fillRect(x - width / 2 - 1, top - 1, width + 2, 6)
      g.fillStyle = p.progress < 1 ? '#ebba59' : color
      g.fillRect(x - width / 2, top, width * (p.progress < 1 ? p.progress : p.hp / cap), 4)
    }
    if (sel && friendly && p.order?.type === 'bombard') crosshair(g, p.order.to, blast(p.kind))
    if ((sel || hover) && p.cooldown > 0 && p.fired) {
      const w = 36 / this.zoom
      g.fillStyle = '#ffd676'
      g.fillRect(x - w / 2, y + base(p) - z + 1, (w * action) / reload(b, p), 2)
    }
  }
  draw(b: Battle, v: View, time: number) {
    const H = this.height
    if (this.lastTick !== b.tick) {
      this.refresh(b)
      this.changed = time
    }
    const g = this.g
    const start = this.point(0, 0),
      end = this.point(this.w, this.h)
    g.save()
    g.scale(this.zoom, this.zoom)
    g.translate(-start.x, -start.y * tilt)
    g.drawImage(this.ground, 0, 0)
    remains(g, b, this.side, this.art)
    for (const s of this.sparks) {
      const y = (s.y * H + time * 0.016) % H
      g.fillStyle = 'rgba(199,249,255,' + (0.32 + 0.27 * Math.sin(y / 17)) + ')'
      g.fillRect(river(y) + s.x, y * tilt, 8, 1.5)
    }
    for (const s of b.shrines ?? []) {
      const owner = shrineOwner(s)
      const x = s.x,
        y = s.y * tilt
      g.lineWidth = 2
      oval(g, x, y, 109, '#ecc88926', tilt)
      oval(g, x, y, 109, owner === undefined ? '#f9ce7f99' : colors[owner], tilt, true)
      sprite(g, this.art.frontier, 5, x, y + 17, 112)
      g.fillStyle = '#171916'
      g.fillRect(x - 34, y - 112, 68, 8)
      g.fillStyle = colors[s.claimant ?? (s.control < 0 ? 1 : 0)]
      g.fillRect(x - 32, y - 110, (64 * Math.abs(s.control)) / captureTicks, 4)
      g.fillStyle = '#ffdd87'
      g.textAlign = 'center'
      g.font = 'bold 16px Source'
      g.shadowColor = '#111'
      g.shadowBlur = 5
      g.fillText(s.contested ? 'Contested' : owner === undefined ? 'River shrine' : '+2 gold/s', x, y - 119)
      g.shadowBlur = 0
    }
    for (const p of this.things) {
      if (p.x < start.x - 180 || p.x > end.x + 180 || p.y < start.y - 130 || p.y > end.y + 360) continue
      if ('kind' in p) this.piece(p, v, b, time)
      else {
        const y = p.y * tilt
        const w = p.size * (p.sprite > 2 ? 1.22 : 0.93)
        g.drawImage(this.shadow, p.x - w * 0.41, y - w * 0.29, w, w * 0.63)
        if (v.hover === p.id || v.selected.includes(p.id)) {
          g.lineWidth = 2.1
          oval(g, p.x, y, p.size * 0.4, '#ffedaf', 0.56, true)
        }
        const animal = p.sprite >= 6
        sprite(
          g,
          animal ? this.art.frontier : this.art.wilds,
          p.sprite % 6,
          p.x,
          y + base(p) + (animal ? Math.sin(time / 570 + p.id) * 1.3 : 0),
          p.size * (0.65 + (0.35 * remaining(b, p)) / p.amount),
        )
      }
    }
    effects(g, b, this.side, Math.min(1, (time - this.changed) / 100))
    g.drawImage(this.fog.canvas, 0, 0, W, H * tilt)
    for (const e of b.reports ?? [])
      if (e.type === 'signal' && allied(b, this.side, e.side)) {
        g.lineWidth = 3
        oval(g, e.x, e.y * tilt, 22 + ((b.tick - e.tick) % 20) * 3, colors[e.side], tilt, true)
        g.fillStyle = colors[e.side]
        g.fillRect(e.x, e.y * tilt - 60, 3, 60)
        g.fillRect(e.x, e.y * tilt - 60, 24, 14)
      }
    const at = v.cursor
    if (v.placing) blueprint(g, b, this.side, this.art, v.placing, at, v.wallStart)
    if (v.march === 'bombard') {
      const radius = Math.max(...b.pieces.filter((p) => v.selected.includes(p.id)).map((p) => blast(p.kind)), 1)
      crosshair(g, at, radius)
    }
    if (v.box) {
      const x = v.box.x,
        y = v.box.y * tilt,
        w = at.x - x,
        h = at.y * tilt - y
      g.fillStyle = '#fbe6ad22'
      g.fillRect(x, y, w, h)
      g.strokeStyle = '#fff4bc'
      g.lineWidth = 1.4 / this.zoom
      g.strokeRect(x, y, w, h)
    }
    if (v.ping) {
      const t = (time - v.ping.start) / 690
      if (t < 1) {
        g.lineWidth = 3
        g.globalAlpha = 1 - t
        oval(g, v.ping.x, v.ping.y * tilt, 11 + 27 * t, v.ping.hostile ? '#ff482a' : '#ffffa8', 0.6, true)
      }
    }
    g.restore()
    const m = this.mini
    m.drawImage(this.dots.canvas, 0, 0)
    m.drawImage(this.fog.canvas, 0, 0, 360, H / 10)
    for (const s of b.shrines ?? []) {
      m.save()
      m.translate(s.x / 10, s.y / 10)
      m.rotate(Math.PI / 4)
      const owner = shrineOwner(s)
      m.fillStyle = owner === undefined ? '#ffce5d' : colors[owner]
      m.strokeStyle = '#211606'
      m.lineWidth = 2
      m.fillRect(-5, -5, 10, 10)
      m.strokeRect(-5, -5, 10, 10)
      m.restore()
    }
    for (const p of b.pieces)
      if (p.kind === 'monument' && p.progress === 1) {
        oval(m, p.x / 10, p.y / 10, 12, '#ffde76', 1, true)
        oval(m, p.x / 10, p.y / 10, 7, colors[p.side], 1)
      }
    for (const [i, f] of b.factions.entries()) {
      if (f.defeated || i === this.side) continue
      const goal = home(i, b)
      oval(m, goal.x / 10, goal.y / 10, 9, colors[i], 1, true)
    }
    for (const e of b.reports ?? [])
      if (e.type === 'signal' && allied(b, this.side, e.side)) {
        m.lineWidth = 3
        oval(m, e.x / 10, e.y / 10, 5 + ((b.tick - e.tick) % 18), colors[e.side], 1, true)
      }
    for (const p of this.things)
      if ('side' in p) {
        if (p.hit && b.tick - p.hit < 18 && p.side === this.side)
          oval(m, p.x / 10, p.y / 10, 9 + (b.tick - p.hit), '#ff7229', 1, true)
        const r = p.kind === 'hall' ? 11 : isTroop(p.kind) ? 4 : 7
        m.fillStyle = colors[p.side]
        m.fillRect(p.x / 10 - r / 2, p.y / 10 - r / 2, r, r)
      }
    m.strokeStyle = '#fff5ce'
    m.lineWidth = 2
    m.strokeRect(start.x / 10, start.y / 10, (end.x - start.x) / 10, (end.y - start.y) / 10)
  }
}
