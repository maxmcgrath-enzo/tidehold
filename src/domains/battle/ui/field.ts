import {
  allied,
  banner,
  colors,
  items,
  packs,
  type Battle,
  type Building,
  type Point,
  type Piece,
  type Side,
  reach,
  maxHp,
  heroLevel,
  charging,
  shrineOwner,
  captureTicks,
  stats,
  isTroop,
} from '../catalog'
import {
  worldWidth,
  worldHeight,
  visible,
  explored,
  dist,
  tilt,
  river,
  ground,
  home,
  clamp,
  random,
  observations,
  type Sightings,
  sight,
  sectorSize,
  deposits,
  type Deposit,
} from '../world'
import { drawRallies, miniRallies } from './rally'
import { celebrate } from './pageantry'
import { actor, falling, glide, impact, mourn, type Pose } from './battleMotion'
import { Cutaway, resource, structure } from './worksites'
import { capacity, preparation } from '../economy'
import { blast, reload } from '../combat'
import { crosshair, blueprint, remains, effects, supplyLine, orderMarkers } from './effects'
import { burst, type Art, canvas, oval, shadow, sprite, terrain } from './terrain'

export type Target = Piece | Deposit
export type View = {
  formation: number
  advancedAt?: number
  selected: number[]
  hover?: number
  hint?: 'Move' | 'Attack' | 'Gather' | 'Build' | 'Repair' | 'Guard' | 'Heal' | 'Drop off' | 'Garrison'
  cursor: Point
  box?: Point
  placing?: Building
  repeatBuild?: boolean
  mapAction?: 'signal' | 'rally'
  preview?: Point
  wallStart?: Point
  march?: 'move' | 'march' | 'patrol' | 'bombard'
  ping?: Point & { start: number; hostile: boolean }
}
export function size(p: Target) {
  return 'kind' in p ? stats[p.kind].size : p.size
}
// True if a selection box from a to z touches the body of a unit that stands at the given point.
export function touches(p: Target, at: Point, a: Point, z: Point) {
  const r = size(p),
    feet = at.y * tilt + base(p)
  return (
    at.x + r * 0.25 >= Math.min(a.x, z.x) &&
    at.x - r * 0.25 <= Math.max(a.x, z.x) &&
    feet >= Math.min(a.y, z.y) * tilt &&
    feet - r * 0.8 <= Math.max(a.y, z.y) * tilt
  )
}
function base(p: Target) {
  return 'kind' in p && !isTroop(p.kind)
    ? stats[p.kind].radius * 0.59
    : 'key' in p && p.sprite > 2
      ? p.size * 0.27
      : 3
}
export class Field {
  shadow = shadow()
  cutaway = new Cutaway()
  nearby: Piece[] = []
  g: CanvasRenderingContext2D
  mini: CanvasRenderingContext2D
  ground: HTMLCanvasElement
  width: number
  height: number
  fog: CanvasRenderingContext2D
  seen: CanvasRenderingContext2D
  dots: CanvasRenderingContext2D
  center: Point
  zoom = 1
  // The zoom that the wheel asked for, and the world point that stays in place on the way there.
  goal = 1
  focus?: Point
  lastTime = 0
  w = 0
  h = 0
  things: Target[] = []
  memory: Sightings = new Map()
  lodgers = new Map<number, number>()
  battle?: Battle
  lastTick = -1
  side: Side
  art: Art
  pos = new Map<number, Pose>()
  sparks = Array.from({ length: 115 }, (_, i) => {
    const rng = random(i * 1723)
    return { y: rng(), x: rng() * 160 - 80 }
  })
  constructor(main: HTMLCanvasElement, mini: HTMLCanvasElement, b: Battle, side: Side, art: Art) {
    const W = (this.width = worldWidth(b))
    const H = (this.height = worldHeight(b))
    this.fog = canvas(W / 6, H / 6)
    this.seen = canvas(W / 6, H / 6)
    this.dots = canvas(W / 10, H / 10)
    this.g = main.getContext('2d')!
    this.mini = mini.getContext('2d')!
    this.mini.setTransform(3600 / W, 0, 0, (mini.height * 10) / H, 0, 0)
    this.art = art
    this.side = side
    const hall = b.pieces.find((p) => p.side === side && p.kind === 'hall' && p.progress === 1)
    this.center = hall ? { x: hall.x, y: hall.y } : home(side, b)
    this.zoom = clamp(innerWidth / 1320, 0.78, 1.25)
    if (b.options.start === 'Stronghold' || b.options.start === 'Imperial')
      this.zoom = Math.max(0.6, Math.min(this.zoom, innerHeight / 880))
    this.zoom *= 0.82
    this.goal = this.zoom
    this.ground = terrain(b, art)
    this.resize()
    this.dots.drawImage(this.ground, 0, 0, W / 10, H / 10)
    const shades = [
      '#31462c',
      '#334b33',
      '#984e29',
      '#a22c23',
      '#c5bdb0',
      '#fbcd48',
      '#efd2a8',
      '#eee4d1',
      '#a98058',
    ]
    for (const d of deposits(b)) oval(this.dots, d.x / 10, d.y / 10, 3, shades[d.sprite], 1)
    this.seen.fillStyle = '#101c28'
    this.seen.fillRect(0, 0, W, H)
    const step = sectorSize(b) / 6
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
    this.approach(Infinity)
  }
  point(x: number, y: number) {
    return {
      x: (x - this.w / 2) / this.zoom + this.center.x,
      y: (y - this.h / 2) / (this.zoom * tilt) + this.center.y,
    }
  }
  pan(x: number, y: number) {
    const W = this.width
    const dx = Math.min(this.w / 2 / this.zoom, W / 2),
      dy = Math.min(this.h / 2 / this.zoom / tilt, this.height / 2)
    this.center = { x: clamp(x, dx, W - dx), y: clamp(y, dy, this.height - dy) }
  }
  scale(amount: number, point?: Point) {
    this.goal = clamp(this.goal * amount, Math.max(0.4, this.w / this.width, this.h / this.height / tilt), 2)
    this.focus = point
  }
  approach(elapsed: number) {
    const prev = this.zoom,
      point = this.focus
    const near = Math.abs(this.goal / prev - 1) < 0.001
    this.zoom = near ? this.goal : prev * (this.goal / prev) ** (1 - Math.exp(-elapsed / 60))
    if (!point) this.pan(this.center.x, this.center.y)
    else
      this.pan(
        point.x + ((this.center.x - point.x) * prev) / this.zoom,
        point.y + ((this.center.y - point.y) * prev) / this.zoom,
      )
  }
  // Where the player sees a piece, which is a little behind its position in the match.
  drawn(p: Target): Point {
    const at = this.pos.get(p.id)
    return at && Math.hypot(at.x - p.x, at.y - p.y) < 60 ? at : p
  }
  inBox(p: Target, a: Point, z: Point) {
    return touches(p, this.drawn(p), a, z)
  }
  // A preferred target wins over everything else below the mouse, such as a tree or a building behind it.
  pick(at: Point, prefer: (p: Target) => boolean) {
    let hit: Target | undefined,
      score = Infinity
    for (const p of this.things) {
      const logs = 'key' in p && p.key === 'wood' && this.battle && !preparation(this.battle, p)
      const r = logs ? 66 : size(p)
      const troop = 'kind' in p && isTroop(p.kind)
      const { x, y } = this.drawn(p)
      // Far out, a unit stays large enough to click.
      const min = troop ? 13 / this.zoom : 0
      const dx = (x - at.x) / Math.max(min, r * 0.42),
        dy = ((y - at.y) * tilt + (logs ? 26 : base(p)) - r * 0.43) / Math.max(min, r * 0.51)
      const s = (dx * dx + dy * dy) * (troop ? 0.6 : 1)
      const rank = s - (prefer(p) ? 2 : 0)
      if (s < 1.15 && rank < score) {
        hit = p
        score = rank
      }
    }
    return hit
  }
  refresh(b: Battle) {
    const W = this.width,
      H = this.height
    const { units, things } = observations(b, this.side, this.memory)
    const depth = (p: Target) =>
      p.y - ('key' in p ? (p.key === 'wood' && !b.taken[p.id] ? 0 : 85) : p.kind === 'farm' ? 55 : 0)
    this.things = things.sort((a, b) => depth(a) - depth(b))
    this.battle = b
    this.lodgers.clear()
    for (const p of b.pieces)
      if (p.inside && p.side === this.side) this.lodgers.set(p.inside, (this.lodgers.get(p.inside) ?? 0) + 1)
    this.nearby = units.filter((p) => p.side === this.side && isTroop(p.kind))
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
  piece(p: Piece, v: View, b: Battle, tick: number) {
    const time = tick * 100
    const g = this.g,
      st = stats[p.kind],
      isUnit = isTroop(p.kind),
      r = st.radius
    const loc = glide(this.pos.get(p.id), b, p, tick)
    this.pos.set(p.id, loc)
    const x = loc.x,
      y = loc.y * tilt,
      boxed = v.box && isUnit && p.side === this.side && this.inBox(p, v.box, v.cursor),
      sel = boxed || v.selected.includes(p.id),
      hover = v.hover === p.id
    const friendly = allied(b, p.side, this.side),
      color = banner(p.side)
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
      g.stroke()
      g.restore()
    }
    const z = p.kind === 'trebuchet' && p.deployed ? 146 : st.size
    g.save()
    g.translate(x, y + base(p))
    if (isUnit) actor(g, b, p, this.art, z, tick, loc)
    else if (p.kind === 'farm') structure(g, b, p, this.art, z, tick)
    else
      this.cutaway.draw(g, x, y + base(p), z, this.nearby, (ctx) => {
        ctx.save()
        structure(ctx, b, p.progress < 1 ? { ...p, progress: loc.progress } : p, this.art, z, tick)
        ctx.restore()
      })
    g.restore()
    g.save()
    g.translate(x, y)
    impact(g, p, this.art, tick, z, hover || sel)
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
      // More fires burn when the building is almost lost.
      for (let i = 0; i < (p.hp < st.hp * 0.2 ? 3 : 2); i++) {
        const spot = [-0.17, 0.16, 0][i] * z
        const loop = (time / 800 + i * 0.37 + p.id * 0.61) % 1
        burst(g, this.art, 'fire', loop, x + spot, y - z * (0.24 + i * 0.07), z * (0.34 + i * 0.05))
      }
    }
    if (p.healed && b.tick - p.healed < 9) {
      g.fillStyle = '#adff95'
      const top = y - z - 12 - (tick - p.healed) * 2
      g.fillRect(x - 2, top - 6, 4, 12)
      g.fillRect(x - 6, top - 2, 12, 4)
    }
    if ((p.warded ?? 0) > b.tick) {
      g.strokeStyle = '#a9e4ffcc'
      g.lineWidth = 2.5
      g.beginPath()
      g.ellipse(x, y - z / 2 + 6, 21, z / 2 + 8, 0, 0, Math.PI * 2)
      g.stroke()
    }
    const lodgers = this.lodgers.get(p.id)
    const stunned = (p.stunned ?? 0) > b.tick
    const hero = p.kind === 'hero'
    if (p.setup || p.scout || p.caravan?.loaded || lodgers || stunned || hero) {
      g.fillStyle = '#142132ed'
      g.fillRect(x - 26, y - z - 32, 52, 17)
      g.font = 'bold 12px Source'
      g.fillStyle = '#ffda89'
      g.textAlign = 'center'
      g.fillText(
        stunned
          ? 'Stunned'
          : hero
            ? 'Level ' + heroLevel(b.factions[p.side])
            : p.setup
              ? Math.ceil(p.setup / 10) + 's'
              : p.scout
                ? 'Scout'
                : lodgers
                  ? lodgers + ' inside'
                  : 'Gold',
        x,
        y - z - 19,
      )
    }
    const cap = maxHp(b, p)
    if (sel || hover || (p.progress > 0 && p.hp < cap - 0.1) || p.training > 0) {
      const width = (isUnit ? 36 : 80) / this.zoom,
        top = y + base(p) - z - 7
      g.fillStyle = '#151a1e'
      g.fillRect(x - width / 2 - 1, top - 1, width + 2, 6)
      g.fillStyle = p.progress < 1 ? '#ebba59' : color
      g.fillRect(x - width / 2, top, width * (p.progress < 1 ? loc.progress : clamp(loc.hp / cap, 0, 1)), 4)
    }
    if (sel && friendly && p.order?.type === 'bombard') crosshair(g, p.order.to, blast(p.kind))
    if ((sel || hover || charging(p)) && (p.windup || p.cargo || charging(p) || (p.cooldown > 0 && p.fired))) {
      const w = 36 / this.zoom
      const part = p.cargo
        ? p.cargo.amount / capacity(b.factions[p.side])
        : p.windup
          ? (tick - p.windup.start) / (p.windup.release - p.windup.start)
          : charging(p)
            ? 1
            : 1 - p.cooldown / reload(b, p)
      g.fillStyle = '#1c1a17'
      g.fillRect(x - w / 2, y + base(p) - z, w, 3)
      g.fillStyle = p.cargo ? '#ffe38a' : p.windup ? '#ff9052' : charging(p) ? '#fff396' : '#ffd676'
      g.fillRect(x - w / 2, y + base(p) - z, w * part, 2.5)
    }
  }
  draw(b: Battle, v: View, time: number, fraction: number) {
    const W = this.width,
      H = this.height
    const tick = b.tick + fraction
    if (this.lastTick !== b.tick || this.battle !== b) {
      this.refresh(b)
      mourn(b, this.pos)
    }
    if (this.zoom !== this.goal) this.approach(time - this.lastTime)
    this.lastTime = time
    const g = this.g
    const start = this.point(0, 0),
      end = this.point(this.w, this.h)
    g.save()
    g.scale(this.zoom, this.zoom)
    g.translate(-start.x, -start.y * tilt)
    g.drawImage(this.ground, 0, 0, W, H * tilt)
    remains(g, b, this.side, this.art, tick)
    const tiles = ground(b)
    for (const s of this.sparks) {
      const y = (s.y * H + time * 0.016) % H
      g.fillStyle = 'rgba(199,249,255,' + (0.32 + 0.27 * Math.sin(y / 17)) + ')'
      // The glints of a lake need more places, because many of them are on land.
      const x = tiles ? ((s.x + 80) / 160) * W : river(y, b) + s.x
      if (!tiles || (!tiles.rock && tiles.gap({ x, y }) < -25)) g.fillRect(x, y * tilt, 8, 1.5)
    }
    // A lair stays on the ground while its creatures are away, until somebody builds there.
    for (const c of b.camps ?? []) {
      if (Math.abs(c.x - this.center.x) > this.w / this.zoom || Math.abs(c.y - this.center.y) > this.h / this.zoom)
        continue
      if (!explored(b, this.side, c) || b.shrines?.some((s) => dist(s, c) < 50)) continue
      if (b.pieces.some((p) => !isTroop(p.kind) && dist(p, c) < 160)) continue
      const nest = packs[c.pack].tier === 3
      sprite(g, this.art.shrines, nest ? 4 : 5, c.x, (c.y - 45) * tilt, nest ? 150 : 104)
    }
    for (const s of b.shrines ?? []) {
      const owner = shrineOwner(s)
      const x = s.x,
        y = s.y * tilt
      g.lineWidth = 2
      oval(g, x, y, 109, '#ecc88926', tilt)
      oval(g, x, y, 109, owner === undefined ? '#f9ce7f99' : colors[owner], tilt, true)
      if (s.key) sprite(g, this.art.shrines, ['wood', 'food', 'stone', 'gold'].indexOf(s.key), x, y + 24, 132)
      else sprite(g, this.art.frontier, 5, x, y + 17, 112)
      g.fillStyle = '#171916'
      g.fillRect(x - 34, y - 112, 68, 8)
      g.fillStyle = colors[s.claimant ?? (s.control < 0 ? 1 : 0)]
      g.fillRect(x - 32, y - 110, (64 * Math.abs(s.control)) / captureTicks, 4)
      g.fillStyle = '#ffdd87'
      g.textAlign = 'center'
      g.font = 'bold 16px Source'
      g.shadowColor = '#111'
      g.shadowBlur = 5
      g.fillText(
        s.contested
          ? 'Contested'
          : owner === undefined
            ? s.key
              ? 'Shrine of ' + s.key
              : 'River shrine'
            : '+2 ' + (s.key ?? 'gold') + '/s',
        x,
        y - 119,
      )
      g.shadowBlur = 0
    }
    for (const i of b.items ?? []) {
      if (!visible(b, this.side, i)) continue
      const y = i.y * tilt
      g.drawImage(this.shadow, i.x - 32, y - 20, 64, 40)
      sprite(g, this.art.creatures[0], 5, i.x, y + 14, 50)
      g.font = 'bold 13px Source'
      g.textAlign = 'center'
      g.lineWidth = 3
      g.strokeStyle = '#142132'
      g.fillStyle = '#ffda89'
      g.strokeText(items[i.item].name, i.x, y - 42)
      g.fillText(items[i.item].name, i.x, y - 42)
    }
    const fallen = [...this.pos.values()].filter((q) => q.fell !== undefined).sort((a, z) => a.y - z.y)
    for (const p of this.things) {
      while (fallen[0]?.y < p.y) falling(g, b, fallen.shift()!, this.art, tick)
      if (p.x < start.x - 180 || p.x > end.x + 180 || p.y < start.y - 130 || p.y > end.y + 360) continue
      if ('kind' in p) {
        const past = this.memory.get(p.id)
        const then = past?.piece === p ? { ...b, factions: b.factions.with(p.side, past.faction) } : b
        this.piece(p, v, then, tick)
      } else {
        const y = p.y * tilt
        const w = p.size * (p.sprite > 2 ? 1.22 : 0.93)
        g.drawImage(this.shadow, p.x - w * 0.41, y - w * 0.29, w, w * 0.63)
        if (v.hover === p.id || v.selected.includes(p.id)) {
          g.lineWidth = 2.1
          oval(g, p.x, y, p.size * 0.4, '#ffedaf', 0.56, true)
        }
        if (p.key === 'wood' && !b.taken[p.id]) {
          g.save()
          g.translate(p.x, y)
          this.cutaway.draw(g, p.x, y, p.size, this.nearby, (ctx) => {
            ctx.save()
            ctx.translate(-p.x, -y)
            resource(ctx, b, p, this.art, tick)
            ctx.restore()
          })
          g.restore()
        } else resource(g, b, p, this.art, tick)
      }
    }
    for (const q of fallen) falling(g, b, q, this.art, tick)
    effects(g, b, this.side, fraction, this.art)
    g.drawImage(this.fog.canvas, 0, 0, W, H * tilt)
    orderMarkers(g, b, this.nearby, v, this.zoom, tick)
    const flags = drawRallies(g, b, this.side, v, this.zoom, time)
    for (const e of b.reports ?? [])
      if (e.type === 'signal' && allied(b, this.side, e.side)) {
        g.lineWidth = 3
        oval(g, e.x, e.y * tilt, 22 + ((b.tick - e.tick) % 20) * 3, colors[e.side], tilt, true)
        g.fillStyle = colors[e.side]
        g.fillRect(e.x, e.y * tilt - 60, 3, 60)
        g.fillRect(e.x, e.y * tilt - 60, 24, 14)
      }
    if (v.advancedAt !== undefined) celebrate(g, b, this.side, time - v.advancedAt)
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
    if (v.hint === 'Move') {
      g.lineWidth = 1.6 / this.zoom
      oval(g, at.x, at.y * tilt, 11 / this.zoom, '#ffffa8b0', 0.6, true)
    } else if (v.hint) {
      const size = 1 / this.zoom
      g.save()
      g.translate(at.x + 16 * size, at.y * tilt + 20 * size)
      g.scale(size, size)
      g.font = 'bold 13px Source'
      g.textAlign = 'left'
      g.fillStyle = '#142132ed'
      g.fillRect(0, 0, g.measureText(v.hint).width + 12, 19)
      g.fillStyle = v.hint === 'Attack' ? '#ff8a72' : '#ffda89'
      g.fillText(v.hint, 6, 14)
      g.restore()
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
    m.drawImage(this.fog.canvas, 0, 0, W / 10, H / 10)
    for (const s of b.shrines ?? []) {
      m.save()
      m.translate(s.x / 10, s.y / 10)
      m.rotate(Math.PI / 4)
      m.scale(Math.max(1, W / 4320), Math.max(1, W / 4320))
      const owner = shrineOwner(s)
      m.fillStyle = owner === undefined ? '#ffce5d' : colors[owner]
      m.strokeStyle = '#211606'
      m.lineWidth = 2
      m.fillRect(-5, -5, 10, 10)
      m.strokeRect(-5, -5, 10, 10)
      m.restore()
    }
    // Every camp shows its strength from the start. An empty camp goes away once somebody has seen it.
    for (const c of b.camps ?? []) {
      if (c.due !== undefined && explored(b, this.side, c)) continue
      const { tier } = packs[c.pack],
        r = (tier === 3 ? 8 : 4.5) * Math.max(1, W / 4320)
      m.lineWidth = 2
      oval(m, c.x / 10, c.y / 10, r, ['#5fd457', '#ffa12b', '#f2402c', '#f2402c'][tier], 1)
      oval(m, c.x / 10, c.y / 10, r, tier === 3 ? '#ffe27a' : '#1a1208', 1, true)
    }
    for (const p of this.things)
      if ('kind' in p && p.kind === 'monument' && p.progress === 1) {
        oval(m, p.x / 10, p.y / 10, 12, '#ffde76', 1, true)
        oval(m, p.x / 10, p.y / 10, 7, colors[p.side], 1)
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
        m.fillStyle = banner(p.side)
        m.fillRect(p.x / 10 - r / 2, p.y / 10 - r / 2, r, r)
      }
    miniRallies(m, flags)
    m.strokeStyle = '#fff5ce'
    m.lineWidth = 2
    m.strokeRect(start.x / 10, start.y / 10, (end.x - start.x) / 10, (end.y - start.y) / 10)
  }
}
