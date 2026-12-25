import {
  eliminate,
  report,
  type Battle,
  canExplore,
  canGuard,
  type Good,
  type Faction,
  type Order,
  offered,
  type Piece,
  type Side,
  type Point,
  type Command,
  type Building,
  type Cost,
  ages,
  resources,
  stats,
  isTroop,
  queueLimit,
  formations,
  isHealer,
  allied,
  product,
} from './catalog'
import {
  home,
  worldWidth,
  worldHeight,
  deposits,
  dist,
  remaining,
  water,
  spawn,
  river,
  visible,
  clamp,
} from './world'

import { align, barrier, gridSpacing, halfWidth, overlaps } from './layout'
import { accepts, buildQueue, depot, replant, salvage, workSites } from './economy'
import { artillery, inRange } from './combat'

export function shortfall(stock: Faction['stock'], cost: Cost) {
  return resources.flatMap((key) => {
    const amount = Math.ceil((cost[key] ?? 0) - stock[key])
    return amount > 0 ? [{ key, amount }] : []
  })
}
function changeStock(b: Battle, side: Side, cost: Cost, refund = false) {
  const stock = b.factions[side].stock
  if (!refund) {
    const missing = shortfall(stock, cost)
    if (missing.length) return 'Need ' + missing.map(({ key, amount }) => amount + ' more ' + key).join(' · ')
  }
  for (const key of resources) stock[key] += (refund ? 1 : -1) * (cost[key] || 0)
}
export function price(b: Battle, side: Side, key: Good, buy: boolean) {
  const base = b.prices?.[key] ?? (key === 'stone' ? 125 : 100)
  const margin = b.factions[side].research.includes('coinage') ? 15 : 25
  return base + (buy ? margin : -margin)
}
function assign(p: Piece, order?: Order, append?: boolean) {
  if (append && (p.order || p.next?.length) && order) {
    ;(p.next ??= []).push(order)
    return
  }
  p.windup = undefined
  p.labor = undefined
  p.resume = undefined
  if (p.delivery) p.returning = false
  p.delivery = undefined
  p.holding = false
  p.scout = undefined
  p.caravan = undefined
  p.destination = undefined
  p.order = order
  p.next = undefined
}
export function snapWall(b: Battle, side: Side, k: Building, to: Point) {
  if (!barrier(k)) return to
  const near = b.pieces
    .filter((q) => q.side === side && barrier(q.kind))
    .sort((a, c) => dist(a, to) - dist(c, to))[0]
  if (!near) return to
  const r = stats[k].radius + stats[near.kind].radius - 3
  if (Math.abs(dist(near, to) - r) > 29) return to
  const angle = (Math.round((Math.atan2(to.y - near.y, to.x - near.x) * 4) / Math.PI) * Math.PI) / 4
  return { x: near.x + Math.cos(angle) * r, y: near.y + Math.sin(angle) * r }
}
export function placement(b: Battle, side: Side, kind: Building, to: Point) {
  const r = barrier(kind) ? stats[kind].radius : Math.max(stats[kind].radius, halfWidth(kind))
  if (
    to.x < r ||
    to.y < r ||
    to.x > worldWidth(b) - r ||
    to.y > worldHeight(b) - r ||
    Math.abs(to.x - river(to.y, b)) < r + 145
  )
    return 'Build on open ground'
  if (!visible(b, side, to)) return 'Explore this area first'
  if (
    b.pieces.some((p) => !isTroop(p.kind) && overlaps(to, kind, p, p.kind)) ||
    b.shrines?.some((s) => dist(s, to) < r + 48) ||
    deposits(b).some((d) => dist(to, d) < r + 24 && remaining(b, d))
  )
    return 'Site is obstructed'
}
// Resolve pointer input before sending the order. The preview and all peers then
// use the same site, even if something else is built while the order is in flight.
export function buildingSite(b: Battle, side: Side, kind: Building, at: Point) {
  // Linked defenses have their own spacing and can be dragged at any angle.
  if (barrier(kind)) return at
  const center = align(home(side, b), kind, at)
  if (!placement(b, side, kind, center)) return center
  const { x, y } = center
  // Close to an occupied cell's edge, favor the clear side of that edge.
  const neighbors = [
    { x: x + Math.sign(at.x - x) * gridSpacing, y },
    { x, y: y + Math.sign(at.y - y) * gridSpacing },
  ].sort((a, c) => dist(a, at) - dist(c, at))
  return neighbors.find((p) => dist(p, at) <= gridSpacing * 0.85 && !placement(b, side, kind, p)) ?? center
}
export function plan(b: Battle, side: Side, k: Building, start: Point, end?: Point) {
  const first = snapWall(b, side, k, start)
  const sites = [first]
  if (k === 'wall' && end) {
    const spacing = 2 * stats.wall.radius - 3
    const angle = Math.atan2(end.y - first.y, end.x - first.x)
    const count = Math.min(19, Math.round(dist(start, end) / spacing))
    for (let i = 1; i <= count; i++) {
      sites.push({ x: first.x + Math.cos(angle) * i * spacing, y: first.y + Math.sin(angle) * i * spacing })
    }
  }
  const cost: Cost = k === 'wall' ? { stone: stats.wall.cost.stone! * sites.length } : stats[k].cost
  const error = sites.map((at) => placement(b, side, k, at)).find(Boolean)
  return { sites, cost, error }
}
export function finished(b: Battle, side: Side) {
  return b.pieces.filter((p) => p.side === side && p.progress === 1)
}
export function canRally(p: Piece) {
  return p.progress === 1 && (p.kind === 'keep' || stats[p.kind].products.some(isTroop))
}
export function gathersAtRally(p: Piece) {
  return canRally(p) && stats[p.kind].products.includes('worker')
}
export function available(b: Battle, p: Piece) {
  const f = b.factions[p.side]
  if (isTroop(p.kind)) return []
  return offered(p.kind, f.house).filter(
    (k) =>
      isTroop(k) ||
      !(
        (k === 'advance' && f.age === ages.length - 1) ||
        f.research.includes(k) ||
        b.pieces.some((q) => q.side === p.side && q.queue.includes(k))
      ),
  )
}
export function startTrade(b: Battle, p: Piece, origin?: Piece) {
  const markets = finished(b, p.side).filter((q) => q.kind === 'market')
  if (markets.length < 2) return
  const home = origin ?? markets.sort((a, c) => dist(p, a) - dist(p, c))[0]
  const away = markets.sort((a, c) => dist(home, c) - dist(home, a))[0]
  p.caravan = { home: home.id, away: away.id, loaded: false }
}
export const routeIncome = (a: Point, b: Point) => Math.max(5, Math.floor(Math.pow(dist(a, b) / 100, 1.45) * 1.7))
export function formationSpots(b: Battle, at: Point, n: number, shape: (typeof formations)[number] = 'Block') {
  const width = shape === 'Line' ? Math.min(n, 12) : Math.ceil(Math.sqrt(n))
  const spacing = shape === 'Spread' ? 72 : 39
  const rows = Math.ceil(n / width)
  const W = worldWidth(b),
    H = worldHeight(b)
  const centerX = clamp(at.x, 16 + ((width - 1) * spacing) / 2, W - 16 - ((width - 1) * spacing) / 2)
  const centerY = clamp(at.y, 16 + ((rows - 1) * spacing) / 2, H - 16 - ((rows - 1) * spacing) / 2)
  const spots = Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / width)
    const columns = Math.min(width, n - row * width)
    const to = {
      x: centerX + ((i % width) - (columns - 1) / 2) * spacing,
      y: centerY + (row - (rows - 1) / 2) * spacing,
    }
    return water(to, b) ? at : to
  })
  return { width, spots }
}
export function command(b: Battle, side: Side, c: Command): string | undefined {
  const W = worldWidth(b),
    H = worldHeight(b)
  const point = 'to' in c ? c.to : c.type === 'order' && c.order && 'to' in c.order ? c.order.to : undefined
  if (point && (point.x < 0 || point.x > W || point.y < 0 || point.y > H)) return 'Choose a point on the map'
  if (b.winner !== undefined) return 'Battle ended'
  if (!b.factions[side] || b.factions[side].defeated) return 'Commander eliminated'
  if (c.type === 'resign') {
    eliminate(b, side, 'surrender')
    b.pieces = b.pieces.filter((p) => p.hp > 0)
    return
  }
  const f = b.factions[side]
  const age = f.age
  if (c.type === 'signal') {
    report(b, side, c.to, 'Rally here', 'signal')
    return
  }
  if (c.type === 'aid') {
    const receiver = b.factions[c.recipient]
    if (!receiver || receiver.defeated || c.recipient === side || !allied(b, side, c.recipient))
      return 'Select a living teammate'
    const hall = b.pieces.find((p) => p.side === c.recipient && p.kind === 'hall' && p.progress === 1)
    if (!hall) return 'Ally has no hall'
    const error = changeStock(b, side, { [c.key]: 100 })
    if (error) return error
    receiver.stock[c.key] += 100
    report(b, side, hall, 'Sent 100 ' + c.key + ' to ' + b.options.players![c.recipient].name, 'aid')
    return
  }
  if (c.type === 'bell') {
    f.alarm = !f.alarm
    if (!f.alarm) for (const p of b.pieces) if (p.side === side && p.sheltered) p.sheltered = false
    return
  }
  if (c.type === 'trade') {
    if (!finished(b, side).some((p) => p.kind === 'market')) return 'Build a market first'
    const gold = price(b, side, c.key, c.buy)
    const error = changeStock(b, side, c.buy ? { gold } : { [c.key]: 100 })
    if (error) return error
    changeStock(b, side, c.buy ? { [c.key]: 100 } : { gold }, true)
    const prices = (b.prices ??= {})
    prices[c.key] = clamp((prices[c.key] ?? (c.key === 'stone' ? 125 : 100)) + (c.buy ? 5 : -5), 40, 240)
    return
  }
  if (c.type === 'train' || c.type === 'cancel') {
    const p = b.pieces.find((p) => p.id === c.id && p.side === side && p.progress === 1)
    if (!p) return 'Select a completed building'
    if (c.type === 'cancel') {
      const k = p.queue[c.index]
      if (!k) return 'Already completed'
      changeStock(b, side, product(k, age).cost, true)
      p.queue.splice(c.index, 1)
      if (!c.index) p.training = 0
      return
    }
    if (!available(b, p).includes(c.kind)) return 'Unavailable here'
    if (p.queue.length >= queueLimit) return 'Training queue is full'
    const entry = product(c.kind, age)
    if (entry.age > age) return 'Requires the ' + ages[entry.age] + ' Age'
    const error = changeStock(b, side, entry.cost)
    if (error) return error
    p.queue.push(c.kind)
    return
  }
  if ('id' in c) {
    const p = b.pieces.find((p) => p.id === c.id && p.side === side)
    if (!p) return 'Select your own building'
    if (c.type === 'gatehouse') {
      if (p.kind !== 'wall' || p.progress < 1) return 'Select a completed wall'
      const error = changeStock(b, side, {
        wood: stats.gate.cost.wood,
        stone: stats.gate.cost.stone! - stats.wall.cost.stone!,
      })
      if (error) return error
      p.kind = 'gate'
      p.hp *= stats.gate.hp / stats.wall.hp
      return
    }
    if (c.type === 'abandon') {
      if (p.progress === 1) return 'Construction has finished'
      changeStock(b, side, salvage(p), true)
      b.pieces.splice(b.pieces.indexOf(p), 1)
      for (const worker of b.pieces) {
        const references = (o?: Order) => o?.type === 'target' && o.id === p.id
        if (worker.next) worker.next = worker.next.filter((o) => !references(o))
        if (references(worker.order)) {
          worker.order = worker.next?.shift()
          if (!worker.order) worker.resume = undefined
        }
      }
      return
    }
    if (p.kind !== 'farm' || p.progress !== 1) return 'Select a completed farm'
    if (c.type === 'reseed') return replant(f, p)
    p.autoSeed = p.autoSeed === false
    return
  }
  const selected = b.pieces.filter((p) => p.side === side && c.ids.includes(p.id))
  if (!selected.length) return 'Select your forces'
  if (c.type === 'deliver') {
    const carriers = selected.filter((p) => p.kind === 'worker' && p.cargo && depot(b, p, p.cargo.key))
    if (!carriers.length) return 'No cargo or suitable drop-off'
    for (const p of carriers) p.delivery = depot(b, p, p.cargo!.key)!.id
    return
  }
  if (c.type === 'special') {
    const units = selected.filter((p) =>
      c.action === 'explore' ? canExplore(p.kind) : p.kind === (c.action === 'deploy' ? 'trebuchet' : 'cart'),
    )
    if (!units.length) return 'Choose a compatible unit'
    if (c.action === 'tradeRoute' && finished(b, side).filter((q) => q.kind === 'market').length < 2)
      return 'Complete a second market to start trading'
    for (const p of units) {
      if (p.setup) continue
      assign(p)
      if (c.action === 'explore') p.scout = true
      if (c.action === 'deploy') p.setup = 30
      if (c.action === 'tradeRoute') startTrade(b, p)
    }
    return
  }
  if (c.type !== 'hold' && c.append && selected.some((p) => (p.next?.length ?? 0) >= 24)) return 'Order queue full'
  if (f.alarm && selected.some((p) => p.kind === 'worker')) return 'Ring the town bell to resume work'
  if (c.type === 'build') {
    const builders = selected.filter((p) => p.kind === 'worker')
    if (!builders.length) return 'Select a villager'
    if (c.kind === 'monument' && b.pieces.some((p) => p.side === side && p.kind === 'monument'))
      return 'Your Sunspire is already standing'
    const s = stats[c.kind]
    if (age < s.age) return 'Requires the ' + ages[s.age] + ' Age'
    const { sites, cost, error } = plan(b, side, c.kind, c.to, c.end)
    if (error) return error
    const continuing = builders.filter((p) => c.append || buildQueue(b, p).length)
    if (continuing.some((p) => (p.next?.length ?? 0) + sites.length > 24)) return 'Order queue full'
    const shortage = changeStock(b, side, cost)
    if (shortage) return shortage
    for (const [i, to] of sites.entries()) {
      const site = spawn(b, side, c.kind, to, 0)
      for (const p of builders) {
        const resource = p.order?.type === 'target' && p.order.id < 0 ? p.order.id : undefined
        const queue = i > 0 || continuing.includes(p)
        assign(p, { type: 'target', id: site.id }, queue)
        if (!queue && resource && !['farm', 'depot', 'mill'].includes(c.kind)) p.resume = resource
      }
    }
    return
  }
  if (c.type === 'hold') {
    for (const p of selected)
      if (isTroop(p.kind)) {
        assign(p)
        p.holding = true
      }
    return
  }
  const order = c.order
  if (order?.type === 'bombard') {
    const engines = selected.filter((p) => artillery(p.kind))
    if (!engines.length) return 'Select a catapult or trebuchet'
    if (engines.every((p) => p.kind === 'trebuchet' && dist(p, order.to) < 135)) return 'Too close for a trebuchet'
    for (const p of engines) if (p.kind !== 'trebuchet' || dist(p, order.to) >= 135) assign(p, order, c.append)
    return
  }
  const target = order?.type === 'target' ? b.pieces.find((p) => p.id === order.id) : undefined
  const hostile = !!target && !allied(b, target.side, side)
  if (order?.type === 'target') {
    if (target?.sheltered) return 'Target sheltered'
    if (target && allied(b, side, target.side) && isTroop(target.kind)) {
      const escorts = selected.filter((p) => p !== target && (canGuard(p.kind) || isHealer(p.kind)))
      if (!escorts.length) return 'Select soldiers to guard or healers to assist'
      for (const p of escorts) assign(p, order, c.append)
      return
    }
    if (target && target.side !== side && allied(b, side, target.side)) return 'Allied building'
    if (!target && !deposits(b)[-order.id - 1]) return 'Target lost'
    if (target && hostile && !visible(b, side, target)) return 'Out of sight'
    if (
      target &&
      hostile &&
      !selected.some((p) => isTroop(p.kind) || (p.progress === 1 && stats[p.kind].power && inRange(b, p, target)))
    )
      return 'No defense in range'
    if (
      (!target || target.side === side) &&
      !selected.some((p) => p.kind === 'worker' || (!target && gathersAtRally(p)))
    )
      return 'Select villagers to work'
  } else if (order && water(order.to, b)) return 'Cross the river at a bridge'
  const workers = selected.filter((p) => p.kind === 'worker')
  const patch = order?.type === 'target' && order.id < 0 ? deposits(b)[-order.id - 1] : undefined
  if (patch && !remaining(b, patch)) return 'Resource depleted'
  const sites = patch && workers.length > 2 ? workSites(b, patch, workers.length) : undefined
  let count = 0
  const formation =
    order && order.type !== 'target' && selected.some((p) => isTroop(p.kind))
      ? formationSpots(b, order.to, selected.filter((p) => isTroop(p.kind)).length, c.formation)
      : undefined
  // Walk to the nearest row in the same left-to-right order instead of crossing by creation ID.
  if (formation && formation.spots.length > 1) {
    const { width } = formation
    selected.sort((a, z) => Number(isTroop(z.kind)) - Number(isTroop(a.kind)) || a.y - z.y)
    for (let i = 0; i < formation.spots.length; i += width) {
      const row = selected.slice(i, Math.min(i + width, formation.spots.length)).sort((a, z) => a.x - z.x)
      selected.splice(i, row.length, ...row)
    }
  }
  for (const p of selected) {
    if (!isTroop(p.kind)) {
      if (!order && !canRally(p)) p.order = undefined
      if (target && target.side !== side && p.progress === 1 && stats[p.kind].power && inRange(b, p, target))
        p.order = order
      if (patch && gathersAtRally(p)) {
        p.rally = { x: patch.x, y: patch.y }
        p.rallyNode = patch.id
      } else if (canRally(p) && (!order || order.type === 'move')) {
        p.rally = order?.to
        p.rallyNode = undefined
      }
      continue
    }
    p.holding = false
    if (c.append) p.resume = undefined
    if (!order) {
      assign(p)
      continue
    }
    if (order.type === 'target') {
      if (sites && p.kind === 'worker') {
        assign(p, { type: 'target', id: sites[count++].id }, c.append)
        continue
      }
      if (
        !c.append &&
        p.cargo &&
        target &&
        target.side === side &&
        accepts(target, p.cargo.key) &&
        target.hp >= stats[target.kind].hp - 0.001
      ) {
        p.delivery = target.id
        continue
      }
      if (
        isHealer(p.kind)
          ? target && !hostile && isTroop(target.kind)
          : p.kind === 'worker' || (p.kind !== 'cart' && hostile)
      )
        assign(p, order, c.append)
      continue
    }
    assign(p, { type: order.type, to: formation!.spots[count++] }, c.append)
  }
}
