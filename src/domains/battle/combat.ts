import {
  allied,
  braced,
  creatures,
  factionOf,
  neutral,
  charging,
  eliminate,
  heroes,
  heroLevel,
  maxHp,
  pieceName,
  powerScale,
  recharge,
  training,
  report,
  type Battle,
  type Effect,
  type Kind,
  type Piece,
  type Point,
  type Shot,
  type Side,
  damage,
  shelteredCount,
  siegePace,
  reach,
  isBow,
  isTroop,
  stats,
  stepMs,
} from './catalog'
import { pieceOf, dist, trace } from './world'
import { collect } from './economy'

export const inRange = (b: Battle, p: Piece, t: Piece) => dist(p, t) <= reach(b, p) + stats[t.kind].radius
export const artillery = (k: Kind) => k === 'catapult' || k === 'trebuchet'
export const blast = (k: Kind) => (k === 'catapult' ? 87 : k === 'trebuchet' ? 62 : k === 'dragon' ? 50 : 0)
export const reload = (b: Battle, p: Piece) =>
  stats[p.kind].reload / (isBow(p.kind) && b.factions[p.side].house === 2 ? 1.2 : 1)
const position = ({ x, y }: Point) => ({ x, y })

function hit(b: Battle, side: Side, t: Piece, amount: number) {
  t.wound = Math.ceil(amount)
  t.hp -= t.wound
  t.hit = b.tick
  const { players } = b.options
  const by = side === neutral ? ' by wild creatures' : players ? ' by ' + players[side].name : ''
  if (t.side !== neutral) report(b, t.side, t, 'Under attack' + by, 'attack')
  if (t.hp > 0) return
  if (side !== neutral && t.side !== neutral) b.factions[side].kills++
  if (t.item !== undefined) (b.items ??= []).push({ ...position(t), item: t.item })
  learn(b, side, t)
  if (side !== neutral && t.side === neutral) reward(b, side, t)
  trace(b, { ...position(t), tick: b.tick, type: isTroop(t.kind) ? 'fallen' : 'ruin', size: stats[t.kind].size })
  if (t.kind === 'hall') {
    if (!b.pieces.some((p) => p.kind === 'hall' && p.side === t.side && p.hp > 0 && p.progress === 1))
      eliminate(b, t.side, 'conquest')
  }
}

// Creatures pay gold. A dragon pays the complete alliance.
function reward(b: Battle, side: Side, t: Piece) {
  const amount = 8 * worth(t.kind)
  collect(b, side, 'gold', amount)
  trace(b, { ...position(t), tick: b.tick, type: 'income', side, key: 'gold', amount })
  if (t.kind !== 'dragon' && t.kind !== 'hydra') return
  b.factions.forEach((f, i) => {
    if (f.defeated) return
    const friend = allied(b, i, side)
    if (friend) collect(b, i, 'gold', 250)
    report(
      b,
      i,
      t,
      pieceName(b, t) + ' fell' + (friend ? '. Your alliance gains 250 gold each' : ' to your enemies'),
    )
  })
}
export const worth = (k: Kind) =>
  k in creatures ? creatures[k as keyof typeof creatures] : k === 'hero' ? 6 : isTroop(k) ? 1 : 3
