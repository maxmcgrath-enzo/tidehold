import {
  handicap,
  report,
  type Battle,
  type Faction,
  type Piece,
  type Material,
  type Side,
  type Cost,
  isTroop,
  stats,
  stepMs,
  resources,
} from './catalog'
import { deposits, dist, remaining, trace, type Deposit } from './world'
import { walk } from './movement'
const dt = stepMs / 1000

// Twelve five-second buckets keep income history small in multiplayer snapshots.
export function collect(b: Battle, side: Side, key: Material, n: number) {
  const f = b.factions[side]
  f.stock[key] += n
  f.gathered += n
  const history = (f.income ??= [])
  const window = Math.floor(b.tick / 50)
  if (history.at(-1)?.window !== window) {
    if (history.length >= 12) history.shift()
    history.push({ window, amounts: {} })
  }
  const totals = history.at(-1)!.amounts
  totals[key] = (totals[key] ?? 0) + n
}
export function ledger(b: Battle, side: Side) {
  const income = { food: 0, wood: 0, gold: 0, stone: 0 },
    jobs = { ...income },
    carried = { ...income }
  for (const entry of b.factions[side].income ?? []) {
    if (entry.window <= Math.floor(b.tick / 50) - 12) continue
    for (const k of resources) income[k] += entry.amounts[k] ?? 0
  }
  for (const p of b.pieces) {
    if (p.side !== side || p.sheltered || p.kind !== 'worker') continue
    if (p.cargo) carried[p.cargo.key] += p.cargo.amount
    if (p.order?.type !== 'target') continue
    const id = p.order.id
    const key = deposits(b)[-id - 1]?.key
    if (key) jobs[key]++
    else if (b.pieces.some((q) => q.id === id && q.kind === 'farm' && q.progress === 1)) jobs.food++
  }
  return { income, jobs, carried }
}

export const capacity = (f: Faction) => (f.research.includes('carts') ? 30 : 18)
export const accepts = (q: Piece, key: Material) =>
  q.progress === 1 && (q.kind === 'hall' || q.kind === 'borough' || q.kind === (key === 'food' ? 'mill' : 'depot'))
export function depot(b: Battle, p: Pick<Piece, 'side' | 'x' | 'y' | 'delivery'>, key: Material) {
  const valid = b.pieces.filter((q) => q.side === p.side && q.hp > 0 && accepts(q, key))
  return valid.find((q) => q.id === p.delivery) ?? valid.sort((a, c) => dist(p, a) - dist(p, c))[0]
}
export function deliver(b: Battle, p: Piece) {
  if (!p.cargo) return
  const { key, amount } = p.cargo
  const q = depot(b, p, key)
  if (!q) {
    p.delivery = undefined
    p.returning = false
    return
  }
  if (!walk(b, p, q, stats[q.kind].radius + 18)) return
  collect(b, p.side, key, amount)
  trace(b, { type: 'income', tick: b.tick, side: p.side, key, amount, x: p.x, y: p.y })
  p.delivery = undefined
  p.cargo = undefined
  p.returning = false
  if (p.next?.length && p.order?.type === 'target' && p.order.id < 0) p.order = undefined
}

