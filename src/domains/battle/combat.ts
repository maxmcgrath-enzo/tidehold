import {
  allied,
  eliminate,
  report,
  type Battle,
  type Kind,
  type Piece,
  type Point,
  type Shot,
  type Side,
  damage,
  reach,
  isBow,
  isTroop,
  stats,
  stepMs,
} from './catalog'
import { dist, trace } from './world'

export const inRange = (b: Battle, p: Piece, t: Piece) => dist(p, t) <= reach(b, p) + stats[t.kind].radius
export const artillery = (k: Kind) => k === 'catapult' || k === 'trebuchet'
export const blast = (k: Kind) => (k === 'catapult' ? 87 : k === 'trebuchet' ? 62 : 0)
export const reload = (b: Battle, p: Piece) =>
  stats[p.kind].reload / (isBow(p.kind) && b.factions[p.side].house === 2 ? 1.2 : 1)
const position = ({ x, y }: Point) => ({ x, y })

function hit(b: Battle, side: Side, t: Piece, amount: number) {
  t.hp -= Math.ceil(amount)
  t.hit = b.tick
  report(b, t.side, t, 'Under attack' + (b.options.players ? ' by ' + b.options.players[side].name : ''), 'attack')
  if (t.hp > 0) return
  b.factions[side].kills++
  trace(b, { ...position(t), tick: b.tick, type: isTroop(t.kind) ? 'fallen' : 'ruin', size: stats[t.kind].size })
  if (t.kind === 'hall') {
    eliminate(b, t.side, 'conquest')
  }
}

export function strike(b: Battle, p: Piece, target: Piece | Point) {
  const q = 'kind' in target ? target : undefined
  const { kind, side } = p
  const to = position(target)
  p.aim = to
  p.fired = b.tick
  p.facing = Math.sign(to.x - p.x)
  p.cooldown = reload(b, p)
  if (stats[kind].range < 100) {
    if (!q) return
    hit(b, side, q, damage(b, p, q))
    if (kind === 'warden')
      for (const t of b.pieces) {
        if (t !== q && !allied(b, t.side, side) && t.hp > 0 && !t.sheltered && dist(t, q) <= 54)
          hit(b, side, t, damage(b, p, t) / 2)
      }
    return
  }
  const speed = artillery(kind) ? 370 : kind === 'gunner' ? 1400 : 800
  const ticks = Math.max(2, Math.ceil((dist(p, to) * 1000) / (speed * stepMs)))
  if (!artillery(kind) && q?.velocity && b.factions[side].research.includes('ballistics')) {
    to.x += q.velocity.x * ticks
    to.y += q.velocity.y * ticks
  }
  ;(b.shots ??= []).push({
    from: position(p),
    to,
    kind,
    side,
    power: damage(b, p),
    target: q?.id,
    start: b.tick,
    end: b.tick + ticks,
  })
}

function impact(b: Battle, s: Shot) {
  const radius = blast(s.kind)
  if (radius) trace(b, { ...s.to, tick: b.tick, type: 'impact', size: radius })
  for (const t of b.pieces) {
    if (t.hp <= 0 || allied(b, t.side, s.side) || t.sheltered || (!radius && t.id !== s.target)) continue
    const gap = dist(s.to, t) - stats[t.kind].radius
    if (gap > (radius || 24)) continue
    const scale = radius && gap > radius * 0.27 ? 0.5 : 1
    hit(b, s.side, t, damage(b, s, t, s.power) * scale)
    if (b.winner !== undefined) break
  }
}
export function resolveShots(b: Battle) {
  if (!b.shots?.length) return
  b.shots = b.shots.filter((s) => {
    if (s.end > b.tick) return true
    if (b.winner === undefined) impact(b, s)
    return false
  })
}
