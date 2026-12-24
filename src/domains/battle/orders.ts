import {
  plannedMinutes,
  sunspireReady,
  eliminate,
  report,
  type Battle,
  canEnter,
  canExplore,
  lodging,
  occupants,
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
  type Kind,
  maxPopulation,
  population,
  items,
  maxItems,
  usable,
  maxHp,
  isHealer,
  allied,
  product,
} from './catalog'
import {
  pieceOf,
  worldWidth,
  worldHeight,
  deposits,
  dist,
  remaining,
  water,
  ashore,
  spawn,
  river,
  visible,
  clamp,
} from './world'
import { carry, cast, unleash } from './combat'

import { barrier, formUp } from './movement'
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
function buy(b: Battle, p: Piece, item: number) {
  const { name, price } = items[item]
  if (!price) return name + ' is not for sale'
  if ((b.factions[p.side].items?.length ?? 0) >= maxItems) return 'The inventory is full'
  const shop = (q: Piece) => q.kind === 'market' && q.progress === 1 && allied(b, q.side, p.side)
  if (!b.pieces.some((q) => shop(q) && dist(q, p) < 320)) return 'Bring your hero to a market'
  const error = changeStock(b, p.side, { gold: price })
  if (!error) carry(b, p, item)
  return error
}
function handle(b: Battle, p: Piece, slot: number, action: 'use' | 'drop') {
  const f = b.factions[p.side],
    id = f.items?.[slot]
  if (id === undefined) return 'This slot is empty'
  const { name, radius = 0, home, ...effect } = items[id]
  if (action === 'use') {
    if (!usable(items[id])) return name + ' always works. You do not need to use it'
    if ((p.stunned ?? 0) > b.tick) return 'Your hero cannot act now'
  }
  if (home && action === 'use') {
    const hall = b.pieces.find((q) => q.side === p.side && q.kind === 'hall' && q.progress === 1)
    if (!hall) return 'You have no Town Hall'
    const group = b.pieces.filter(
      (q) => q.side === p.side && isTroop(q.kind) && !q.sheltered && q.hp > 0 && dist(p, q) <= radius,
    )
    const { places } = formUp(b, group, { x: hall.x, y: hall.y + 170 }, 'Block')
    group.forEach((q, i) => {
      Object.assign(q, places[i])
      for (const key of ['order', 'next', 'path', 'post', 'windup', 'velocity'] as const) delete q[key]
    })
  } else if (action === 'use') cast(b, p, { radius, ...effect })
  else {
    const at = ashore(
      { x: p.x, y: clamp(p.y + (p.y > worldHeight(b) - 150 ? -90 : 90), 20, worldHeight(b) - 20) },
      b,
    )
    ;(b.items ??= []).push({ ...at, item: id })
  }
  f.items = f.items!.filter((_, i) => i !== slot)
  p.hp = Math.min(p.hp, maxHp(b, p))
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
  p.post = undefined
  p.scout = undefined
  p.caravan = undefined
  p.destination = undefined
  p.order = order
  p.next = undefined
}
// Put a unit on dry ground beside the building or ram that it leaves.
export function release(b: Battle, p: Piece, host?: Piece) {
  p.sheltered = false
  p.inside = undefined
  const { x, y } = host ?? p
  const r = (host ? stats[host.kind].radius : 0) + 24 + (p.id % 2) * 22
  for (let i = 0; i < 9; i++) {
    const a = (p.id + i) * 0.7
    const to = {
      x: clamp(x + Math.cos(a) * r, 16, worldWidth(b) - 16),
      y: clamp(y + Math.sin(a) * r, 16, worldHeight(b) - 16),
    }
    if (water(to, b)) continue
    Object.assign(p, to)
    return
  }
}
export function snapWall(b: Battle, side: Side, k: Building, to: Point) {
  const near = b.pieces
    .filter((q) => q.side === side && barrier(q.kind))
    .sort((a, c) => dist(a, to) - dist(c, to))[0]
  if (!near) return to
  const r = stats[k].radius + stats[near.kind].radius - 3
  if (Math.abs(dist(near, to) - r) > 29) return to
  const angle = (Math.round((Math.atan2(to.y - near.y, to.x - near.x) * 4) / Math.PI) * Math.PI) / 4
  return { x: near.x + Math.cos(angle) * r, y: near.y + Math.sin(angle) * r }
}
// Buildings stand on a grid of squares, so that they line up and can touch. Walls keep their own chain.
export const tile = 25
export const tiles = (k: Kind) => Math.ceil((stats[k].radius * 2) / tile)
export function snap(k: Kind, to: Point): Point {
  const half = (tiles(k) * tile) / 2
  const fit = (n: number) => Math.round((n - half) / tile) * tile + half
  return { x: fit(to.x), y: fit(to.y) }
}
function crowds(kind: Kind, to: Point, p: Piece) {
  if (barrier(kind) || barrier(p.kind))
    return dist(p, to) < stats[kind].radius + stats[p.kind].radius + (barrier(p.kind) && barrier(kind) ? -13 : 10)
  const room = ((tiles(kind) + tiles(p.kind)) * tile) / 2
  return Math.abs(p.x - to.x) < room && Math.abs(p.y - to.y) < room
}
export function placement(b: Battle, side: Side, kind: Building, to: Point) {
  const r = stats[kind].radius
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
    b.pieces.some((p) => !isTroop(p.kind) && crowds(kind, to, p)) ||
    b.shrines?.some((s) => dist(s, to) < r + 48) ||
    deposits(b).some((d) => dist(to, d) < r + 12 && remaining(b, d))
  )
    return 'Site is obstructed'
}
export function plan(b: Battle, side: Side, k: Building, start: Point, end?: Point) {
  const first = barrier(k) ? snapWall(b, side, k, start) : snap(k, start)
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
  return offered(p.kind, f.house).filter((k) => {
    const queued = () => b.pieces.some((q) => q.side === p.side && q.queue.includes(k))
    if (k === 'hero') return !queued() && !b.pieces.some((q) => q.side === p.side && q.kind === k)
    return isTroop(k) || !((k === 'advance' && f.age === ages.length - 1) || f.research.includes(k) || queued())
  })
}
export function startTrade(b: Battle, p: Piece, origin?: Piece) {
  const markets = finished(b, p.side).filter((q) => q.kind === 'market')
  if (markets.length < 2) return
  const home = origin ?? markets.sort((a, c) => dist(p, a) - dist(p, c))[0]
  const away = markets.sort((a, c) => dist(home, c) - dist(home, a))[0]
  p.caravan = { home: home.id, away: away.id, loaded: false }
}
export const routeIncome = (a: Point, b: Point) => Math.max(5, Math.floor(Math.pow(dist(a, b) / 100, 1.45) * 1.7))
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
    const hall = b.pieces.find((p) => p.side === c.recipient && p.kind === 'hall')
    if (!hall) return 'Ally has no hall'
    const error = changeStock(b, side, { [c.key]: 100 })
    if (error) return error
    receiver.stock[c.key] += 100
    report(b, side, hall, 'Sent 100 ' + c.key + ' to ' + b.options.players![c.recipient].name, 'aid')
    return
  }
  if (c.type === 'bell') {
    f.alarm = !f.alarm
    if (!f.alarm)
      for (const p of b.pieces) if (p.side === side && p.sheltered && p.kind === 'worker') release(b, p)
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
    if (p.queue.length >= 6) return 'Training queue is full'
    const entry = product(c.kind, age)
    if (entry.age > age) return 'Requires the ' + ages[entry.age] + ' Age'
    const { used, queued, limit } = population(b, side)
    if (isTroop(c.kind) && used + queued >= limit)
      return limit < maxPopulation ? 'Build another cottage' : 'Population limit reached'
    const error = changeStock(b, side, entry.cost)
    if (error) return error
    p.queue.push(c.kind)
    return
  }
  if ('id' in c && c.type !== 'garrison') {
    const p = b.pieces.find((p) => p.id === c.id && p.side === side)
    if (!p) return 'Select your own building'
    if (c.type === 'unload') {
      const leaving = occupants(b, p)
      if (!leaving.length) return 'Nobody to unload'
      // Villagers would go back inside while the town bell rings, so stop it and let everyone out.
      if (f.alarm && leaving.some((q) => q.kind === 'worker')) command(b, side, { type: 'bell' })
      for (const q of leaving) {
        if (q.sheltered) release(b, q, p)
        if (p.rally && !q.order) q.order = { type: 'move', to: p.rally }
      }
      return
    }
    if (c.type === 'power') return p.kind === 'hero' && !p.sheltered ? unleash(b, p, c.skill) : 'Select your hero'
    if (c.type === 'item' || c.type === 'buy') {
      if (p.kind !== 'hero' || p.sheltered || p.hp <= 0) return 'Select your hero'
      return c.type === 'buy' ? buy(b, p, c.item) : handle(b, p, c.slot, c.action)
    }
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
  const selected = b.pieces.filter((p) => p.side === side && !p.sheltered && c.ids.includes(p.id))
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
  if (c.type === 'stance') {
    for (const p of selected)
      if (isTroop(p.kind)) {
        p.stance = c.stance === 'Aggressive' ? undefined : c.stance
        p.post = undefined
      }
    return
  }
  if (c.append && selected.some((p) => (p.next?.length ?? 0) >= 24)) return 'Order queue full'
  if (f.alarm && selected.some((p) => p.kind === 'worker')) return 'Ring the town bell to resume work'
  if (c.type === 'build') {
    const builders = selected.filter((p) => p.kind === 'worker')
    if (!builders.length || c.kind === 'hall') return 'Select a villager'
    if (c.kind === 'monument' && !sunspireReady(b))
      return 'The Sunspire is available after ' + plannedMinutes(b) * 0.8 + ' minutes'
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
  if (c.type === 'garrison') {
    const host = b.pieces.find((p) => p.side === side && p.id === c.id && p.progress === 1)
    const room = host && lodging[host.kind]
    if (!room) return 'Choose a hall, citadel, tower or ram'
    const guests = selected.filter((p) => p !== host && canEnter(p, host))
    if (!guests.length) return 'These units cannot enter'
    const free = room - occupants(b, host).length
    if (free <= 0) return 'No room inside'
    guests.sort((p, q) => dist(p, host) - dist(q, host) || p.id - q.id)
    for (const p of guests.slice(0, free)) assign(p, { type: 'target', id: host.id, enter: true }, c.append)
    return
  }
  const order =
    c.order && c.order.type !== 'target' && c.order.type !== 'bombard'
      ? { ...c.order, to: ashore(c.order.to, b) }
      : c.order
  if (order?.type === 'bombard') {
    const engines = selected.filter((p) => artillery(p.kind))
    if (!engines.length) return 'Select a catapult or trebuchet'
    if (engines.every((p) => p.kind === 'trebuchet' && dist(p, order.to) < 135)) return 'Too close for a trebuchet'
    for (const p of engines) if (p.kind !== 'trebuchet' || dist(p, order.to) >= 135) assign(p, order, c.append)
    return
  }
  const target = order?.type === 'target' ? pieceOf(b, order.id) : undefined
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
  }
  const workers = selected.filter((p) => p.kind === 'worker')
  const patch = order?.type === 'target' && order.id < 0 ? deposits(b)[-order.id - 1] : undefined
  if (patch && !remaining(b, patch)) return 'Resource depleted'
  const sites = patch && workers.length > 2 ? workSites(b, patch, workers.length) : undefined
  let count = 0
  const troops = selected.filter((p) => isTroop(p.kind))
  const group = order && order.type !== 'target' ? formUp(b, troops, order.to, c.formation, c.append) : undefined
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
    const march = group!.march && { ...group!.march }
    assign(p, { type: order.type, to: group!.places[troops.indexOf(p)], march }, c.append)
  }
}