// Share the same work rhythm between the simulation and the animated tool.
export function rhythm(d?: Deposit) {
  return !d ? 6 : d.key === 'wood' ? 7 : d.key === 'food' ? 6 : 8
}
function stroke(p: Piece, period: number) {
  p.working = true
  p.labor = ((p.labor ?? 0) + 1) % period
  return p.labor === 0
}
export function resourceDetail(b: Battle, side: Side, d: Deposit) {
  const workers = b.pieces.filter(
    (p) =>
      p.side === side && p.kind === 'worker' && !p.sheltered && p.order?.type === 'target' && p.order.id === d.id,
  )
  const drop = depot(b, { side, x: d.x, y: d.y }, d.key)
  return {
    assigned: workers.length,
    active: workers.filter((p) => p.working).length,
    drop,
    rate: gatherRate(b.factions[side], d) * handicap(b, side),
    left: remaining(b, d),
    prep: preparation(b, d),
  }
}
export function preparation(b: Battle, d: Deposit) {
  if (b.taken[d.id]) return 0
  const seconds = d.key === 'wood' ? 2 : d.sprite === 8 ? 3 : d.sprite >= 6 ? 1.5 : 0
  const left = seconds - (b.worked?.[d.id] ?? 0)
  return left < 1e-7 ? 0 : left
}
export function gatherRate(f: Faction, d: Deposit) {
  const bonus =
    d.key === 'wood'
      ? f.research.includes('saws')
        ? 1.35
        : 1
      : d.key === 'food'
        ? d.sprite >= 6
          ? 1.45
          : 1.05
        : (d.key === 'stone' ? 0.85 : 1) * (f.research.includes('mining') ? 1.4 : 1)
  const local = f.house === 0 || (d.key === 'wood' ? f.house === 3 : d.key !== 'food' && f.house === 5)
  return (
    bonus *
    (local ? (f.house === 0 ? 1.1 : 1.25) : 1) *
    (f.research.includes('scribe') ? 1.2 : 1) *
    (f.research.includes('tools') ? 6 : 4)
  )
}
function findResource(b: Battle, p: Piece, accept: (d: Deposit) => boolean, range = Infinity) {
  let best: Deposit | undefined
  for (const d of deposits(b)) {
    if (!accept(d) || !remaining(b, d)) continue
    const r = dist(p, d)
    if (r < range) {
      best = d
      range = r
    }
  }
  return best ? { type: 'target' as const, id: best.id } : undefined
}
// Keep the first pair on the clicked node. Send the rest to nearby patches of the same kind.
export function workSites(b: Battle, first: Deposit, count: number) {
  const sites = deposits(b)
    .filter(
      (d) =>
        d.key === first.key &&
        (d.sprite === first.sprite || d.key === 'wood') &&
        dist(first, d) < 175 &&
        remaining(b, d),
    )
    .sort((a, z) => dist(first, a) - dist(first, z))
  return Array.from({ length: count }, (_, i) => sites[Math.floor(i / 2) % sites.length] ?? first)
}
function load(p: Piece, f: Faction, key: Material, amount: number) {
  p.cargo ??= { key, amount: 0 }
  const n = Math.min(amount, capacity(f) - p.cargo.amount)
  p.cargo.amount += n
  if (p.cargo.amount >= capacity(f) - 1e-7) p.returning = true
  return n
}
export function harvest(b: Battle, p: Piece, id: number) {
  const d = deposits(b)[-id - 1]
  if (!d) {
    p.order = undefined
    return
  }
  const f = b.factions[p.side]
  if (p.cargo && (p.returning || p.cargo.key !== d.key || !remaining(b, d))) return deliver(b, p)
  if (!remaining(b, d)) {
    p.order = p.next?.length ? undefined : findResource(b, p, (r) => r.key === d.key)
    return
  }
  if (!walk(b, p, d, 39)) return
  p.facing = Math.sign(d.x - p.x)
  const cycle = rhythm(d)
  const contact = stroke(p, cycle)
  if (preparation(b, d) > 0) {
    const work = (b.worked ??= {})
    work[id] = (work[id] ?? 0) + dt * (d.key === 'wood' && f.research.includes('saws') ? 2 : 1)
    if (preparation(b, d) === 0) {
      p.labor = 0
      if (d.key === 'wood')
        trace(b, { type: 'timber', tick: b.tick, x: d.x, y: d.y, node: id, direction: p.facing || 1 })
    }
    return
  }
  if (!contact) return
  if (b.worked) delete b.worked[id]
  const n = load(p, f, d.key, Math.min(remaining(b, d), cycle * dt * gatherRate(f, d) * handicap(b, p.side)))
  b.taken[id] = (b.taken[id] || 0) + n
  if (!remaining(b, d)) p.returning = true
}

export const cropSize = 420,
  seedCost = 35,
  sowTime = 60
export function replant(f: Faction, q: Piece) {
  if (q.crop !== 0 || q.sowing) return 'A crop is already growing'
  if (f.stock.wood < seedCost) return 'Need 35 wood to replant'
  f.stock.wood -= seedCost
  q.sowing = sowTime
}
export const tending = (p: Piece, q: Piece) =>
  p.kind === 'worker' &&
  p.order?.type === 'target' &&
  p.order.id === q.id &&
  !p.sheltered &&
  p.side === q.side &&
  p.hp > 0
