import {
  allied,
  bonus,
  factionOf,
  items,
  maxItems,
  neutral,
  pieceName,
  chargeDistance,
  canGuard,
  report,
  type Battle,
  maxHp,
  maxRadius,
  monumentTicks,
  plannedMinutes,
  isMilitary,
  lodging,
  occupants,
  isHealer,
  promotion,
  type Piece,
  type Side,
  type Point,
  captureTicks,
  shrineOwner,
  stats,
  reach,
  isTroop,
  product,
  population,
  stepMs,
} from './catalog'
import {
  pieceOf,
  repopulate,
  survey,
  scoutingGoal,
  home,
  dist,
  spawn,
  clamp,
  worldWidth,
  worldHeight,
  water,
} from './world'
import { startTrade, routeIncome, release } from './orders'
import { checkMission } from './missions'
import { playComputers } from './strategy'
import { walk, blocked, trainingExit } from './movement'
import { strike, resolveShots, inRange, finishStrike, carry } from './combat'
import { collect, harvest, deliver, construct, farm } from './economy'
const dt = stepMs / 1000
function produce(b: Battle, p: Piece) {
  const f = b.factions[p.side]
  if (p.kind === 'farm') farm(b, p)
  const k = p.queue[0]
  if (!k) return
  const { seconds } = product(k, f.age)
  p.training += dt
  if (p.training + 1e-7 < seconds) return
  if (isTroop(k)) {
    // Check at the actual exit so simultaneous completions cannot claim the same bed.
    const { used, limit } = population(b, p.side)
    if (used >= limit) {
      p.training = seconds
      return
    }
  }
  p.training = 0
  p.queue.shift()
  const name = product(k, f.age, f.house).name
  if (isTroop(k)) {
    const q = spawn(b, p.side, k, trainingExit(b, p, k))
    report(b, p.side, q, name + ' trained', 'news', q.id)
    if (k === 'cart' && !p.rally) startTrade(b, q, p)
    else if (p.rallyNode && k === 'worker') q.order = { type: 'target', id: p.rallyNode }
    else if (p.rally) q.order = { type: 'move', to: p.rally }
    return
  }
  report(b, p.side, p, name + ' complete')
  if (k === 'advance') f.age++
  else {
    f.research.push(k)
    for (const q of b.pieces) {
      if (q.side !== p.side || q.hp <= 0) continue
      const bonus = promotion(f, q.kind)
      if (bonus?.tech === k) q.hp += bonus.hp
    }
  }
}
// A creature that was hit a moment ago looks and runs farther, so archers cannot kill it for free.
const provoked = (b: Battle, p: Piece) => p.side === neutral && b.tick - (p.hit ?? -99) < 30
// The pieces of this tick by map square, so that a search does not read the complete map.
// The margin covers all movement in one tick. New pieces join at the next tick.
const square = 150,
  margin = 60
