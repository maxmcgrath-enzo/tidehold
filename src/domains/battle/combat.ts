import {
  allied,
  charging,
  eliminate,
  report,
  type Battle,
  type Kind,
  type Piece,
  type Point,
  type Shot,
  type Side,
  damage,
  shelteredCount,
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
  t.wound = Math.ceil(amount)
  t.hp -= t.wound
  t.hit = b.tick
  report(b, t.side, t, 'Under attack' + (b.options.players ? ' by ' + b.options.players[side].name : ''), 'attack')
  if (t.hp > 0) return
  b.factions[side].kills++
  trace(b, { ...position(t), tick: b.tick, type: isTroop(t.kind) ? 'fallen' : 'ruin', size: stats[t.kind].size })
  if (t.kind === 'hall') {
    for (const p of b.pieces) if (p.sheltered === t.id) p.sheltered = false
    if (!b.pieces.some((p) => p.kind === 'hall' && p.side === t.side && p.hp > 0 && p.progress === 1))
      eliminate(b, t.side, 'conquest')
  }
}

export function windup(kind: Kind) {
  if (!isTroop(kind)) return 0
  if (artillery(kind)) return 5
  if (kind === 'ram' || kind === 'gunner') return 4
  return stats[kind].range >= 100 ? 3 : 2
}

// Attacks commit to the target before contact. A new order can interrupt the windup.
export function strike(b: Battle, p: Piece, target: Piece | Point) {
  const q = 'kind' in target ? target : undefined
  p.facing = Math.sign(target.x - p.x)
  if (charging(p) && q && isTroop(q.kind) && !(q.kind === 'pike' && q.holding)) {
    const v = p.velocity
    if (v && v.x * (q.x - p.x) + v.y * (q.y - p.y) > 0) {
      p.charged = b.tick
      release(b, p, q, 0)
      p.runUp = undefined
      return
    }
  }
  p.runUp = undefined
  const ticks = windup(p.kind)
  if (!ticks) return release(b, p, target, 0)
  p.aim = position(target)
  p.windup = { start: b.tick, release: b.tick + ticks, target: q?.id }
}
export function finishStrike(b: Battle, p: Piece) {
  const ready = p.windup!
  const q = ready.target ? b.pieces.find((t) => t.id === ready.target) : undefined
  const distance = q ? dist(p, q) - stats[q.kind].radius : 0
  if (
    ready.target &&
    (!q ||
      q.sheltered ||
      q.hp <= 0 ||
      allied(b, q.side, p.side) ||
      distance > reach(b, p) + 10 ||
      (p.kind === 'trebuchet' && distance < 135))
  ) {
    p.windup = undefined
    return
  }
  if (q) {
    p.aim = position(q)
    p.facing = Math.sign(q.x - p.x)
  }
  if (b.tick < ready.release) return
  p.windup = undefined
  if (p.aim) release(b, p, q ?? p.aim, ready.release - ready.start)
}
function release(b: Battle, p: Piece, target: Piece | Point, prepared: number) {
  const q = 'kind' in target ? target : undefined
  const { kind, side } = p
  const to = position(target)
  p.aim = to
  p.fired = b.tick
  p.facing = Math.sign(to.x - p.x)
  p.cooldown = Math.max(0, reload(b, p) - (prepared * stepMs) / 1000)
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
  const arrows = kind === 'hall' ? Math.max(1, shelteredCount(b, p)) : 1
  const shots = (b.shots ??= [])
  const power = damage(b, p)
  for (let i = 0; i < arrows; i++) {
    const from = position(p)
    // Spread the volley across the battlements, with one impact per arrow.
    if (arrows > 1) {
      const a = (2 * Math.PI * i) / arrows
      from.x += 56 * Math.cos(a)
      from.y += 34 * Math.sin(a)
    }
    shots.push({ from, to, kind, side, power, target: q?.id, start: b.tick, end: b.tick + ticks })
  }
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