export function staffed(b: Battle, q: Piece) {
  return b.pieces.some((p) => tending(p, q) && !p.next?.length)
}
export function farmRate(b: Battle, q: Piece) {
  const f = b.factions[q.side]
  return (
    handicap(b, q.side) *
    (staffed(b, q) ? 7.5 : 1.6) *
    (f.research.includes('rotation') ? 1.5 : 1) *
    (f.house === 0 ? 1.2 : 1)
  )
}
export function farm(b: Battle, q: Piece) {
  const f = b.factions[q.side]
  if (q.sowing) {
    if (--q.sowing === 0) q.crop = cropSize
    return
  }
  q.crop ??= cropSize
  if (!q.crop) {
    if (q.autoSeed !== false) replant(f, q)
    return
  }
  if (staffed(b, q)) return
  const n = Math.min(q.crop, dt * farmRate(b, q))
  collect(b, q.side, 'food', n)
  q.crop -= n
}
function tendField(b: Battle, p: Piece, q: Piece) {
  if (p.cargo && (p.returning || p.cargo.key !== 'food' || q.crop === 0)) return deliver(b, p)
  const farmer = b.pieces.find((v) => tending(v, q) && !v.next?.length)
  if (farmer !== p) {
    p.order = undefined
    return
  }
  const crop = q.crop ?? cropSize
  const row = Math.floor((cropSize - crop) / 35)
  const to = { x: q.x + (row % 2 ? 24 : -24), y: q.y + ((row % 6) - 2.5) * 10 }
  if (!walk(b, p, to, 12)) return
  p.facing = row % 2 ? -1 : 1
  if (!crop && !q.sowing) return
  const period = rhythm()
  if (!stroke(p, period) || !crop) return
  q.crop = crop - load(p, b.factions[p.side], 'food', Math.min(crop, dt * period * farmRate(b, q)))
  if (!q.crop) p.returning = true
}
export const buildRate = (f: Faction, q: Piece) =>
  (f.research.includes('survey') ? 1.35 : 1) / stats[q.kind].seconds
export function idleVillagers(b: Battle, side: Piece['side']) {
  if (b.factions[side].alarm) return []
  return b.pieces.filter(
    (p) =>
      p.side === side &&
      p.kind === 'worker' &&
      p.hp > 0 &&
      !p.sheltered &&
      !p.order &&
      !p.delivery &&
      !p.next?.length,
  )
}
export function buildQueue(b: Battle, worker: Piece) {
  const sites: Piece[] = []
  for (const order of [worker.order, ...(worker.next ?? [])]) {
    if (order?.type !== 'target' || order.id < 0) continue
    const site = b.pieces.find((p) => p.id === order.id && p.side === worker.side && p.progress < 1)
    if (site) sites.push(site)
  }
  return sites
}
export function construction(b: Battle, q: Piece) {
  const crew = b.pieces.filter((v) => tending(v, q))
  const active = crew.filter((v) => v.working).length
  const queued = b.pieces.some(
    (v) => v.kind === 'worker' && v.next?.some((o) => o.type === 'target' && o.id === q.id),
  )
  const seconds = active ? Math.ceil((1 - q.progress) / buildRate(b.factions[q.side], q) / active) : undefined
  return { active, seconds, queued, assigned: crew.length }
}
export function salvage(q: Piece) {
  const refund: Cost = {}
  for (const key of resources) {
    const n = stats[q.kind].cost[key]
    if (n) refund[key] = Math.floor(n * (1 - q.progress) + 1e-7)
  }
  return refund
}
export function construct(b: Battle, p: Piece, q: Piece) {
  const s = stats[q.kind],
    f = b.factions[p.side]
  if (isTroop(q.kind)) {
    p.order = undefined
    return
  }
  if (q.progress === 1 && q.hp >= s.hp - 0.001) {
    if (p.next?.length) {
      p.order = p.next.shift()
      return
    }
    const resume = p.resume
    p.resume = undefined
    if (q.kind === 'farm') return tendField(b, p, q)
    p.order = resume ? { type: 'target', id: resume } : undefined
    return
  }
  if (!walk(b, p, q, s.radius + 22)) return
  p.facing = Math.sign(q.x - p.x)
  stroke(p, rhythm())
  if (q.progress < 1) {
    const before = q.progress
    q.progress += dt * buildRate(f, q)
    if (q.progress > 1 - 1e-7) q.progress = 1
    q.hp = Math.min(s.hp, q.hp + 0.92 * s.hp * (q.progress - before))
    if (q.progress === 1) {
      report(b, q.side, q, s.name + ' complete')
      trace(b, { type: 'complete', tick: b.tick, x: q.x, y: q.y, size: s.size })
    }
    if (q.progress === 1 && (q.kind === 'depot' || q.kind === 'mill')) {
      const job = findResource(b, q, (d) => accepts(q, d.key), 340)
      if (job)
        for (const v of b.pieces)
          if (tending(v, q) && !v.next?.length) {
            v.order = job
            v.resume = undefined
          }
    }
    return
  }
  const repair = Math.min(s.hp - q.hp, dt * 24)
  const key = s.cost.stone ? 'stone' : 'wood'
  if (f.stock[key] < repair / 24) {
    p.order = undefined
    return
  }
  f.stock[key] -= repair / 24
  q.hp += repair
}