// The alliance of all pieces in a square, or nothing when a square holds enemies of each other.
type Square = { list: Piece[]; alliance?: number }
let squares = new Map<number, Square>()
const alliance = (b: Battle, side: Side) => b.options.players?.[side]?.team || 1000 + side
function chart(b: Battle) {
  squares = new Map()
  for (const p of b.pieces) {
    const key = Math.floor(p.y / square) * 200 + Math.floor(p.x / square),
      own = alliance(b, p.side)
    const at = squares.get(key)
    if (!at) squares.set(key, { list: [p], alliance: own })
    else {
      at.list.push(p)
      if (at.alliance !== own) at.alliance = undefined
    }
  }
}
// Squares that hold only the given alliance are left out.
function around(p: Point, r: number, except?: number) {
  const reach = r + margin,
    right = Math.floor((p.x + reach) / square),
    bottom = Math.floor((p.y + reach) / square)
  const found: Piece[] = []
  for (let y = Math.floor((p.y - reach) / square); y <= bottom; y++)
    for (let x = Math.floor((p.x - reach) / square); x <= right; x++) {
      const at = squares.get(y * 200 + x)
      if (at && (at.alliance === undefined || at.alliance !== except)) for (const q of at.list) found.push(q)
    }
  return found
}
function opponent(b: Battle, p: Piece, ward?: Piece) {
  if (p.kind === 'worker' || p.stance === 'Passive' || !stats[p.kind].power) return
  const s = stats[p.kind]
  const range = Math.max(
    reach(b, p),
    s.speed && p.stance !== 'Hold' && p.kind !== 'trebuchet' ? (provoked(b, p) ? 420 : 191) : 0,
  )
  let best: Piece | undefined,
    value = Infinity
  // Most pieces are far away, so reject them before the slower checks.
  const far = range + maxRadius
  for (const q of around(p, far, alliance(b, p.side))) {
    if (Math.abs(p.x - q.x) > far || Math.abs(p.y - q.y) > far) continue
    if (allied(b, p.side, q.side) || q.sheltered || q.hp <= 0) continue
    if (p.side === neutral && !isTroop(q.kind)) continue
    const radius = stats[q.kind].radius
    if (Math.abs(p.x - q.x) > range + radius || Math.abs(p.y - q.y) > range + radius) continue
    if (ward && (!isTroop(q.kind) || dist(ward, q) > 215 + radius)) continue
    const d = dist(p, q) - radius
    if (p.kind === 'trebuchet' && (d < 135 || isTroop(q.kind))) continue
    if (d > range) continue
    const priority = d + ((p.kind === 'ram' || p.kind === 'catapult') === isTroop(q.kind) ? 130 : 0)
    if (priority < value) {
      best = q
      value = priority
    }
  }
  return best
}
function followRoute(b: Battle, p: Piece) {
  const o = p.order
  if (!o || o.type === 'target') return
  if (!walk(b, p, o.to, 13)) return
  if (o.type === 'patrol' && o.origin && !p.next?.length) {
    const march = o.march && { ...o.march, end: undefined }
    p.order = { type: 'patrol', to: o.origin, origin: o.to, march }
  } else p.order = undefined
}
function care(b: Battle, p: Piece) {
  const o = p.order
  const eligible = (t: Piece) =>
    allied(b, p.side, t.side) && t !== p && !t.sheltered && t.hp > 0 && isTroop(t.kind) && t.hp < maxHp(b, t)
  const ally =
    o?.type === 'target'
      ? [pieceOf(b, o.id)].find((t) => t && eligible(t))
      : around(p, reach(b, p))
          .filter((t) => eligible(t) && dist(p, t) < reach(b, p))
          .sort((a, c) => a.hp / stats[a.kind].hp - c.hp / stats[c.kind].hp)[0]
  if (!ally) {
    if (o?.type === 'target') p.order = undefined
    else followRoute(b, p)
    return
  }
  if (!walk(b, p, ally, reach(b, p)) || p.cooldown) return
  p.facing = Math.sign(ally.x - p.x)
  p.cooldown = 1
  const f = b.factions[p.side]
  ally.healed = b.tick
  ally.hp = Math.min(
    maxHp(b, ally),
    ally.hp + (f.research.includes('herbs') ? 24 : 12) * (f.house === 6 ? 1.5 : 1),
  )
}
function caravan(b: Battle, p: Piece) {
  const route = p.caravan!
  const a = pieceOf(b, route.home),
    z = pieceOf(b, route.away)
  if (!a || !z) {
    p.caravan = undefined
    p.destination = undefined
    return
  }
  const dest = route.loaded ? a : z
  p.destination = { x: dest.x, y: dest.y }
  if (!walk(b, p, dest, stats.market.radius + 12)) return
  if (route.loaded) {
    const n = routeIncome(a, z)
    collect(b, p.side, 'gold', n)
    if (b.mission?.chapter === 0 && p.side === 0) b.mission.progress += n
  }
  route.loaded = !route.loaded
}
function explore(b: Battle, p: Piece) {
  if (!p.destination || dist(p, p.destination) < 165 || b.tick % 180 === 0) p.destination = scoutingGoal(b, p)
  if (p.destination) walk(b, p, p.destination, 30)
  else p.scout = false
}
function siege(b: Battle, p: Piece) {
  if (p.setup) {
    if (--p.setup === 0) {
      p.deployed = !p.deployed
      p.aim = undefined
    }
    return
  }
  const order = p.order
  if (order?.type === 'bombard') return bombard(b, p, order.to)
  if (order && order.type !== 'target') {
    if (order.type === 'march' && opponent(b, p)) {
      p.order = undefined
      if (!p.deployed) p.setup = 30
      return
    }
    if (p.deployed) p.setup = 30
    else followRoute(b, p)
    return
  }
  const q = order
    ? [pieceOf(b, order.id)].find((t) => t && t.hp > 0 && !t.sheltered)
    : p.deployed
      ? opponent(b, p)
      : undefined
  if (!q) {
    p.order = undefined
    return
  }
  const d = dist(p, q) - stats[q.kind].radius
  if (d < 135) {
    p.order = undefined
    return
  }
  if (d > reach(b, p)) {
    if (p.deployed) p.setup = 30
    else walk(b, p, q, reach(b, p) + stats[q.kind].radius)
  } else if (!p.deployed) p.setup = 30
  else if (!p.cooldown) strike(b, p, q)
}
function bombard(b: Battle, p: Piece, to: Point) {
  const d = dist(p, to)
  if (p.kind === 'trebuchet' && d < 135) {
    p.order = undefined
    return
  }
  if (d > reach(b, p)) {
    if (p.deployed) p.setup = 30
    else walk(b, p, to, reach(b, p))
  } else if (p.kind === 'trebuchet' && !p.deployed) p.setup = 30
  else if (!p.cooldown) strike(b, p, to)
}
function enter(b: Battle, p: Piece, id: number) {
  const host = b.pieces.find((q) => q.id === id && q.hp > 0)
  if (!host || occupants(b, host).length >= (lodging[host.kind] ?? 0)) {
    p.order = undefined
    return
  }
  if (!walk(b, p, host, stats[host.kind].radius + 24)) return
  p.sheltered = true
  p.inside = host.id
  p.order = undefined
  p.next = undefined
}
function lodge(b: Battle, p: Piece) {
  const host = pieceOf(b, p.inside)
  if (!host) return release(b, p)
  p.x = host.x
  p.y = host.y
  p.hp = Math.min(maxHp(b, p), p.hp + dt * 3)
}
function act(b: Battle, p: Piece) {
  // Resting creatures look around twice each second. This keeps large matches fast.
  if (p.side === neutral && !p.moving && !p.cooldown && !p.windup && (b.tick + p.id) % 5) return
  p.moving = false
  p.working = false
  p.cooldown = Math.max(0, p.cooldown - dt)
  if (p.kind === 'worker' && b.factions[p.side].alarm) {
    p.windup = undefined
    if (!p.inside) {
      let hall: Piece | undefined
      for (const q of b.pieces) {
        if (q.side !== p.side || q.kind !== 'hall' || q.progress < 1 || q.hp <= 0) continue
        if (!hall || dist(p, q) < dist(p, hall)) hall = q
      }
      if (!hall || !walk(b, p, hall, stats.hall.radius + 24)) return
      p.sheltered = true
      p.inside = hall.id
    }
    return lodge(b, p)
  }
  if (p.inside) return lodge(b, p)
  if ((p.stunned ?? 0) > b.tick) {
    p.windup = undefined
    return
  }
  if (p.windup) return finishStrike(b, p)
  if (p.delivery) return deliver(b, p)
  if (!p.order && p.next?.length) p.order = p.next.shift()
  if (p.scout) return explore(b, p)
  if (p.caravan) return caravan(b, p)
  if (p.kind === 'trebuchet') return siege(b, p)
  const order = p.order
  if (order?.type === 'target' && order.enter) return enter(b, p, order.id)
  if (order?.type === 'bombard') return bombard(b, p, order.to)
  if (order?.type === 'move') {
    // A unit that waits in its place for the rest of the group defends itself.
    if (walk(b, p, order.to, 12) || (dist(p, order.to) <= 12 && opponent(b, p))) p.order = undefined
    return
  }
  if (order?.type === 'patrol') order.origin ??= { x: p.x, y: p.y }
  if (isHealer(p.kind)) return care(b, p)
  let q: Piece | undefined
  if (order?.type === 'target') {
    if (order.id < 0) return harvest(b, p, order.id)
    q = pieceOf(b, order.id)
    if (!q || q.sheltered || q.hp <= 0) {
      p.order = undefined
      return
    }
    if (allied(b, p.side, q.side) && canGuard(p.kind)) {
      const ward = q
      const gap = dist(p, ward)
      const attacker = gap <= 225 ? opponent(b, p, ward) : undefined
      if (!attacker) {
        if (gap > 84) walk(b, p, ward, 62)
        return
      }
      q = attacker
    }
    if (q.side === p.side) return construct(b, p, q)
    if (!isTroop(p.kind) && !inRange(b, p, q)) {
      p.order = undefined
      q = opponent(b, p)
    }
  } else q = opponent(b, p)
  if (p.stance === 'Defensive' && !order) {
    // Chase only near the post, then go back to it.
    const post = (p.post ??= { x: p.x, y: p.y })
    if (q && dist(post, q) > (provoked(b, p) ? 420 : 240)) q = undefined
    if (!q && dist(post, p) > 30) {
      walk(b, p, post, 12)
      return
    }
    if (!q && p.side === neutral) p.hp = Math.min(maxHp(b, p), p.hp + maxHp(b, p) * 0.025)
  }
  if (!q) return followRoute(b, p)
  if (walk(b, p, q, reach(b, p) + stats[q.kind].radius) && p.cooldown <= 0) strike(b, p, q)
}
function separate(b: Battle) {
  for (const p of b.pieces) {
    if (p.sheltered || !isTroop(p.kind)) continue
    for (const q of around(p, 46)) {
      // Handle each pair once.
      if (q.id >= p.id || q.sheltered || q.hp <= 0 || !isTroop(q.kind)) continue
      if (p.deployed && q.deployed) continue
      if (Math.abs(q.x - p.x) > 46 || Math.abs(q.y - p.y) > 46) continue
      const d = dist(p, q)
      // Give friendly front-line units room to swing, especially along the foreshortened axis.
      const engaged = p.windup || q.windup || p.cooldown || q.cooldown
      const padding =
        engaged && allied(b, p.side, q.side) && isMilitary(p.kind) && isMilitary(q.kind)
          ? 4 + (4 * Math.abs(p.y - q.y)) / (d || 1)
          : !engaged && !p.moving && !q.moving && !p.working && !q.working
            ? 7
            : 0
      const overlap = (stats[p.kind].radius + stats[q.kind].radius + padding - d) * 0.38
      if (overlap <= 0) continue
      const dx = d ? (p.x - q.x) / d : 1,
        dy = d ? (p.y - q.y) / d : 0
      for (const unit of [p, q]) {
        if (unit.deployed) continue
        const amount = unit === p ? overlap : -overlap
        const pos = {
          x: clamp(unit.x + dx * amount, 9, worldWidth(b) - 9),
          y: clamp(unit.y + dy * amount, 9, worldHeight(b) - 9),
        }
        if (!water(pos, b) && !blocked(b, unit, pos)) Object.assign(unit, pos)
      }
    }
  }
}
function houseCalls(b: Battle) {
  for (const q of b.pieces) {
    const f = factionOf(b, q.side)
    if (q.kind !== 'house' || q.progress < 1 || f.house !== 6) continue
    const remote = f.research.includes('telehealth')
    for (const p of b.pieces) {
      if (!isTroop(p.kind) || p.healed === b.tick || !allied(b, p.side, q.side)) continue
      const cap = maxHp(b, p)
      if (p.hp <= 0 || p.hp >= cap || dist(p, q) > (remote ? 340 : 170)) continue
      p.hp = Math.min(cap, p.hp + (remote ? 3 : 2))
      p.healed = b.tick
    }
  }
}
function tendHeroes(b: Battle) {
  for (const p of b.pieces) {
    if (p.kind !== 'hero' || p.sheltered) continue
    const f = b.factions[p.side]
    p.hp = Math.min(maxHp(b, p), p.hp + dt * bonus(f, 'mend'))
    const found = b.items?.find((i) => dist(i, p) < 60)
    if (!found || (f.items?.length ?? 0) >= maxItems) continue
    const { name, text } = items[found.item]
    b.items = b.items!.filter((i) => i !== found)
    carry(b, p, found.item)
    report(b, p.side, p, pieceName(b, p) + ' found ' + name + '. ' + text)
  }
}
function controlShrines(b: Battle) {
  for (const s of b.shrines ?? []) {
    if (b.options.players) {
      const troops = b.pieces.filter((p) => p.hp > 0 && isMilitary(p.kind) && dist(s, p) <= 109)
      const side = troops[0]?.side
      s.contested = troops.some((p) => !allied(b, side, p.side))
      if (s.contested) continue
      if (side !== undefined) {
        if (s.claimant === undefined || s.control <= 0) {
          s.claimant = side
          s.control = 0
        }
        s.control = clamp(s.control + (allied(b, s.claimant, side) ? 1 : -1), 0, captureTicks)
      }
      const owner = shrineOwner(s)
      if (owner !== undefined) {
        const recipients = b.factions
          .map((_, i) => i)
          .filter((i) => !b.factions[i].defeated && allied(b, i, owner))
        for (const i of recipients) collect(b, i, s.key ?? 'gold', (2 * dt) / recipients.length)
      }
      continue
    }
    let force = 0
    for (const p of b.pieces) {
      if (p.hp > 0 && isMilitary(p.kind) && dist(s, p) <= 109) force |= 1 << p.side
    }
    s.contested = force === 3
    if (s.contested) continue
    if (force) s.control = clamp(s.control + (force === 1 ? 1 : -1), -captureTicks, captureTicks)
    const owner = shrineOwner(s)
    if (owner !== undefined) {
      collect(b, owner, s.key ?? 'gold', dt * 2)
    }
  }
}
export function step(b: Battle, count = 1) {
  for (let i = 0; i < count && b.winner === undefined; i++) {
    b.tick++
    if (b.reports?.length) b.reports = b.reports.filter((e) => b.tick - e.tick < 85)
    if (b.traces?.length)
      b.traces = b.traces.filter(
        (t) => b.tick - t.tick < (t.type === 'ruin' ? 240 : t.type === 'fallen' ? 85 : 13),
      )
    resolveShots(b)
    if (b.winner !== undefined) break
    if (b.tick % 30 === 0) playComputers(b)
    if (b.tick % 10 === 0) houseCalls(b)
    chart(b)
    for (const p of b.pieces) {
      if (p.progress < 1 || p.hp <= 0) continue
      if (!isTroop(p.kind)) produce(b, p)
      const { x, y } = p
      act(b, p)
      if (!p.working) p.labor = undefined
      const v = p.moving ? { x: p.x - x, y: p.y - y } : undefined
      if (p.kind === 'knight' || p.kind === 'scout') {
        const prev = p.velocity
        const along =
          prev && v && v.x * prev.x + v.y * prev.y > 0.82 * Math.hypot(v.x, v.y) * Math.hypot(prev.x, prev.y)
        p.runUp = v ? Math.min(chargeDistance, (along ? (p.runUp ?? 0) : 0) + Math.hypot(v.x, v.y)) : undefined
      }
      p.velocity = v
      if (b.winner !== undefined) break
    }
    b.pieces = b.pieces.filter((p) => p.hp > 0)
    if (b.winner !== undefined) break
    for (const p of b.pieces)
      if (p.kind === 'monument' && p.progress === 1) {
        p.triumph = (p.triumph ?? 0) + 1
        if (p.triumph >= monumentTicks) {
          if (b.mission?.chapter === 2 && p.side === 0) b.mission.progress = monumentTicks
          b.winner = p.side
          b.victory = 'monument'
          break
        }
      }
    tendHeroes(b)
    controlShrines(b)
    checkMission(b)
    separate(b)
    if (b.tick % 10 === 0) survey(b)
    if (b.tick % 50 === 0) repopulate(b)
    if (b.options.seed !== undefined && b.tick === plannedMinutes(b) * 600)
      b.factions.forEach((_, side) => report(b, side, home(side, b), 'The long war weakens all Town Halls'))
  }
}