function learn(b: Battle, side: Side, fallen: Piece) {
  const hero = b.pieces.find((p) => p.side === side && p.kind === 'hero' && p.hp > 0)
  if (!hero || dist(hero, fallen) > 420) return
  const f = b.factions[side]
  const level = heroLevel(f)
  f.valor = (f.valor ?? 0) + worth(fallen.kind)
  if (heroLevel(f) === level) return
  hero.hp = maxHp(b, hero)
  const learned = heroes[f.house].skills.filter(
    (_, i) => training[i].level > level && training[i].level <= heroLevel(f),
  )
  report(
    b,
    side,
    hero,
    [pieceName(b, hero) + ' reached level ' + heroLevel(f), ...learned.map((s) => 'learned ' + s.name)].join(
      ' and ',
    ),
  )
}
export function unleash(b: Battle, p: Piece, skill = 0) {
  if ((p.stunned ?? 0) > b.tick) return 'Your hero cannot act now'
  const f = b.factions[p.side]
  const { name, ...effect } = heroes[f.house].skills[skill]
  if (heroLevel(f) < training[skill].level) return name + ' needs hero level ' + training[skill].level
  const wait = (p.rest?.[skill] ?? 0) - b.tick
  if (wait > 0) return name + ' · Ready in ' + Math.ceil(wait / 10) + 's'
  p.rest = training.map((_, i) => (i === skill ? b.tick + recharge(f, i) : (p.rest?.[i] ?? 0)))
  cast(b, p, effect, powerScale(f))
}
// An effect of a skill or an item on everybody around the hero.
export function cast(b: Battle, p: Piece, { radius, harm, heal, stun, inspire, ward }: Effect, scale = 1) {
  trace(b, {
    ...position(p),
    tick: b.tick,
    type: 'power',
    size: Math.max(60, radius),
    side: p.side,
    healing: !harm && !stun,
    look: harm ? 'harm' : stun ? 'stun' : heal ? 'heal' : 'ward',
  })
  // A short effect must not cut a longer one that still runs.
  const last = (until = 0, ticks: number) => Math.max(until, b.tick + ticks)
  for (const t of b.pieces) {
    // A radius of zero is for the hero alone.
    if (t.hp <= 0 || t.sheltered || (t !== p && (!radius || dist(p, t) > radius + stats[t.kind].radius))) continue
    const troop = isTroop(t.kind)
    if (allied(b, p.side, t.side)) {
      if (!troop) continue
      if (heal && t.hp < maxHp(b, t)) {
        t.hp = Math.min(maxHp(b, t), t.hp + heal * scale)
        t.healed = b.tick
      }
      if (inspire) t.inspired = last(t.inspired, inspire)
      if (ward) t.warded = last(t.warded, ward)
      continue
    }
    if (stun && troop) t.stunned = last(t.stunned, stun)
    if (harm) {
      const pace = t.kind === 'hall' ? siegePace(b) : 1
      hit(b, p.side, t, (harm * scale * pace) / ((t.warded ?? 0) > b.tick ? 2 : 1))
    }
    if (b.winner !== undefined) return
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
  if (charging(p) && q && isTroop(q.kind) && !braced(q)) {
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
  const q = ready.target ? pieceOf(b, ready.target) : undefined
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
  if (!artillery(kind) && q?.velocity && factionOf(b, side).research.includes('ballistics')) {
    to.x += q.velocity.x * ticks
    to.y += q.velocity.y * ticks
  }
  const arrows = kind === 'hall' ? Math.max(1, shelteredCount(b, p)) : 1
  const shots = (b.shots ??= [])
  const power = damage(b, p),
    // Soldiers inside strengthen one arrow. The arrows of the villagers have the plain attack of the hall.
    plain = damage(b, { side, kind })
  for (let i = 0; i < arrows; i++) {
    const from = position(p)
    // Spread the volley across the battlements, with one impact per arrow.
    if (arrows > 1) {
      const a = (2 * Math.PI * i) / arrows
      from.x += 56 * Math.cos(a)
      from.y += 34 * Math.sin(a)
    }
    shots.push({ from, to, kind, side, power: i ? plain : power, target: q?.id, start: b.tick, end: b.tick + ticks })
  }
}

function impact(b: Battle, s: Shot) {
  const radius = blast(s.kind)
  if (radius) trace(b, { ...s.to, tick: b.tick, type: 'impact', size: radius })
  for (const t of b.pieces) {
    if (t.hp <= 0 || allied(b, t.side, s.side) || t.sheltered || (!radius && t.id !== s.target)) continue
    if (s.side === neutral && !isTroop(t.kind)) continue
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

export function carry(b: Battle, p: Piece, item: number) {
  setItems(b, p, [...(b.factions[p.side].items ?? []), item])
}
// Keep the share of health, so that nobody heals by dropping an item and taking it again.
export function setItems(b: Battle, p: Piece, list: number[]) {
  const before = maxHp(b, p)
  b.factions[p.side].items = list
  p.hp *= maxHp(b, p) / before
}
