import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { existsSync } from 'node:fs'
import { campaign } from './missions'
import { artFor } from './ui/sprites'
import {
  plannedMinutes,
  siegePace,
  sunspireReady,
  allied,
  isTroop,
  starts,
  troops,
  population,
  maxHp,
  monumentTicks,
  isMilitary,
  damage,
  houses,
  shrineOwner,
  stats,
  stances,
  heroes,
  neutral,
  creatures,
  speed,
  pieceName,
  maps,
  layouts,
  type Point,
  type Battle,
  buildings,
  items,
  packs,
} from './catalog'
import {
  createBattle,
  newMatch,
  worldWidth,
  remaining,
  observations,
  deposits,
  spawn,
  dist,
  home,
  river,
  water,
  ground,
  random,
  visible,
  worldHeight,
  maxWidth,
  maxHeight,
  crossings,
  W,
  remember,
  type Sightings,
} from './world'
import { buildQueue, idleVillagers } from './economy'
import { announcements, effectSound, lines, placeSound, voiceOf } from './ui/voices'
import { command, price, available, buildingSite, placement } from './orders'
import { gridSpacing, halfWidth, align } from './layout'
import { step } from './simulation'
import { battleCommand } from './validate'
import { glide, mourn, type Pose } from './ui/battleMotion'
import { Field, touches } from './ui/field'

const start = (map = 0) => createBattle({ map, difficulty: 'Duel' })
const find = (b: Battle, kind: string, side = 0) => b.pieces.find((p) => p.side === side && p.kind === kind)!

test('each age gives halls and cottages distinct artwork while Enzo keeps its signature buildings', () => {
  for (const kind of ['hall', 'house'] as const) {
    const designs = [0, 1, 2, 3].map((age) => artFor(kind, age, { house: 0, research: [] }))
    assert.equal(new Set(designs.map((a) => a.sheet + a.index)).size, 4)
    for (const age of [0, 1, 2, 3]) assert.match(artFor(kind, age, { house: 6, research: [] }).sheet, /^enzo|^houses$/)
  }
  assert.notDeepEqual(artFor('barracks', 2), artFor('barracks', 3))
})

test('a balanced opening funds the Guild Age through deliveries without an extra building requirement', () => {
  for (const start of ['Frontier', 'Town'] as const) {
    const b = newMatch({ map: 0, seed: 1, difficulty: 'Duel', start })
    const f = b.factions[0],
      id = find(b, 'hall').id
    const advance = { type: 'train', id, kind: 'advance' } as const
    const initial = { ...f.stock }
    assert.equal(initial.wood, stats.house.cost.wood! + stats.mill.cost.wood! + stats.depot.cost.wood!)
    assert.equal(command(b, 0, advance), 'Need 40 more food · 20 more gold')
    assert.deepEqual(f.stock, initial)
    assert.deepEqual(find(b, 'hall').queue, [])
    assert.equal(command(b, 0, { type: 'train', id, kind: 'worker' }), undefined)
    assert.match(command(b, 0, advance)!, /85 more food/)
    assert.equal(command(b, 0, { type: 'cancel', id, index: 0 }), undefined)
    assert.deepEqual(f.stock, initial)
    const jobs = ['food', 'food', 'wood', 'gold']
    for (const [i, w] of idleVillagers(b, 0).entries()) {
      const node = deposits(b)
        .filter((d) => d.key === jobs[i] && remaining(b, d))
        .sort((a, z) => dist(w, a) - dist(w, z))[0]
      assert.equal(
        command(b, 0, { type: 'order', ids: [w.id], order: { type: 'target', id: node.id } }),
        undefined,
      )
    }
    step(b, 300)
    assert.ok(f.stock.wood > initial.wood)
    assert.equal(command(b, 0, advance), undefined)
    step(b, 200)
    assert.equal(f.age, 1)
    assert.equal(b.factions[1].age, 0)
    assert.equal(b.factions[1].stock.gold, initial.gold)
  }
})

test('a computer develops its opening economy from the same supplies', () => {
  const b = newMatch({ map: 1, seed: 6, difficulty: 'Standard' })
  assert.deepEqual(b.factions[0].stock, b.factions[1].stock)
  step(b, 1800)
  assert.equal(b.factions[0].gathered, 0)
  assert.ok(b.factions[1].age >= 1)
  assert.ok(b.pieces.filter((p) => p.side === 1 && p.kind === 'worker').length > 4)
})

test('new games open with four idle villagers and a scout, and hide undiscovered towns on each map', () => {
  for (const map of [0, 1, 2]) {
    const starts = new Set<number>()
    for (const seed of [0, 1, 5, 6]) {
      const b = newMatch({ map, seed, difficulty: 'Duel' })
      const memory: Sightings = new Map()
      const enemy = find(b, 'hall', 1)
      starts.add(enemy.y)
      assert.equal(b.options.start, 'Frontier')
      assert.ok(worldWidth(b) > W && worldHeight(b) > worldHeight(start(map)))
      const scout = find(b, 'scout')
      const stock = structuredClone(b.factions[0].stock)
      step(b, 80)
      assert.deepEqual(b.factions[0].stock, stock)
      for (const side of [0, 1]) {
        assert.equal(idleVillagers(b, side).length, 4)
        assert.equal(population(b, side).used, 5)
      }
      const seen = () => observations(b, 0, memory).things.some((p) => p.id === enemy.id)
      assert.equal(seen(), false)
      const saved = JSON.parse(JSON.stringify(b))
      assert.deepEqual(home(1, saved), { x: enemy.x, y: enemy.y })
      assert.equal(
        command(b, 0, { type: 'order', ids: [scout.id], order: { type: 'move', to: home(1, b) } }),
        undefined,
      )
      for (let i = 0; i < 800 && !visible(b, 0, enemy); i++) step(b)
      assert.ok(seen())
      Object.assign(scout, home(0, b))
      assert.ok(!visible(b, 0, enemy))
      assert.ok(seen())
    }
    assert.ok(starts.size > 1)
  }
})

test('all towns offer four well-spaced gold mines and plentiful nearby food, wood and stone', () => {
  for (const map of [0, 1, 2])
    for (const start of ['Frontier', 'Imperial'] as const) {
      const players = Array.from({ length: 8 }, (_, i) => ({ name: String(i), team: 0, house: i % 7 }))
      const b = newMatch({ map, seed: 1, players, start, difficulty: 'Duel' })
      for (const hall of b.pieces.filter((p) => p.kind === 'hall')) {
        const local = deposits(b).filter((d) => dist(hall, d) <= 700 && remaining(b, d))
        const mines = local.filter((d) => d.key === 'gold')
        assert.ok(mines.length >= 4)
        for (const mine of mines) {
          assert.equal(remaining(b, mine), 1500)
          assert.ok(dist(mine, hall) > 300)
          assert.ok(mines.every((other) => other === mine || dist(other, mine) >= 74))
        }
        for (const [key, min] of [
          ['food', 2700],
          ['stone', 3200],
          ['wood', 6500],
        ] as const)
          assert.ok(local.filter((d) => d.key === key).reduce((sum, d) => sum + remaining(b, d), 0) >= min)
      }
    }
})

test('every match has new land with equal banks, and a larger size gives more of it', () => {
  const board = (seed: number, size: number, count = 8) => ({
    options: {
      map: seed % 3,
      seed,
      size,
      difficulty: 'Duel' as const,
      players: Array.from({ length: count }, (_, i) => ({ name: '', team: (i % 2) + 1, house: 0 })),
    },
  })
  const area = (b: ReturnType<typeof board>) => worldWidth(b) * worldHeight(b)
  for (const count of [2, 8, 16])
    assert.ok(
      area(board(1, 0, count)) < area(board(1, 1, count)) && area(board(1, 1, count)) < area(board(1, 2, count)),
    )
  for (const count of [2, 16])
    for (const size of [0, 2])
      for (let seed = 0; seed < 6; seed++) {
        const b = board(seed, size, count)
        const nodes = deposits(b)
        assert.notDeepEqual(nodes, deposits(board(seed + 3, size, count)))
        assert.deepEqual(nodes, deposits(JSON.parse(JSON.stringify(b))))
        const [w, h] = [worldWidth(b), worldHeight(b)]
        assert.ok(w <= maxWidth && h <= maxHeight)
        nodes.forEach((d, i) => {
          assert.equal(d.id, -i - 1)
          assert.ok(!water(d, b) && d.x > 0 && d.y > 0 && d.x < w && d.y < h)
          if (i % 2) assert.ok(dist(d, { x: w - nodes[i - 1].x, y: h - nodes[i - 1].y }) < 0.01)
        })
        for (const y of crossings(b)) assert.ok(crossings(b).includes(h - y))
      }
  // Matches from before the random land keep the land of their map.
  const old = { ...board(1, 0).options, size: undefined }
  assert.deepEqual(deposits({ options: old }), deposits({ options: { ...old, seed: 7 } }))
})

test('buying every troop type debits once and produces a selectable unit after a save and reload', () => {
  for (const kind of troops) {
    if (kind in creatures) continue
    const house = Math.max(
      0,
      houses.findIndex((h) => h.elite === kind),
    )
    const b = newMatch({ map: 0, house, seed: house, start: 'Imperial', difficulty: 'Duel' })
    if (kind === 'medic') spawn(b, 0, 'abbey', { x: home(0, b).x, y: home(0, b).y - 500 })
    const building = b.pieces.find((p) => !p.side && !isTroop(p.kind) && available(b, p).includes(kind))!
    const before = { ...b.factions[0].stock }
    const id = b.nextId
    assert.equal(command(b, 0, { type: 'train', kind, id: building.id }), undefined, kind)
    for (const k of Object.keys(before) as (keyof typeof before)[])
      assert.equal(b.factions[0].stock[k], before[k] - (stats[kind].cost[k] ?? 0))
    const restored: Battle = JSON.parse(JSON.stringify(b))
    step(restored, Math.round(stats[kind].seconds * 10))
    const news = restored.reports?.find((e) => e.unitId === id)
    assert.ok(news, kind)
    const unit = observations(restored, 0, new Map()).units.find((p) => p.id === news.unitId)
    assert.equal(unit?.kind, kind)
    assert.equal(population(restored, 0).used, population(b, 0).used + 1)
    assert.equal(population(restored, 0).queued, 0)
  }
})

test('five villagers leave a blocked front door in separate open positions', () => {
  const b = start()
  const hall = find(b, 'hall')
  spawn(b, 0, 'house', { x: hall.x, y: hall.y + 158 })
  const first = b.nextId
  for (let i = 0; i < 5; i++)
    assert.equal(command(b, 0, { type: 'train', id: hall.id, kind: 'worker' }), undefined)
  step(b, 300)
  const arrivals = idleVillagers(b, 0).filter((p) => p.id >= first)
  assert.equal(arrivals.length, 5)
  for (const p of arrivals) {
    assert.ok(!water(p, b))
    assert.ok(!arrivals.some((q) => q !== p && dist(p, q) < 38))
    assert.ok(!b.pieces.some((q) => !isTroop(q.kind) && dist(p, q) < stats[q.kind].radius + stats.worker.radius))
    assert.ok(!deposits(b).some((d) => remaining(b, d) && dist(d, p) < 37))
  }
  command(b, 0, { type: 'bell' })
  assert.equal(idleVillagers(b, 0).length, 0)
  command(b, 0, { type: 'bell' })
  assert.equal(idleVillagers(b, 0).length, 6)
})

test('one villager builds a cottage, mill and farm in order without Shift, then tends the field', () => {
  const b = createBattle({ map: 0, seed: 0, start: 'Frontier', difficulty: 'Duel' })
  const w = idleVillagers(b, 0)[0],
    a = home(0, b)
  for (const [x, y, kind] of [
    [50, 330, 'house'],
    [240, 377, 'mill'],
    [440, 330, 'farm'],
  ] as const) {
    assert.equal(command(b, 0, { type: 'build', ids: [w.id], kind, to: { x: a.x + x, y: a.y + y } }), undefined)
  }
  const sites = buildQueue(b, w)
  assert.deepEqual(
    sites.map((p) => p.kind),
    ['house', 'mill', 'farm'],
  )
  assert.equal(idleVillagers(b, 0).length, 3)
  const wood = b.factions[0].stock.wood
  assert.ok(command(b, 0, { type: 'build', kind: 'house', ids: [w.id], to: a }))
  assert.equal(b.factions[0].stock.wood, wood)
  for (let i = 0; i < 500; i++) {
    step(b)
    if (sites[1].progress) assert.equal(sites[0].progress, 1)
    if (sites[2].progress) assert.equal(sites[1].progress, 1)
  }
  assert.ok(sites.every((p) => p.progress === 1))
  assert.deepEqual(w.order, { type: 'target', id: sites[2].id })
})

test('canceling a queued site preserves the rest and the original gathering assignment', () => {
  const b = start(),
    w = find(b, 'worker'),
    job = w.order
  for (const to of [
    { x: 975, y: 2180 },
    { x: 1130, y: 2300 },
    { x: 925, y: 2380 },
  ])
    assert.equal(command(b, 0, { type: 'build', kind: 'house', ids: [w.id], to }), undefined)
  const [first, middle, last] = buildQueue(b, w)
  assert.equal(command(b, 0, { type: 'abandon', id: middle.id }), undefined)
  assert.deepEqual(buildQueue(b, w), [first, last])
  step(b, 240)
  assert.equal(last.progress, 1)
  assert.deepEqual(w.order, job)
})

test('villagers supply both towns and consume deposits', () => {
  const b = start()
  const before = structuredClone(b.factions)
  step(b, 240)
  for (const side of [0, 1]) {
    for (const key of ['food', 'wood', 'gold', 'stone'] as const)
      assert.ok(b.factions[side].stock[key] > before[side].stock[key])
  }
  assert.ok(Object.values(b.taken).length >= 8)
})

test('adjacent cottages snap into rows, favor clear edges and leave linked walls alone', () => {
  const b = newMatch({ map: 0, seed: 0, difficulty: 'Duel' })
  const a = home(0, b)
  const first = buildingSite(b, 0, 'house', { x: a.x + 50, y: a.y + 330 })
  assert.deepEqual(first, { x: a.x + gridSpacing, y: a.y + 7 * gridSpacing })
  const build = { type: 'build', kind: 'house', ids: [find(b, 'worker').id] } as const
  assert.equal(command(b, 0, battleCommand.parse({ ...build, to: first })), undefined)
  assert.ok(placement(b, 0, 'house', buildingSite(b, 0, 'house', first)))
  const edge = { x: first.x + gridSpacing + 19, y: first.y + 4 }
  const second = buildingSite(b, 0, 'house', edge)
  assert.deepEqual(second, { x: first.x + 2 * gridSpacing, y: first.y })
  assert.equal(command(b, 0, battleCommand.parse({ ...build, to: second })), undefined)
  assert.equal(buildQueue(b, find(b, 'worker'))[1].x, second.x)
  assert.deepEqual(buildingSite(b, 0, 'wall', edge), edge)
})

test('a single worker completes a flush row, with matching edges for odd and even footprints', () => {
  const b = newMatch({ map: 0, seed: 0, difficulty: 'Duel' })
  for (const d of deposits(b)) b.taken[d.id] = d.amount
  const a = home(0, b)
  const w = find(b, 'worker')
  for (const x of [-144, -48, 48, 144]) {
    const to = buildingSite(b, 0, 'house', { x: a.x + x + 3, y: a.y + 333 })
    assert.equal(command(b, 0, { type: 'build', ids: [w.id], kind: 'house', to }), undefined)
  }
  const row = buildQueue(b, w)
  assert.equal(row.length, 4)
  step(b, 500)
  assert.ok(row.every((p) => p.progress === 1))
  for (let i = 1; i < row.length; i++) assert.equal(row[i].x - row[i - 1].x, 2 * halfWidth('house'))
  const point = align(a, 'barracks', { x: row[3].x + 120, y: row[3].y + 24 })
  assert.equal(point.x - halfWidth('barracks'), row[3].x + halfWidth('house'))
  assert.equal(placement(b, 0, 'barracks', point), undefined)
  assert.match(placement(b, 0, 'barracks', { ...point, x: point.x - 1 })!, /obstructed/)
})

test('a new Town Hall costs supplies, adds eight spaces when complete and trains independently', () => {
  const b = newMatch({ map: 0, seed: 0, difficulty: 'Duel' })
  const a = home(0, b),
    f = b.factions[0]
  const build = battleCommand.parse({
    type: 'build',
    ids: [find(b, 'worker').id],
    kind: 'hall',
    to: { x: a.x - 144, y: a.y + 288 },
  })
  assert.match(command(b, 0, build)!, /Guild/)
  f.age = 1
  assert.match(command(b, 0, build)!, /wood/)
  f.stock.wood = 300
  assert.equal(command(b, 0, build), undefined)
  assert.equal(f.stock.wood, 0)
  assert.equal(f.stock.stone, 10)
  assert.equal(population(b, 0).limit, 8)
  const halls = b.pieces.filter((p) => p.side === 0 && p.kind === 'hall')
  const train = { type: 'train', kind: 'worker', id: halls[1].id } as const
  assert.match(command(b, 0, train)!, /completed/)
  step(b, 370)
  assert.equal(population(b, 0).limit, 16)
  assert.equal(command(b, 0, train), undefined)
  assert.equal(halls[0].queue.length, 0)
  const id = b.nextId
  step(b, 60)
  assert.ok(
    dist(
      b.pieces.find((p) => p.id === id)!,
      halls[1],
    ) < 170,
  )
})

test('200 troops fit under the new cap and can receive one online formation order', () => {
  const b = newMatch({ map: 0, seed: 0, difficulty: 'Duel' })
  for (let i = 0; i < 33; i++) spawn(b, 0, 'house', { x: 180 + (i % 6) * 96, y: 180 + Math.floor(i / 6) * 96 })
  for (let i = 0; i < 195; i++) spawn(b, 0, 'sword', { x: 140 + (i % 15) * 42, y: 850 + Math.floor(i / 15) * 42 })
  const ids = b.pieces.filter((q) => q.side === 0 && isTroop(q.kind)).map((q) => q.id)
  assert.deepEqual(population(b, 0), { used: 200, limit: 200, queued: 0 })
  const order = battleCommand.parse({ type: 'order', ids, order: { type: 'move', to: { x: 1150, y: 1100 } } })
  assert.equal(command(b, 0, order), undefined)
  const goals = new Set(b.pieces.filter((q) => ids.includes(q.id)).map((q) => JSON.stringify(q.order)))
  assert.equal(goals.size, 200)
  assert.equal(command(b, 0, { type: 'train', id: find(b, 'hall').id, kind: 'worker' }), undefined)
  step(b, 65)
  assert.equal(population(b, 0).used, 200)
  assert.equal(find(b, 'hall').queue.length, 1)
})

test('twenty paid orders fit in one building, with refunds through the final slot', () => {
  const b = newMatch({ map: 0, seed: 0, difficulty: 'Duel', start: 'Imperial' })
  const hall = find(b, 'hall'),
    before = b.factions[0].stock.food
  const train = { type: 'train', id: hall.id, kind: 'worker' } as const
  for (let i = 0; i < 20; i++) assert.equal(command(b, 0, train), undefined)
  assert.match(command(b, 0, train)!, /queue is full/)
  assert.equal(b.factions[0].stock.food, before - 20 * 45)
  const cancel = { type: 'cancel', id: hall.id, index: 19 }
  assert.ok(!battleCommand.safeParse({ ...cancel, index: 20 }).success)
  assert.equal(command(b, 0, battleCommand.parse(cancel)), undefined)
  assert.equal(hall.queue.length, 19)
  assert.equal(b.factions[0].stock.food, before - 19 * 45)
})

test('completed villagers wait through a save and join as soon as housing is finished', () => {
  const b = newMatch({ map: 0, seed: 0, difficulty: 'Duel' })
  const id = find(b, 'hall').id
  b.factions[0].stock.food = 225
  for (let i = 0; i < 5; i++) assert.equal(command(b, 0, { type: 'train', id, kind: 'worker' }), undefined)
  step(b, 310)
  assert.deepEqual(population(b, 0), { used: 8, limit: 8, queued: 2 })
  assert.equal(find(b, 'hall').training, stats.worker.seconds)
  const copy: Battle = JSON.parse(JSON.stringify(b))
  const a = home(0, copy)
  const to = buildingSite(copy, 0, 'house', { x: a.x + 50, y: a.y + 330 })
  assert.equal(command(copy, 0, { type: 'build', kind: 'house', ids: [find(copy, 'worker').id], to }), undefined)
  const house = find(copy, 'house')
  for (let i = 0; i < 200 && house.progress < 1; i++) {
    assert.equal(population(copy, 0).used, 8)
    step(copy)
  }
  assert.equal(house.progress, 1)
  step(copy)
  assert.deepEqual(population(copy, 0), { used: 9, limit: 14, queued: 1 })
  step(copy, 60)
  assert.deepEqual(population(copy, 0), { used: 10, limit: 14, queued: 0 })
  assert.equal(copy.factions[0].stock.food, 0)
  assert.equal(command(b, 0, { type: 'cancel', id, index: 0 }), undefined)
  assert.equal(find(b, 'hall').training, 0)
  assert.equal(b.factions[0].stock.food, 45)
})

test('two producers cannot spend the same final bed and full housing allows research', () => {
  const b = newMatch({ map: 0, seed: 0, difficulty: 'Duel' })
  const a = home(0, b),
    hall = find(b, 'hall')
  const other = spawn(b, 0, 'hall', { x: a.x + 240, y: a.y + 330 })
  for (let i = 0; i < 10; i++) spawn(b, 0, 'worker', { x: a.x + i * 50, y: a.y + 200 })
  for (const id of [hall.id, other.id])
    assert.equal(command(b, 0, { type: 'train', id, kind: 'worker' }), undefined)
  step(b, 60)
  assert.deepEqual(population(b, 0), { used: 16, limit: 16, queued: 1 })
  b.factions[0].stock.food = 220
  b.factions[0].stock.gold = 60
  const id = [hall, other].find((p) => !p.queue.length)!.id
  assert.equal(command(b, 0, { type: 'train', id, kind: 'advance' }), undefined)
  step(b, 400)
  assert.equal(b.factions[0].age, 1)
  assert.equal(population(b, 0).queued, 1)
  find(b, 'worker').hp = 0
  step(b, 2)
  assert.deepEqual(population(b, 0), { used: 16, limit: 16, queued: 0 })
})

test('training reserves supplies and canceling returns them', () => {
  const b = start()
  const id = find(b, 'hall').id
  const train = { type: 'train', kind: 'worker', id } as const
  assert.ok(command(b, 1, train))
  assert.equal(b.factions[1].stock.food, 330)
  for (let i = 0; i < 5; i++) assert.equal(command(b, 0, train), undefined)
  assert.equal(population(b, 0).queued, 5)
  assert.equal(command(b, 0, { type: 'cancel', id, index: 1 }), undefined)
  assert.equal(b.factions[0].stock.food, 330 - 4 * 45)
  step(b, 60)
  assert.equal(population(b, 0).used, 10)
  assert.equal(population(b, 0).queued, 3)
})

test('construction needs clear land and a builder. Housing only counts after completion', () => {
  const b = start()
  const w = b.pieces.find((p) => p.kind === 'worker' && !p.side && !p.order)!
  const build = { type: 'build', kind: 'house', ids: [w.id], to: { x: 975, y: 2180 } } as const
  assert.ok(command(b, 0, { ...build, ids: [w.id], to: home(0) }))
  assert.ok(command(b, 0, { ...build, ids: [find(b, 'sword').id] }))
  assert.equal(b.factions[0].stock.wood, 320)
  assert.equal(command(b, 0, { ...build, ids: [w.id] }), undefined)
  assert.equal(population(b, 0).limit, 14)
  step(b, 125)
  assert.equal(population(b, 0).limit, 20)
})

test('research unlocks ranged training, prevents duplicate advances and stops at age four', () => {
  const b = start()
  const train = { type: 'train', kind: 'archer', id: spawn(b, 0, 'range', { x: 940, y: 2300 }).id } as const
  const advance = { type: 'train', kind: 'advance', id: find(b, 'hall').id } as const
  assert.match(command(b, 0, train)!, /Guild/)
  for (let i = 1; i <= 3; i++) {
    assert.equal(command(b, 0, advance), undefined)
    assert.ok(command(b, 0, advance))
    step(b, 1500)
    assert.equal(b.factions[0].age, i)
    if (i === 1) assert.equal(command(b, 0, train), undefined)
  }
  assert.ok(find(b, 'archer'))
  assert.ok(command(b, 0, advance))
})

test('formations cross on bridges on all maps and obey seat ownership', () => {
  for (const map of [0, 1, 2]) {
    const b = start(map)
    const knight = find(b, 'knight'),
      enemy = find(b, 'knight', 1)
    const to = { x: 2250, y: 1640 }
    const move = { type: 'order', ids: [knight.id, enemy.id], order: { type: 'move', to } } as const
    command(b, 0, { ...move, ids: [...move.ids] })
    assert.equal(enemy.order, undefined)
    for (let i = 0; i < 200; i++) {
      step(b)
      assert.ok(!water(knight, map))
    }
    assert.ok(dist(knight, to) < 20, 'Map ' + map)
  }
})

test('pikemen counter knights and an assault can end a match', () => {
  const b = start()
  const pike = find(b, 'pike'),
    enemy = find(b, 'knight', 1)
  enemy.x = pike.x + 39
  enemy.y = pike.y
  b.pieces = b.pieces.filter((p) => p.kind === 'hall' || p === enemy || p === pike)
  step(b)
  assert.equal(enemy.hp, stats.knight.hp)
  assert.equal(pike.windup?.target, enemy.id)
  step(b, 2)
  assert.equal(enemy.hp, stats.knight.hp - stats.pike.power * 3)
  const hall = find(b, 'hall', 1)
  Object.assign(hall, { hp: 1, x: pike.x - 90, y: pike.y + 70 })
  assert.equal(command(b, 0, { type: 'order', ids: [pike.id], order: { type: 'target', id: hall.id } }), undefined)
  step(b, 24)
  assert.equal(b.winner, 0)
  const end = b.tick
  step(b, 10)
  assert.equal(b.tick, end)
})

test('solo enemy builds and attacks on standard while peaceful stays home', () => {
  for (const difficulty of ['Standard', 'Peaceful'] as const) {
    const b = createBattle({ difficulty, map: 0 })
    step(b, 1649)
    assert.equal(b.factions[1].raid, undefined)
    step(b)
    assert.equal(
      b.pieces.filter((p) => p.side === 1 && p.order?.type === 'march').length,
      difficulty === 'Standard' ? 3 : 0,
    )
    step(b, 260)
    assert.ok(b.factions[1].age >= 1)
    assert.ok(find(b, 'stable', 1))
    assert.equal(!!b.factions[1].raid, difficulty === 'Standard')
    assert.equal(
      b.pieces.some((p) => p.side === 1 && p.x < 1700),
      difficulty === 'Standard',
    )
  }
})

test('rejects invalid kinds and out-of-bounds orders', () => {
  for (const input of [
    { type: 'train', id: 1, kind: 'castle' },
    { type: 'build', ids: [12], kind: 'tower', to: { x: 9, y: -80 } },
  ])
    assert.equal(battleCommand.safeParse(input).success, false)
})

test('line formation and holding ground apply equally to a group', () => {
  const b = start()
  const army = b.pieces.filter((p) => p.side === 0 && ['sword', 'pike', 'knight'].includes(p.kind))
  const ids = army.map((p) => p.id)
  const to = { x: 1250, y: 2000 }
  command(b, 0, { type: 'order', ids, formation: 'Line', order: { type: 'move', to } })
  // The line stands across the direction of travel.
  const mid = { x: 0, y: 0 }
  for (const p of army) mid.x += p.x / army.length
  for (const p of army) mid.y += p.y / army.length
  const way = { x: (to.x - mid.x) / dist(mid, to), y: (to.y - mid.y) / dist(mid, to) }
  step(b, 80)
  for (const p of army) assert.ok(Math.abs((p.x - to.x) * way.x + (p.y - to.y) * way.y) < 15)
  command(b, 0, { type: 'stance', stance: 'Hold', ids })
  const enemy = find(b, 'knight', 1)
  Object.assign(enemy, { x: 1390, y: 2000 })
  command(b, 1, { type: 'stance', stance: 'Hold', ids: [enemy.id] })
  step(b, 20)
  assert.ok(army.every((p) => p.x < 1320 && p.stance === 'Hold'))
})

test('each starting settlement is symmetric, and only the chosen house guard is trainable', () => {
  for (const [start, count] of [
    ['Frontier', 4],
    ['Town', 9],
    ['Stronghold', 17],
  ] as const) {
    for (let house = 0; house < houses.length; house++) {
      const b = createBattle({ start, house, map: 1, difficulty: 'Duel' })
      for (const side of [0, 1] as const) {
        assert.equal(population(b, side).used, count)
        if (start !== 'Stronghold') continue
        const id = find(b, 'keep', side).id
        const h = b.factions[side].house
        assert.ok(command(b, side, { type: 'train', id, kind: houses[(h + 1) % houses.length].elite }))
        assert.equal(command(b, side, { type: 'train', id, kind: houses[h].elite }), undefined)
        step(b, 140)
        assert.ok(find(b, houses[h].elite, side))
      }
    }
  }
})

test('trade settles in lots of 100, moves shared prices and rejects overdrafts', () => {
  const b = start()
  const buy = { type: 'trade', buy: true, key: 'wood' } as const
  assert.ok(command(b, 0, buy))
  spawn(b, 0, 'market', { x: 1100, y: 2300 })
  const f = b.factions[0]
  assert.equal(command(b, 0, buy), undefined)
  assert.equal(f.stock.wood, 420)
  assert.equal(f.stock.gold, 35)
  assert.equal(price(b, 1, 'wood', true), 130)
  assert.ok(command(b, 0, buy))
  assert.equal(f.stock.gold, 35)
  assert.equal(command(b, 0, { ...buy, buy: false }), undefined)
  assert.equal(f.stock.gold, 115)
  assert.equal(price(b, 1, 'wood', true), 125)
  f.research.push('coinage')
  assert.equal(price(b, 0, 'wood', true), 115)
  assert.equal(price(b, 0, 'wood', false), 85)
})

test('each hall fires once when empty, then one real arrow per villager inside that hall', () => {
  const b = start()
  b.pieces = []
  const west = spawn(b, 0, 'hall', { x: 400, y: 700 })
  const east = spawn(b, 0, 'hall', { x: 1300, y: 700 })
  const westTarget = spawn(b, 1, 'worker', { x: 600, y: 700 })
  const eastTarget = spawn(b, 1, 'worker', { x: 1100, y: 700 })
  step(b)
  assert.equal(b.shots?.length, 2)
  step(b, 4)
  const before = westTarget.hp
  for (const hall of [west, west, west, east]) spawn(b, 0, 'worker', { x: hall.x, y: hall.y + 102 })
  command(b, 0, { type: 'bell' })
  step(b, 2)
  west.cooldown = east.cooldown = 0
  step(b)
  const volley = b.shots!.filter((s) => s.target === westTarget.id)
  assert.equal(volley.length, 3)
  assert.equal(new Set(volley.map((s) => s.from.x + ',' + s.from.y)).size, 3)
  assert.equal(b.shots!.filter((s) => s.target === eastTarget.id).length, 1)
  step(b, 4)
  assert.equal(westTarget.hp, before - 3 * stats.hall.power)
  assert.equal(eastTarget.hp, before - stats.hall.power)
  command(b, 0, { type: 'bell' })
  west.cooldown = east.cooldown = 0
  step(b)
  assert.equal(b.shots?.length, 2)
})

test('a fallen hall evacuates its villagers and only the last completed hall decides conquest', () => {
  const b = start()
  b.pieces = []
  const west = spawn(b, 0, 'hall', { x: 400, y: 700 })
  const east = spawn(b, 0, 'hall', { x: 1100, y: 700 })
  spawn(b, 0, 'hall', { x: 420, y: 900 }, 0)
  const worker = spawn(b, 0, 'worker', { x: 400, y: 805 })
  command(b, 0, { type: 'bell' })
  step(b)
  assert.equal(worker.inside, west.id)
  const enemy = spawn(b, 1, 'sword', { x: 500, y: 700 })
  const attack = (id: number) => command(b, 1, { type: 'order', ids: [enemy.id], order: { type: 'target', id } })
  west.hp = 1
  assert.equal(attack(west.id), undefined)
  step(b, 5)
  assert.equal(b.winner, undefined)
  assert.ok(!worker.sheltered && worker.hp > 0)
  step(b, 100)
  assert.equal(worker.inside, east.id)
  east.hp = 1
  enemy.x = 1200
  assert.equal(attack(east.id), undefined)
  step(b, 20)
  assert.equal(b.winner, 1)
  assert.equal(b.victory, 'conquest')
})

test('each villager in a hall adds one plain arrow, and soldiers strengthen only the first', () => {
  const b = start()
  b.pieces = []
  const hall = spawn(b, 0, 'hall', { x: 400, y: 700 })
  spawn(b, 1, 'hall', { x: 1500, y: 700 })
  const plain = damage(b, hall)
  for (const kind of ['worker', 'worker', 'worker', 'archer', 'archer'] as const)
    Object.assign(spawn(b, 0, kind, hall), { sheltered: true, inside: hall.id })
  spawn(b, 1, 'sword', { x: 560, y: 700 }).stance = 'Passive'
  step(b)
  assert.deepEqual(
    b.shots!.filter((s) => s.kind === 'hall').map((s) => s.power),
    [plain + 10, plain, plain],
  )
})

test('the bell shelters workers, heals them, arms the hall and preserves job orders', () => {
  const b = start()
  const hall = find(b, 'hall')
  const w = find(b, 'worker')
  const job = w.order
  w.hp = 23
  const before = damage(b, hall)
  command(b, 0, { type: 'bell' })
  step(b, 135)
  assert.equal(b.pieces.filter((p) => p.sheltered).length, 6)
  assert.equal(damage(b, hall), before)
  assert.equal(w.hp, stats.worker.hp)
  command(b, 0, { type: 'bell' })
  assert.equal(w.sheltered, false)
  assert.deepEqual(w.order, job)
  assert.equal(damage(b, hall), before)
})

test('moving a rally point affects the queue, clearing it leaves existing units alone', () => {
  const b = start()
  const hall = find(b, 'hall')
  const id = hall.id
  const order = { type: 'order' as const, ids: [id] }
  const training = { type: 'train', kind: 'worker', id } as const
  assert.equal(command(b, 0, training), undefined)
  assert.equal(command(b, 0, training), undefined)
  const ore = deposits(b).find((d) => d.key === 'gold')!
  assert.equal(command(b, 0, { ...order, order: { type: 'target', id: ore.id } }), undefined)
  step(b, 45)
  const move = { type: 'move', to: { x: 975, y: 2180 } } as const
  assert.equal(command(b, 0, { ...order, order: move }), undefined)
  assert.equal(hall.rallyNode, undefined)
  step(b, 15)
  const first = b.pieces.at(-1)!
  assert.deepEqual(first.order, move)
  assert.equal(command(b, 0, order), undefined)
  assert.equal(hall.rally, undefined)
  assert.deepEqual(first.order, move)
  step(b, 60)
  const second = b.pieces.at(-1)!
  assert.notEqual(second.id, first.id)
  assert.equal(second.order, undefined)
  assert.ok(dist(first, move.to) < 22)
})

test('barracks keep their own rally, including after a save and rejected commands', () => {
  const b = start()
  const id = find(b, 'barracks').id
  const set = { type: 'order' as const, ids: [id] }
  const move = { type: 'move', to: { x: 1300, y: 1660 } } as const
  assert.equal(command(b, 0, { ...set, order: move }), undefined)
  assert.ok(command(b, 1, set))
  assert.equal(find(b, 'hall').rally, undefined)
  assert.equal(command(b, 0, { type: 'train', kind: 'sword', id }), undefined)
  const loaded = JSON.parse(JSON.stringify(b))
  step(loaded, 80)
  assert.deepEqual(loaded.pieces.at(-1).order, move)
})

test('a market flag overrides automatic trade until cleared', () => {
  const b = start()
  b.factions[0].age = 1
  const id = spawn(b, 0, 'market', { x: 950, y: 2270 }).id
  spawn(b, 0, 'market', { x: 1200, y: 1500 })
  const market = { type: 'order' as const, ids: [id] }
  const train = { type: 'train', kind: 'cart', id } as const
  const move = { type: 'move', to: { x: 1000, y: 1400 } } as const
  assert.equal(command(b, 0, { ...market, order: move }), undefined)
  assert.equal(command(b, 0, train), undefined)
  step(b, 120)
  assert.deepEqual(b.pieces.at(-1)!.order, move)
  assert.equal(b.pieces.at(-1)!.caravan, undefined)
  assert.equal(command(b, 0, market), undefined)
  assert.equal(command(b, 0, train), undefined)
  step(b, 120)
  assert.equal(b.pieces.at(-1)!.caravan?.home, id)
})

test('a Town Hall resource rally gives new villagers a job, with nearby warehouse drop-off', () => {
  const b = start()
  const hall = find(b, 'hall')
  const ore = deposits(b).find((d) => d.key === 'gold')!
  command(b, 0, { type: 'order', ids: [hall.id], order: { type: 'target', id: ore.id } })
  command(b, 0, { type: 'train', kind: 'worker', id: hall.id })
  step(b, 60)
  const worker = b.pieces.at(-1)!
  assert.deepEqual(worker.order, { type: 'target', id: ore.id })
  const stock = b.factions[0].stock.gold
  const { x, y } = ore
  Object.assign(worker, { x, y, cargo: { key: 'gold', amount: 12 }, returning: true })
  spawn(b, 0, 'depot', { x: x + 59, y })
  step(b)
  assert.equal(b.factions[0].stock.gold, stock + 12)
})

test('workers build queued adjoining wall sections, then return to idle', () => {
  const b = start()
  b.factions[0].age = 1
  const ids = [find(b, 'worker').id]
  for (const x of [965, 1040]) {
    assert.equal(command(b, 0, { type: 'build', ids, kind: 'wall', append: true, to: { x, y: 2260 } }), undefined)
  }
  const [left, right] = b.pieces.filter((p) => p.kind === 'wall')
  assert.equal(dist(left, right), 69)
  step(b, 220)
  assert.equal(left.progress, 1)
  assert.equal(right.progress, 1)
  assert.equal(find(b, 'worker').order, undefined)
})

test('healers restore allied health and siege engines hit groups without friendly fire', () => {
  const b = start()
  const at = { x: 830, y: 655 }
  const medic = spawn(b, 0, 'medic', at)
  const wounded = spawn(b, 0, 'worker', { x: 865, y: 655 })
  wounded.hp = 20
  step(b)
  assert.equal(wounded.hp, 32)
  assert.ok(medic.cooldown)
  const enemy = spawn(b, 1, 'sword', { x: 1115, y: 650 })
  const flank = spawn(b, 1, 'sword', { x: 1115, y: 690 })
  // Keep the guards from closing on the bystander while the stone is in flight.
  command(b, 1, { type: 'stance', stance: 'Hold', ids: [enemy.id, flank.id] })
  const ally = spawn(b, 0, 'worker', { x: 1175, y: 675 })
  spawn(b, 0, 'catapult', { x: 830, y: 725 })
  step(b, 5)
  assert.equal(b.shots?.length ?? 0, 0)
  step(b)
  assert.equal(enemy.hp, 100)
  assert.equal(b.shots?.length, 1)
  step(b, 9)
  assert.ok(enemy.hp < 100 && flank.hp < 100)
  assert.equal(ally.hp, 48)
})

test('shrines require military presence to capture and stop paying when contested', () => {
  const b = start()
  // Only the shrine may pay gold in this test.
  b.pieces = b.pieces.filter((p) => p.kind !== 'worker')
  const s = b.shrines![0]
  const { x, y } = s
  const w = spawn(b, 0, 'worker', { x, y })
  step(b, 70)
  assert.equal(s.control, 0)
  const defender = spawn(b, 0, 'pike', { x: x + 72, y })
  command(b, 0, { type: 'stance', stance: 'Hold', ids: [defender.id] })
  step(b, 60)
  assert.equal(shrineOwner(s), 0)
  const gold = b.factions[0].stock.gold
  step(b, 10)
  assert.ok(Math.abs(b.factions[0].stock.gold - gold - 2) < 0.001)
  const enemy = spawn(b, 1, 'sword', { x: x - 73, y })
  command(b, 1, { type: 'stance', stance: 'Hold', ids: [enemy.id] })
  step(b)
  assert.equal(s.contested, true)
  defender.x = w.x = x + 330
  step(b, 120)
  assert.equal(shrineOwner(s), 1)
})

test('patrol reverses course, fights intruders, resumes and obeys stop', () => {
  const b = start()
  const p = find(b, 'knight')
  b.pieces = [p]
  const at = { x: p.x, y: p.y }
  const to = { x: p.x + 300, y: p.y }
  const ids = [p.id]
  command(b, 0, { type: 'order', ids, order: { type: 'patrol', to } })
  step(b, 12)
  const q = spawn(b, 1, 'worker', { x: p.x + 27, y: p.y })
  q.hp = 1
  step(b)
  assert.ok(!b.pieces.includes(q))
  step(b, 13)
  assert.equal(p.order?.type, 'patrol')
  if (p.order?.type === 'patrol') assert.deepEqual(p.order.to, at)
  step(b, 14)
  assert.ok(dist(at, p) < 80)
  command(b, 0, { type: 'order', ids })
  const x = p.x
  step(b, 30)
  assert.equal(p.x, x)
})

test('promotions improve the existing army and apply to future recruits', () => {
  const b = createBattle({ map: 0, difficulty: 'Duel', start: 'Stronghold' })
  const barracks = find(b, 'barracks')
  b.pieces = b.pieces.filter((p) => p.kind !== 'medic')
  const veteran = find(b, 'sword')
  veteran.hp -= 20
  assert.equal(command(b, 0, { type: 'train', kind: 'guards', id: barracks.id }), undefined)
  assert.equal(command(b, 0, { type: 'train', kind: 'sword', id: barracks.id }), undefined)
  step(b, 280)
  const recruit = b.pieces.at(-1)!
  assert.equal(recruit.kind, 'sword')
  assert.equal(recruit.hp, 135)
  assert.equal(maxHp(b, veteran), 135)
  assert.equal(veteran.hp, 115)
  assert.equal(damage(b, veteran), 20)
  assert.ok(command(b, 0, { type: 'train', kind: 'guards', id: barracks.id }))
})

test('automatic scouting reveals unexplored ground and yields to direct orders', () => {
  const b = createBattle({ map: 1, difficulty: 'Duel', start: 'Frontier' })
  const p = find(b, 'scout')
  const initial = b.factions[0].known!.slice()
  const ids = [p.id]
  const cmd = { type: 'special', action: 'explore', ids } as const
  assert.ok(command(b, 1, cmd))
  assert.equal(command(b, 0, cmd), undefined)
  step(b, 100)
  assert.notDeepEqual(b.factions[0].known, initial)
  const restored: Battle = JSON.parse(JSON.stringify(b))
  step(restored, 20)
  step(b, 20)
  assert.deepEqual(restored.factions[0].known, b.factions[0].known)
  command(b, 0, { type: 'order', ids })
  assert.ok(!p.scout)
  assert.ok(!p.destination)
})

test('trebuchets must deploy before firing, ignore near targets and pack to move', () => {
  const b = start()
  b.pieces = []
  const engine = spawn(b, 0, 'trebuchet', { x: 600, y: 550 })
  const far = spawn(b, 1, 'house', { x: 1100, y: 550 })
  const near = spawn(b, 1, 'house', { x: 600, y: 660 })
  const ids = [engine.id]
  step(b, 44)
  assert.equal(far.hp, stats.house.hp)
  command(b, 0, { type: 'special', action: 'deploy', ids })
  step(b, 29)
  assert.equal(far.hp, stats.house.hp)
  step(b, 2)
  assert.equal(far.hp, stats.house.hp)
  step(b, 14)
  assert.equal(far.hp, stats.house.hp)
  step(b, 5)
  assert.equal(far.hp, 105)
  assert.equal(near.hp, stats.house.hp)
  command(b, 0, { type: 'order', ids, order: { type: 'move', to: { x: 450, y: 550 } } })
  step(b, 26)
  assert.equal(engine.x, 600)
  step(b, 40)
  assert.equal(engine.deployed, false)
  assert.ok(engine.x < 470)
})

test('a staffed farm improves output and Guild Halls expand worker production', () => {
  const b = start()
  const p = find(b, 'worker')
  const farm = find(b, 'farm')
  const f = b.factions[0]
  b.pieces = [p, farm, find(b, 'hall')]
  f.age = 2
  const borough = spawn(b, 0, 'borough', { x: farm.x + 135, y: farm.y })
  assert.equal(population(b, 0).limit, 16)
  assert.equal(command(b, 0, { type: 'train', id: borough.id, kind: 'worker' }), undefined)
  const before = f.stock.food
  command(b, 0, { type: 'order', ids: [p.id], order: { type: 'target', id: farm.id } })
  step(b, 150)
  assert.ok(f.stock.food - before > 50)
  assert.equal(population(b, 0).used, 2)
})

test('Sunspire victory requires a complete surviving landmark and cannot be stacked', () => {
  const b = createBattle({ map: 2, difficulty: 'Duel', start: 'Imperial' })
  const p = spawn(b, 1, 'monument', { x: 2400, y: 550 })
  const build = {
    type: 'build',
    kind: 'monument',
    ids: [find(b, 'worker', 1).id],
    to: { x: 2560, y: 500 },
  } as const
  assert.match(command(b, 1, { ...build, ids: [...build.ids] })!, /Sunspire/)
  step(b, monumentTicks - 1)
  assert.equal(b.winner, undefined)
  const lost = structuredClone(b)
  find(lost, 'monument', 1).hp = 0
  step(lost, 2)
  assert.equal(lost.winner, undefined)
  step(b)
  assert.equal(p.triumph, monumentTicks)
  assert.equal(b.winner, 1)
  assert.equal(b.victory, 'monument')
})

test('campaign merchants fund the first chapter through repeated trips', () => {
  const b = campaign(0)
  const ids = b.pieces.filter((p) => !p.side && p.kind === 'worker').map((p) => p.id)
  const id = find(b, 'market').id
  assert.equal(command(b, 0, { type: 'build', kind: 'market', ids, to: { x: 780, y: 1290 } }), undefined)
  step(b, 150)
  for (let i = 0; i < 3; i++) {
    assert.equal(command(b, 0, { type: 'train', kind: 'cart', id }), undefined)
    step(b, 150)
  }
  step(b, 550)
  assert.equal(b.winner, 0)
  assert.equal(b.victory, 'mission')
  assert.ok(b.mission!.progress >= 240)
})

test('a divided army can win the second chapter by holding both shrines', () => {
  const b = campaign(1)
  const army = b.pieces.filter((p) => !p.side && isMilitary(p.kind)).map((p) => p.id)
  b.shrines!.forEach(({ x, y }, i) => {
    command(b, 0, {
      type: 'order',
      ids: i ? army.slice(2) : army.slice(0, 2),
      order: { type: 'march', to: { x, y } },
    })
  })
  step(b, 700)
  assert.equal(b.winner, 0)
  assert.equal(b.mission!.progress, 300)
})

test('the finale is winnable by reinforcing the eastern approach to the Sunspire', () => {
  const b = campaign(2)
  const ours = () => b.pieces.filter((p) => p.side === 0)
  const ids = ours()
    .filter((p) => p.kind === 'worker')
    .map((p) => p.id)
  command(b, 0, { type: 'build', kind: 'monument', ids, to: { x: 780, y: 1290 } })
  for (const [building, kind] of [
    ['academy', 'cannons'],
    ['forge', 'steel'],
    ['range', 'fletching'],
    ['barracks', 'pike'],
    ['keep', 'breaker'],
    ['stable', 'knight'],
    ['workshop', 'trebuchet'],
  ] as const) {
    for (let i = 0; i < 3; i++) command(b, 0, { type: 'train', id: find(b, building).id, kind })
  }
  command(b, 0, { type: 'special', action: 'deploy', ids: [find(b, 'trebuchet').id] })
  for (const tick of [360, 600, 830, 1060, 1240]) {
    step(b, tick - b.tick)
    const army = ours().filter((p) => isMilitary(p.kind) && p.kind !== 'trebuchet')
    command(b, 0, {
      type: 'order',
      ids: army.map((p) => p.id),
      order: { type: 'march', to: { x: 1240, y: 1390 } },
    })
  }
  step(b, 350)
  assert.equal(b.winner, 0)
  assert.equal(b.victory, 'monument')
  assert.equal(b.mission!.progress, monumentTicks)
})

test('a dragged wall charges once, queues adjoining sections, and rejects an obstructed line in full', () => {
  const b = start()
  const w = find(b, 'worker')
  b.pieces = [w]
  const f = b.factions[0]
  f.age = 1
  Object.assign(w, { x: 850, y: 1070 })
  const to = { x: 850, y: 1120 }
  const build = { type: 'build', ids: [w.id], kind: 'wall', to, end: { x: 1057, y: 1120 } } as const
  const c = battleCommand.parse(build)
  const block = spawn(b, 0, 'beacon', build.end)
  assert.match(command(b, 0, c)!, /obstructed/)
  assert.equal(f.stock.stone, 160)
  assert.equal(b.pieces.length, 2)
  block.y = 950
  f.stock.stone = 70
  assert.match(command(b, 0, c)!, /10 more stone/)
  assert.equal(b.pieces.length, 2)
  f.stock.stone = 80
  assert.equal(command(b, 0, c), undefined)
  assert.equal(f.stock.stone, 0)
  assert.equal(w.next?.length, 3)
  step(b, 320)
  const line = b.pieces.filter((p) => p.kind === 'wall')
  assert.equal(line.length, 4)
  assert.ok(line.every((p) => p.progress === 1))
})

test('construction refunds only unused materials and releases the crew', () => {
  const b = start()
  const crew = b.pieces.filter((p) => p.kind === 'worker' && !p.side).slice(0, 2)
  const to = { x: 965, y: 2260 }
  for (const w of crew) Object.assign(w, to)
  const f = b.factions[0]
  assert.equal(command(b, 0, { type: 'build', ids: crew.map((w) => w.id), kind: 'house', to }), undefined)
  const site = b.pieces.at(-1)!
  step(b, 14)
  assert.ok(Math.abs(site.progress - 0.4) < 0.001)
  const cancel = battleCommand.parse({ type: 'abandon', id: site.id })
  assert.ok(command(b, 1, cancel))
  assert.equal(command(b, 0, cancel), undefined)
  assert.equal(Math.round(f.stock.wood), 300)
  assert.ok(!b.pieces.includes(site) && crew.every((p) => !p.order))
  assert.ok(command(b, 0, cancel))
})

test('saws speed up shared felling, workers bank partial loads and return to the tree', () => {
  const b = start()
  b.pieces = []
  const f = b.factions[0]
  f.research.push('saws')
  const tree = deposits(b).find((d) => d.key === 'wood')!
  const w = spawn(b, 0, 'worker', tree)
  spawn(b, 0, 'depot', { x: w.x + 60, y: w.y })
  const order = { type: 'target' as const, id: tree.id }
  command(b, 0, { type: 'order', ids: [w.id], order })
  step(b, 9)
  assert.equal(Boolean(w.cargo), false)
  step(b, 8)
  const n = Number(w.cargo?.amount)
  assert.ok(n > 3 && n < 8)
  assert.equal(f.stock.wood, 320)
  assert.equal(command(b, 0, battleCommand.parse({ type: 'deliver', ids: [w.id] })), undefined)
  step(b)
  assert.ok(Math.abs(f.stock.wood - 320 - n) < 0.001)
  assert.deepEqual(w.order, order)
  step(b, 7)
  assert.ok(Number(w.cargo?.amount) > 0)
})

test('a completed storehouse sends its builders to work on a nearby deposit', () => {
  const b = start()
  b.pieces = []
  const d = deposits(b).find((d) => d.key === 'stone')!
  const q = spawn(b, 0, 'depot', { x: d.x - 95, y: d.y }, 0.98)
  const w = spawn(b, 0, 'worker', { x: q.x + 62, y: d.y })
  command(b, 0, { type: 'order', ids: [w.id], order: { type: 'target', id: q.id } })
  step(b, 100)
  assert.equal(q.progress, 1)
  assert.ok(w.order?.type === 'target' && w.order.id < 0)
  assert.ok(b.factions[0].stock.stone > 160)
})

test('an exhausted farm can wait, replant once, or renew automatically', () => {
  const b = start()
  const q = find(b, 'farm'),
    f = b.factions[0]
  b.pieces = [q]
  q.crop = 0.1
  const id = q.id
  command(b, 0, battleCommand.parse({ type: 'autoSeed', id }))
  step(b, 30)
  assert.equal(q.crop, 0)
  assert.equal(f.stock.wood, 320)
  const seed = battleCommand.parse({ type: 'reseed', id })
  assert.ok(command(b, 1, seed))
  assert.equal(command(b, 0, seed), undefined)
  assert.ok(command(b, 0, seed))
  step(b, 60)
  assert.equal(q.crop, 420)
  assert.equal(f.stock.wood, 285)
  q.crop = 0.1
  command(b, 0, { type: 'autoSeed', id })
  step(b, 2)
  assert.ok(q.sowing)
  assert.equal(f.stock.wood, 250)
})

test('ground bombardment can be dodged and persists through a save until stopped', () => {
  const b = start()
  b.pieces = []
  const p = spawn(b, 0, 'catapult', { x: 600, y: 520 }),
    to = { x: 940, y: 520 }
  const rider = spawn(b, 1, 'knight', to)
  const ids = [p.id]
  assert.equal(
    command(b, 0, battleCommand.parse({ type: 'order', ids, order: { type: 'bombard', to } })),
    undefined,
  )
  command(b, 1, { type: 'order', ids: [rider.id], order: { type: 'move', to: { x: 1270, y: 520 } } })
  step(b, 5)
  assert.ok(p.windup)
  const copy: Battle = JSON.parse(JSON.stringify(b))
  step(b, 12)
  step(copy, 12)
  assert.equal(rider.hp, stats.knight.hp)
  assert.ok(b.traces?.some((e) => e.type === 'impact'))
  assert.deepEqual(copy.traces, b.traces)
  const target = spawn(b, 1, 'house', to)
  step(b, 32)
  assert.ok(target.hp < stats.house.hp)
  command(b, 0, { type: 'order', ids })
  assert.equal(p.order, undefined)
})

test('ballistics anticipates a moving rider, while an unaided archer misses', () => {
  for (const tech of [false, true]) {
    const b = start()
    b.pieces = []
    if (tech) b.factions[0].research.push('ballistics')
    const rider = spawn(b, 1, 'knight', { x: 845, y: 565 })
    const shooter = spawn(b, 0, 'archer', { x: 600, y: 550 })
    command(b, 1, { type: 'order', ids: [rider.id], order: { type: 'move', to: { x: 845, y: 200 } } })
    step(b)
    assert.equal(shooter.windup?.target, rider.id)
    step(b, 3)
    assert.ok(shooter.fired)
    assert.equal(rider.hp, stats.knight.hp)
    step(b, 5)
    assert.equal(rider.hp < stats.knight.hp, tech)
  }
})

test('a braced pike hits mounted units harder and is not braced while it moves', () => {
  const b = start()
  const p = find(b, 'pike'),
    r = find(b, 'knight', 1)
  const before = damage(b, p, r)
  command(b, 0, { type: 'stance', stance: 'Hold', ids: [p.id] })
  assert.ok(damage(b, p, r) > before)
  command(b, 0, { type: 'order', ids: [p.id], order: { type: 'move', to: home(0) } })
  assert.equal(damage(b, p, r), before)
})

test('a gate cut into a wall routes allies through while enemy units remain outside', () => {
  const b = start()
  b.pieces = []
  for (let i = -4; i < 5; i++) spawn(b, 0, 'wall', { x: 900, y: 940 + i * 69 })
  const gate = b.pieces[4]
  gate.hp = 330
  const convert = battleCommand.parse({ type: 'gatehouse', id: gate.id })
  assert.ok(command(b, 1, convert))
  assert.equal(command(b, 0, convert), undefined)
  assert.equal(gate.hp, 470)
  assert.equal(b.factions[0].stock.stone, 115)
  assert.equal(b.factions[0].stock.wood, 280)
  assert.ok(command(b, 0, convert))
  const p = spawn(b, 0, 'worker', { x: 710, y: 1080 })
  const foe = spawn(b, 1, 'worker', { x: 1080, y: 940 })
  const to = { x: 1110, y: 1080 }
  command(b, 0, { type: 'order', ids: [p.id], order: { type: 'move', to } })
  command(b, 1, { type: 'order', ids: [foe.id], order: { type: 'move', to: { x: 720, y: 940 } } })
  for (let i = 0; i < 95; i++) {
    step(b)
    // An enemy must walk around the end of the wall.
    if (Math.abs(foe.x - 900) < 30) assert.ok(Math.abs(foe.y - 940) > 290)
  }
  assert.ok(dist(p, to) < 16)
})

test('towers can focus a chosen enemy and resume local defense when it leaves range', () => {
  const b = start()
  b.pieces = []
  const tower = spawn(b, 0, 'tower', { x: 400, y: 300 })
  const near = spawn(b, 1, 'worker', { x: 490, y: 300 })
  const far = spawn(b, 1, 'worker', { x: 650, y: 300 })
  const order = { type: 'order' as const, ids: [tower.id], order: { type: 'target' as const, id: far.id } }
  assert.equal(command(b, 0, order), undefined)
  step(b, 6)
  assert.ok(far.hp < stats.worker.hp)
  assert.equal(near.hp, stats.worker.hp)
  far.x = 800
  assert.ok(command(b, 0, order))
  step(b, 15)
  assert.equal(tower.order, undefined)
  assert.ok(near.hp < stats.worker.hp)
})

test('computers on a team build, spare each other and raid the opposing commanders', () => {
  const b = createBattle({
    map: 0,
    start: 'Stronghold',
    difficulty: 'Duel',
    players: [1, 1, 2, 2].map((team, i) => ({
      team,
      house: 3 + i,
      name: 'Player ' + i,
      computer: i > 1 ? 'Veteran' : undefined,
    })),
  })
  const before = b.pieces.map((p) => p.side)
  step(b, 1200)
  const count = (side: number, list = b.pieces.map((p) => p.side)) => list.filter((n) => n === side).length
  for (const side of [2, 3]) {
    assert.ok(count(side) > count(side, before))
    assert.ok(b.factions[side].raid)
  }
  assert.equal(b.factions[0].raid, undefined)
  assert.ok(b.factions[2].kills + b.factions[3].kills > 0)
  assert.equal(b.winner, undefined)
  command(b, 3, { type: 'resign' })
  step(b, 300)
  assert.equal(count(3), 0)
})

test('each new house trains only its own guard, including with a rally point', () => {
  const guards = ['ranger', 'lancer', 'sentinel', 'nurse'] as const
  for (const [i, kind] of guards.entries()) {
    const b = createBattle({ map: 0, start: 'Stronghold', difficulty: 'Duel', house: i + 3 })
    const id = find(b, 'keep').id
    const order = { type: 'move', to: { x: 1350, y: 1150 } } as const
    assert.equal(command(b, 0, { type: 'order', ids: [id], order }), undefined)
    assert.ok(command(b, 0, { type: 'train', id, kind: guards[(i + 1) % guards.length] }))
    assert.equal(command(b, 0, { type: 'train', id, kind }), undefined)
    step(b, stats[kind].seconds * 10)
    assert.deepEqual(find(b, kind).order, order)
  }
})

test('Enzo homes heal allies only, and only Enzo can research telehealth', () => {
  const b = multiplayer([1, 1, 2])
  b.factions[0].house = 6
  b.pieces = []
  spawn(b, 0, 'house', { x: 600, y: 600 })
  const [ally, foe, far] = [1, 2, 1].map((side, i) =>
    spawn(b, side, 'worker', { x: 620 + (i > 1 ? 280 : i * 40), y: 640 }),
  )
  for (const p of [ally, foe, far]) p.hp = 10
  step(b, 10)
  assert.deepEqual([ally.hp, foe.hp, far.hp], [12, 10, 10])
  for (const f of b.factions) Object.assign(f, { age: 2, stock: { food: 500, wood: 500, gold: 500, stone: 500 } })
  const clinics = [0, 1].map((side) => spawn(b, side, 'abbey', { x: 300 + side * 300, y: 1200 }))
  assert.equal(command(b, 0, { type: 'train', id: clinics[0].id, kind: 'telehealth' }), undefined)
  assert.ok(command(b, 1, { type: 'train', id: clinics[1].id, kind: 'telehealth' }))
  step(b, 180)
  far.hp = 10
  step(b, 10)
  assert.equal(far.hp, 13)
})

test('troops garrison a tower, arm it, heal and leave by order or when it falls', () => {
  const b = start()
  b.pieces = []
  const tower = spawn(b, 0, 'tower', { x: 600, y: 600 })
  const group = Array.from({ length: 6 }, (_, i) => spawn(b, 0, 'archer', { x: 680 + i * 20, y: 600 }))
  const rider = spawn(b, 0, 'knight', { x: 700, y: 640 })
  const ids = [...group, rider].map((p) => p.id)
  const before = damage(b, tower)
  group[0].hp = 10
  assert.ok(command(b, 0, { type: 'garrison', ids: [rider.id], id: tower.id }))
  assert.ok(command(b, 1, { type: 'garrison', ids, id: tower.id }))
  assert.equal(command(b, 0, { type: 'garrison', ids, id: tower.id }), undefined)
  step(b, 60)
  const inside = () => b.pieces.filter((p) => p.inside === tower.id)
  assert.equal(inside().length, 5)
  assert.ok(damage(b, tower) > before)
  assert.ok(group[0].hp > 10)
  assert.ok(!group[5].sheltered)
  assert.match(command(b, 0, { type: 'garrison', ids: [group[5].id], id: tower.id })!, /room/)
  assert.ok(command(b, 0, { type: 'order', ids: [group[0].id], order: { type: 'move', to: { x: 900, y: 600 } } }))
  assert.equal(command(b, 0, { type: 'unload', id: tower.id }), undefined)
  assert.equal(inside().length, 0)
  assert.ok(group.every((p) => !p.sheltered && dist(p, tower) >= stats.tower.radius))
  command(b, 0, { type: 'garrison', ids, id: tower.id })
  step(b, 60)
  assert.equal(inside().length, 5)
  tower.hp = 0
  step(b, 2)
  assert.equal(b.pieces.filter((p) => p.kind === 'archer' && !p.sheltered && !p.inside).length, 6)
})

test('infantry ride in a ram and leave where it stands', () => {
  const b = start()
  b.pieces = []
  const ram = spawn(b, 0, 'ram', { x: 500, y: 600 })
  const [sword, bow] = (['sword', 'archer'] as const).map((k, i) => spawn(b, 0, k, { x: 540, y: 560 + i * 80 }))
  command(b, 0, { type: 'garrison', ids: [sword.id, bow.id], id: ram.id })
  step(b, 30)
  assert.equal(sword.inside, ram.id)
  assert.ok(!bow.inside)
  command(b, 0, { type: 'order', ids: [ram.id], order: { type: 'move', to: { x: 900, y: 600 } } })
  step(b, 60)
  command(b, 0, { type: 'unload', id: ram.id })
  assert.ok(dist(sword, ram) < 90 && ram.x > 600)
})

test('stances decide who chases, returns, stands or ignores an enemy, and last through orders', () => {
  const run = (stance: (typeof stances)[number]) => {
    const b = start()
    b.pieces = []
    const p = spawn(b, 0, 'sword', { x: 600, y: 600 })
    const q = spawn(b, 1, 'worker', { x: 740, y: 600 })
    q.hp = 9999
    command(b, 0, { type: 'stance', ids: [p.id], stance })
    command(b, 0, { type: 'order', ids: [p.id], order: { type: 'move', to: { x: 610, y: 600 } } })
    step(b, 5)
    command(b, 1, { type: 'order', ids: [q.id], order: { type: 'move', to: { x: 1300, y: 600 } } })
    step(b, 200)
    return { x: p.x, hurt: q.hp < 9999 }
  }
  assert.ok(run('Aggressive').x > 900)
  assert.ok(Math.abs(run('Defensive').x - 610) < 45)
  assert.ok(Math.abs(run('Hold').x - 610) < 15)
  const passive = run('Passive')
  assert.ok(!passive.hurt && Math.abs(passive.x - 610) < 15)
})

test('a house calls one hero, who gains levels, uses a power and returns with the level', () => {
  const b = start()
  b.pieces = b.pieces.filter((p) => p.kind === 'hall')
  b.factions[0].house = 1
  b.factions[0].age = 1
  Object.assign(b.factions[0].stock, { food: 999, gold: 999 })
  const hall = find(b, 'hall')
  const call = () => command(b, 0, { type: 'train', id: hall.id, kind: 'hero' })
  assert.equal(call(), undefined)
  assert.ok(call())
  step(b, 260)
  const hero = find(b, 'hero')
  assert.ok(call())
  assert.equal(pieceName(b, hero), heroes[1].name)
  Object.assign(hero, { x: 1000, y: 1300 })
  const near = spawn(b, 1, 'knight', { x: 1080, y: 1300 })
  const weak = Array.from({ length: 6 }, (_, i) => spawn(b, 1, 'worker', { x: 1040, y: 1250 + i * 20 }))
  for (const p of weak) p.hp = 5
  const [hp, power] = [maxHp(b, hero), damage(b, hero)]
  assert.ok(command(b, 1, { type: 'power', id: hero.id }))
  assert.equal(command(b, 0, { type: 'power', id: hero.id }), undefined)
  assert.match(command(b, 0, { type: 'power', id: hero.id })!, /Ready/)
  assert.ok(near.hp < stats.knight.hp && near.stunned)
  assert.equal(b.factions[0].valor, 6)
  assert.ok(maxHp(b, hero) > hp && damage(b, hero) > power)
  hero.hp = 0
  step(b)
  assert.equal(call(), undefined)
  step(b, 260)
  assert.equal(find(b, 'hero').hp, hp + 70)
})

test('a hero learns new skills at levels 3 and 5, and each skill rests on its own', () => {
  const b = start()
  b.pieces = b.pieces.filter((p) => p.kind === 'hall')
  b.factions[0].house = 0
  const hero = spawn(b, 0, 'hero', { x: 1000, y: 1300 })
  const friend = spawn(b, 0, 'sword', { x: 1040, y: 1300 })
  const foe = spawn(b, 1, 'knight', { x: 1100, y: 1300 })
  const use = (skill: number) => command(b, 0, { type: 'power', id: hero.id, skill })
  assert.match(use(1)!, /level 3/)
  const before = damage(b, foe, friend)
  b.factions[0].valor = 15
  const weak = spawn(b, 1, 'worker', { x: 1060, y: 1300 })
  weak.hp = 1
  assert.equal(use(0), undefined)
  assert.match(use(1)!, /level 3/)
  b.factions[0].valor = 16
  assert.equal(use(1), undefined)
  assert.ok(damage(b, foe, friend) <= Math.ceil(before / 2))
  assert.match(use(2)!, /level 5/)
  b.factions[0].valor = 55
  assert.equal(use(2), undefined)
  assert.match(use(2)!, /Ready/)
  assert.ok(foe.stunned && weak.hp <= 0)
  assert.deepEqual(
    hero.rest!.map((t) => t - b.tick),
    [400, 600, 1200],
  )
})

test('a short hero effect does not cut a longer one', () => {
  const b = start()
  b.factions[0].house = 6
  b.factions[0].valor = 55
  const hero = spawn(b, 0, 'hero', { x: 1000, y: 1300 })
  const friend = spawn(b, 0, 'sword', { x: 1040, y: 1300 })
  assert.equal(command(b, 0, { type: 'power', id: hero.id, skill: 1 }), undefined)
  const until = friend.warded!
  assert.equal(command(b, 0, { type: 'power', id: hero.id, skill: 0 }), undefined)
  assert.equal(friend.warded, until)
})

test('Town Halls resist early raids and weaken after the planned match length', () => {
  let last = 0
  for (const size of [2, 4, 8, 16]) {
    const b = newMatch({
      map: 0,
      seed: 1,
      difficulty: 'Duel',
      players: multiplayer(Array(size).fill(0)).options.players,
    })
    const at = (part: number) => siegePace({ options: b.options, tick: plannedMinutes(b) * 600 * part })
    assert.ok(plannedMinutes(b) > last)
    last = plannedMinutes(b)
    assert.deepEqual([at(0), at(1), at(3)], [0.1, 1, 4])
    assert.deepEqual(
      [0.79, 0.81].map((t) => sunspireReady({ options: b.options, tick: plannedMinutes(b) * 600 * t })),
      [false, true],
    )
  }
  // Campaign battles have no seed and keep their own pace.
  assert.equal(siegePace({ options: campaign(0).options, tick: 90000 }), 1)
})

test('every map has mirrored camps on dry ground away from towns, and the campaign and duels have none', () => {
  assert.ok(![start(), campaign(0)].some((b) => b.pieces.some((p) => p.side === neutral)))
  for (const size of [2, 4, 8])
    for (let map = 0; map < 3; map++)
      for (const start of ['Town', 'Imperial'] as const) {
        const b = multiplayer(Array(size).fill(0), map, start)
        const leaders = b.pieces.filter((p) => p.item !== undefined)
        assert.equal(leaders.filter((p) => p.kind === 'bandit').length, size)
        assert.equal(leaders.filter((p) => p.kind === 'dragon').length, 1)
        for (const p of b.pieces.filter((p) => p.side === neutral)) {
          assert.ok(!water(p, b) && b.pieces.every((q) => q.side === neutral || dist(p, q) > 200))
          const twin = (q: { x: number; y: number }) => dist(q, { x: W - p.x, y: worldHeight(b) - p.y }) < 110
          assert.ok(p.kind === 'dragon' || b.pieces.some((q) => q.kind === p.kind && twin(q)))
        }
      }
})

test('creatures fight intruders near their camp, return, recover and never count as a commander', () => {
  const b = multiplayer([0, 0])
  b.pieces = b.pieces.filter((p) => p.kind === 'hall')
  const wolf = spawn(b, neutral, 'wolf', { x: 900, y: 900 })
  wolf.stance = 'Defensive'
  const house = spawn(b, 0, 'house', { x: 980, y: 900 })
  const scout = spawn(b, 0, 'scout', { x: 1040, y: 900 })
  scout.stance = 'Passive'
  step(b, 40)
  assert.ok(scout.hp < stats.scout.hp)
  command(b, 0, { type: 'order', ids: [scout.id], order: { type: 'move', to: { x: 1500, y: 900 } } })
  wolf.hp = 30
  step(b, 120)
  assert.ok(dist(wolf, { x: 900, y: 900 }) < 31 && wolf.hp > 30)
  assert.equal(house.hp, stats.house.hp)
  const archer = spawn(b, 0, 'archer', { x: 1125, y: 900 })
  command(b, 0, { type: 'order', ids: [archer.id], order: { type: 'target', id: wolf.id } })
  step(b, 60)
  assert.ok(archer.hp < stats.archer.hp)
  wolf.hp = 1
  spawn(b, 0, 'sword', { x: wolf.x + 20, y: wolf.y })
  step(b, 20)
  assert.ok(!b.pieces.includes(wolf))
  assert.equal(b.factions[0].kills, 0)
  assert.equal(b.winner, undefined)
})

test('a hero gains experience and up to six items from camps, the same after a JSON copy', () => {
  const b = multiplayer([0, 0])
  b.pieces = b.pieces.filter((p) => p.kind === 'hall')
  const hero = spawn(b, 0, 'hero', { x: 900, y: 900 })
  const [hp, power, pace] = [maxHp(b, hero), damage(b, hero), speed(b, hero)]
  const troll = spawn(b, neutral, 'troll', { x: 930, y: 900 })
  Object.assign(troll, { item: 4, hp: 60, stance: 'Defensive' })
  const dragon = spawn(b, neutral, 'dragon', { x: 1050, y: 1000 })
  Object.assign(dragon, { hp: 40, stance: 'Defensive' })
  const copy: Battle = JSON.parse(JSON.stringify(b))
  step(b, 200)
  for (let i = 0; i < 200; i++) step(Object.assign(copy, JSON.parse(JSON.stringify(copy))))
  assert.deepEqual(JSON.parse(JSON.stringify(copy)), JSON.parse(JSON.stringify(b)))
  assert.equal(b.factions[0].valor, 16)
  assert.deepEqual(b.factions[0].items, [4])
  assert.equal(maxHp(b, hero), hp + 2 * 70 + 140)
  b.items = [0, 1, 7, 2, 3, 5].map((item) => ({ x: hero.x, y: hero.y, item }))
  step(b, 5)
  assert.deepEqual(b.factions[0].items, [4, 0, 1, 7, 2, 3])
  assert.equal(b.items.length, 1)
  assert.ok(damage(b, hero) >= power + 18 && speed(b, hero) > pace)
  hero.hp = 0
  step(b)
  assert.equal(b.factions[0].items!.length, 6)
})

test('a hero buys, uses and drops items, and a portal takes the group home', () => {
  const b = multiplayer([0, 0])
  b.pieces = b.pieces.filter((p) => p.kind === 'hall')
  const f = b.factions[0]
  f.stock.gold = 1000
  const at = { x: 900, y: 900 }
  const hero = spawn(b, 0, 'hero', at)
  const act = (slot: number, action: 'use' | 'drop') => command(b, 0, { type: 'item', id: hero.id, slot, action })
  const buy = (name: string) =>
    command(b, 0, { type: 'buy', id: hero.id, item: items.findIndex((i) => i.name === name) })
  assert.match(buy('Healing Potion')!, /market/)
  spawn(b, 0, 'market', { x: 900, y: 700 })
  assert.match(buy('Crown of Ages')!, /not for sale/)
  for (const name of ['Healing Potion', 'Portal Stone', 'Wolf Fang']) assert.equal(buy(name), undefined)
  assert.equal(f.stock.gold, 1000 - 60 - 130 - 120)
  hero.hp = 50
  assert.equal(act(0, 'use'), undefined)
  assert.equal(hero.hp, 300)
  assert.match(act(1, 'use')!, /always works/)
  assert.equal(act(1, 'drop'), undefined)
  assert.equal(b.items!.length, 1)
  step(b, 5)
  assert.equal(f.items!.length, 1)
  const [near, far] = [spawn(b, 0, 'sword', { x: 960, y: 900 }), spawn(b, 0, 'sword', { x: 1400, y: 900 })]
  assert.equal(act(0, 'use'), undefined)
  const hall = b.pieces.find((p) => p.kind === 'hall' && p.side === 0)!
  assert.ok([hero, near].every((p) => dist(p, hall) < 300) && dist(far, hall) > 300)
  assert.match(act(0, 'use')!, /empty/)
  assert.match(command(b, 1, { type: 'item', id: hero.id, slot: 0, action: 'drop' })!, /Select/)
})

test('a hero gains no health from dropping an item and taking it again', () => {
  const b = multiplayer([0, 0])
  b.pieces = b.pieces.filter((p) => p.kind === 'hall')
  const hero = spawn(b, 0, 'hero', { x: 900, y: 900 })
  const item = items.findIndex((i) => i.hp)
  b.items = [{ x: 900, y: 900, item }]
  step(b)
  hero.hp = 200
  assert.equal(command(b, 0, { type: 'item', id: hero.id, slot: 0, action: 'drop' }), undefined)
  assert.ok(hero.hp < 200)
  b.items = [{ x: hero.x, y: hero.y, item }]
  step(b)
  assert.deepEqual(b.factions[0].items, [item])
  assert.ok(Math.abs(hero.hp - 200) < 1)
})

test('a stunned hero cannot use a skill, and an early hall resists skills', () => {
  const b = newMatch({ map: 0, seed: 1, difficulty: 'Duel' })
  const hall = find(b, 'hall', 1)
  b.factions[0].house = heroes.findIndex((h) => h.skills[0].harm)
  const hero = spawn(b, 0, 'hero', { x: hall.x + 60, y: hall.y })
  const cast = () => command(b, 0, { type: 'power', id: hero.id, skill: 0 })
  hero.stunned = b.tick + 10
  assert.match(cast()!, /cannot act/)
  hero.stunned = undefined
  const before = hall.hp
  assert.equal(cast(), undefined)
  assert.ok(hall.hp < before && before - hall.hp <= Math.ceil(heroes[b.factions[0].house].skills[0].harm! * 0.1))
})

test('a shrine pays its own resource in a match against the computer', () => {
  const b = start()
  b.pieces = b.pieces.filter((p) => p.kind === 'hall')
  const s = b.shrines![0]
  s.key = 'wood'
  spawn(b, 0, 'pike', s)
  const { wood, gold } = b.factions[0].stock
  step(b, 80)
  assert.ok(b.factions[0].stock.wood > wood)
  assert.equal(b.factions[0].stock.gold, gold)
})

test('a portal never puts the army in water or rock', () => {
  const portal = items.findIndex((i) => i.home)
  for (const layout of layouts.keys()) {
    const b = newMatch({ map: 0, seed: 2, layout, difficulty: 'Duel' })
    const hall = find(b, 'hall')
    const hero = spawn(b, 0, 'hero', { x: hall.x + 200, y: hall.y })
    // Move the hall to the north of closed ground.
    for (let i = 0; i < 4000; i++) {
      const at = { x: (i % 60) * 60 + 100, y: Math.floor(i / 60) * 60 + 100 }
      if (at.y > worldHeight(b) - 300) break
      if (water(at, b) || !water({ x: at.x, y: at.y + 170 }, b)) continue
      Object.assign(hall, at)
      break
    }
    b.factions[0].items = [portal]
    assert.equal(command(b, 0, { type: 'item', id: hero.id, slot: 0, action: 'use' }), undefined)
    assert.ok(!water(hero, b), 'layout ' + layout)
  }
})

test('troops find the way around a wall at the bottom edge of the map', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({ name: 'P', team: (i % 2) + 1, house: 0 }))
  const b = newMatch({ map: 0, seed: 1, difficulty: 'Duel', players })
  const H = worldHeight(b)
  assert.ok(H % 30, 'The last row of the path grid is not complete')
  b.pieces = b.pieces.filter((p) => p.kind === 'hall')
  for (const d of deposits(b)) b.taken[d.id] = d.amount
  const p = spawn(b, 0, 'sword', { x: 500, y: H - 200 })
  // A pocket: a unit that only slides along the wall stays inside.
  for (let y = H - 20; y > H - 400; y -= 40) spawn(b, 0, 'wall', { x: 650, y })
  for (let x = 650; x > 380; x -= 40) spawn(b, 0, 'wall', { x, y: H - 400 })
  command(b, 0, { type: 'order', ids: [p.id], order: { type: 'move', to: { x: 1100, y: H - 10 } } })
  step(b, 400)
  assert.ok(dist(p, { x: 1100, y: H - 20 }) < 30)
})

test('random land has camps of every strength, and weak camps lie closer to the towns', () => {
  for (let seed = 0; seed < 4; seed++) {
    const players = [1, 2].map((team) => ({ name: 'Player', team, house: 0 }))
    const b = newMatch({ map: seed, seed, size: 1, difficulty: 'Duel', players })
    const gap = (tier: number) => {
      const list = b.camps!.filter((c) => packs[c.pack].tier === tier)
      assert.ok(list.length, 'tier ' + tier)
      for (const c of list) assert.equal(items[c.item].tier, tier)
      return list.reduce((n, c) => n + Math.min(dist(c, home(0, b)), dist(c, home(1, b))), 0) / list.length
    }
    const [easy, medium, hard] = [gap(0), gap(1), gap(2)]
    gap(3)
    assert.ok(easy < medium && easy < hard)
  }
})

test('computers clear camps near their town, take the item and still attack', () => {
  const b = createBattle({ map: 0, difficulty: 'Standard' })
  step(b, 4000)
  assert.ok(b.factions[1].items?.length)
  assert.ok(b.factions[1].raid)
})

function multiplayer(teams: number[], map = 0, start: (typeof starts)[number] = 'Town') {
  return createBattle({
    map,
    start,
    difficulty: 'Duel',
    players: teams.map((team, i) => ({ team, house: i % 3, name: 'Player ' + i })),
  })
}

test('all 84 multiplayer starts put towns on dry land with room for every settlement', () => {
  for (let size = 2; size <= 8; size++) {
    for (let map = 0; map < 3; map++)
      for (const start of starts) {
        const players = Array.from({ length: size }, (_, i) => ({ name: String(i), house: i % 7, team: 0 }))
        const b = newMatch({ players, map, start, difficulty: 'Duel', seed: map + size })
        const label = [size, map, start].join(' ')
        const buildings = b.pieces.filter((p) => !isTroop(p.kind))
        assert.equal(new Set(buildings.filter((p) => p.kind === 'hall').map((p) => p.side)).size, size, label)
        for (const p of b.pieces) {
          const r = stats[p.kind].radius
          assert.ok(
            p.x >= r && p.y >= r && p.x <= worldWidth(b) - r && p.y <= worldHeight(b) - r && !water(p, b),
            label + ' ' + p.kind,
          )
          if (!isTroop(p.kind))
            for (const q of buildings)
              if (q !== p)
                assert.ok(dist(p, q) >= r + stats[q.kind].radius + 38, label + ' ' + p.kind + ' ' + q.kind)
        }
        step(b, 2)
        assert.ok(!b.reports?.some((e) => e.type === 'attack'), label)
      }
  }
})

test('allies share exploration and supplies but retain control over their own units', () => {
  const b = multiplayer([1, 2, 1, 2, 1, 2, 1, 2])
  const ally = find(b, 'hall', 6)
  assert.ok(visible(b, 0, ally))
  assert.ok(!visible(b, 1, ally))
  assert.deepEqual(b.factions[0].known, b.factions[6].known)
  assert.ok(command(b, 0, { type: 'train', id: ally.id, kind: 'worker' }))
  assert.ok(command(b, 0, { type: 'order', ids: [find(b, 'sword').id], order: { type: 'target', id: ally.id } }))
  const gift = { type: 'aid', recipient: 6, key: 'gold' } as const
  assert.ok(command(b, 0, { ...gift, recipient: 7 }))
  assert.equal(command(b, 0, gift), undefined)
  assert.ok(command(b, 0, gift))
  assert.equal(b.factions[0].stock.gold, 60)
  assert.equal(b.factions[6].stock.gold, 260)
  assert.equal(command(b, 0, { type: 'signal', to: { x: 2000, y: 4200 } }), undefined)
  assert.equal(b.reports?.at(-1)?.type, 'signal')
  assert.ok(command(b, 0, { type: 'signal', to: { x: 2000, y: 5000 } }))
})

test('a scouted building stays as last seen until its place is seen again', () => {
  const b = multiplayer([1, 2, 1])
  b.pieces = []
  const scout = spawn(b, 2, 'scout', { x: 600, y: 600 })
  const tower = spawn(b, 1, 'tower', { x: 700, y: 600 })
  const soldier = spawn(b, 1, 'sword', { x: 700, y: 700 })
  const memory: Sightings = new Map()
  const look = () =>
    remember(
      b,
      0,
      b.pieces.filter((p) => visible(b, 0, p)),
      memory,
    )
  look()
  assert.deepEqual([...memory.keys()], [tower.id])
  assert.ok(!memory.has(soldier.id))
  scout.x = 2500
  const hp = tower.hp
  tower.hp = 5
  b.factions[1].age = 3
  look()
  assert.equal(memory.get(tower.id)!.piece.hp, hp)
  assert.equal(memory.get(tower.id)!.faction.age, 0)
  b.pieces = b.pieces.filter((p) => p !== tower)
  look()
  assert.ok(memory.has(tower.id))
  scout.x = 600
  look()
  assert.equal(memory.size, 0)
})

test('an alliance can occupy a shrine together and splits its income', () => {
  const b = multiplayer([1, 2, 1, 2], 1, 'Frontier')
  b.pieces = b.pieces.filter((p) => p.kind !== 'worker')
  const shrine = b.shrines![0]
  for (const side of [0, 2]) Object.assign(find(b, 'scout', side), { x: shrine.x + side * 20, y: shrine.y })
  step(b, 60)
  assert.equal(shrineOwner(shrine), 0)
  const gold = b.factions.map((f) => f.stock.gold)
  step(b, 10)
  for (const [i, f] of b.factions.entries()) assert.ok(Math.abs(f.stock.gold - gold[i] - (i % 2 ? 0 : 1)) < 0.001)
})

test('surrender eliminates only one commander and solo players remain opponents', () => {
  const b = multiplayer([0, 0, 1, 1])
  assert.equal(allied(b, 0, 1), false)
  for (const i of [2, 0]) {
    assert.equal(command(b, i, { type: 'resign' }), undefined)
    assert.equal(b.winner, undefined)
    assert.ok(b.pieces.every((p) => p.side !== i))
    assert.ok(command(b, i, { type: 'bell' }))
  }
  command(b, 1, { type: 'resign' })
  assert.equal(b.winner, 3)
})

test('a woodcutting party spreads over trees and fells each tree only once', () => {
  const b = start()
  const crew = b.pieces.filter((p) => p.kind === 'worker' && p.side === 0)
  const tree = deposits(b).find((d) => d.key === 'wood')!
  b.pieces = crew
  const ids = crew.map((p) => p.id)
  command(b, 0, { type: 'order', ids, order: { type: 'target', id: tree.id } })
  const jobs = crew.map((p) => (p.order?.type === 'target' ? p.order.id : 0))
  assert.equal(jobs[0], tree.id)
  assert.equal(new Set(jobs).size, 3)
  for (const [i, w] of crew.entries()) {
    const d = deposits(b)[-jobs[i] - 1]
    w.x = d.x + (i % 2 ? 14 : -14)
    w.y = d.y
  }
  step(b, 10)
  assert.equal(b.traces?.filter((t) => t.type === 'timber' && t.node === tree.id).length, 1)
  assert.equal(b.taken[tree.id], undefined)
  step(b, 7)
  assert.ok((b.taken[tree.id] ?? 0) > 0)
  assert.equal(b.factions[0].stock.wood, 320)
})

test('builders return to the original gathering target and honor queued instructions instead', () => {
  for (const queued of [true, false]) {
    const b = start()
    const p = find(b, 'worker')
    const job = p.order
    const to = { x: 975, y: 2175 }
    const ids = [p.id]
    assert.equal(command(b, 0, { type: 'build', kind: 'house', to, ids }), undefined)
    if (queued)
      command(b, 0, { type: 'order', ids, append: true, order: { type: 'move', to: { x: 1180, y: 2180 } } })
    step(b, 100)
    assert.ok(b.pieces.find((q) => q.x === to.x && q.y === to.y && q.progress === 1))
    if (queued) assert.notDeepEqual(p.order, job)
    else assert.deepEqual(p.order, job)
    assert.equal(p.resume, undefined)
  }
})

test('a farmer harvests measured loads, delivers the last partial basket and stops at a fallow field', () => {
  const b = start()
  const q = find(b, 'farm')
  const p = find(b, 'worker')
  b.pieces = [q, p]
  spawn(b, 0, 'mill', { x: q.x - 152, y: q.y })
  q.crop = 26
  q.autoSeed = false
  p.x = q.x + 24
  p.y = q.y + 25
  const before = b.factions[0].stock.food
  command(b, 0, { type: 'order', ids: [p.id], order: { type: 'target', id: q.id } })
  step(b, 10)
  assert.ok(p.cargo?.amount)
  assert.equal(b.factions[0].stock.food, before)
  step(b, 145)
  assert.equal(q.crop, 0)
  assert.equal(p.cargo, undefined)
  assert.equal(b.factions[0].stock.food, before + 26)
})

test('moving cancels an archer draw, but after release an arrow flies independently', () => {
  const b = start()
  b.pieces = []
  const p = spawn(b, 0, 'archer', { x: 680, y: 630 })
  const q = spawn(b, 1, 'worker', { x: 880, y: 630 })
  const ids = [p.id]
  step(b, 2)
  assert.ok(p.windup)
  const move = { type: 'order', ids, order: { type: 'move', to: { x: 600, y: 630 } } } as const
  command(b, 0, move)
  step(b, 4)
  assert.equal(p.windup, undefined)
  assert.equal(b.shots?.length ?? 0, 0)
  command(b, 0, { type: 'order', ids, order: { type: 'target', id: q.id } })
  step(b, 4)
  assert.equal(b.shots?.length, 1)
  command(b, 0, move)
  step(b, 5)
  assert.equal(q.hp, stats.worker.hp - stats.archer.power)
})

test('a melee swing can miss when its target steps out of reach', () => {
  const b = start()
  b.pieces = []
  const sword = spawn(b, 0, 'sword', { x: 700, y: 800 })
  const runner = spawn(b, 1, 'scout', { x: 735, y: 800 })
  command(b, 1, { type: 'order', ids: [runner.id], order: { type: 'move', to: { x: 1200, y: 800 } } })
  step(b)
  assert.ok(sword.windup)
  step(b, 3)
  assert.equal(runner.hp, stats.scout.hp)
  assert.equal(sword.fired, undefined)
})

test('a straight charge hits harder once and braced pikes deny the bonus', () => {
  for (const braced of [true, false]) {
    const b = start()
    b.pieces = []
    const rider = spawn(b, 0, 'knight', { x: 680, y: 700 })
    const target = spawn(b, 1, braced ? 'pike' : 'worker', { x: 860, y: 700 })
    command(b, 1, { type: 'stance', stance: 'Hold', ids: [target.id] })
    step(b, 14)
    assert.equal(target.hp, stats[target.kind].hp - (braced ? 20 : 30))
    assert.equal(Boolean(rider.charged), !braced)
    assert.equal(damage(b, rider, target), 20)
  }
})

test('an escort follows an allied worker, intercepts a threat, and returns without switching targets', () => {
  const b = multiplayer([1, 1, 2])
  b.pieces = []
  const guard = spawn(b, 0, 'sword', { x: 400, y: 500 })
  const worker = spawn(b, 1, 'worker', { x: 700, y: 500 })
  const order = { type: 'target', id: worker.id } as const
  assert.equal(command(b, 0, { type: 'order', ids: [guard.id], order }), undefined)
  step(b, 36)
  assert.ok(dist(guard, worker) < 85)
  const enemy = spawn(b, 2, 'worker', { x: 550, y: 500 })
  enemy.hp = 1
  step(b, 25)
  assert.ok(!b.pieces.includes(enemy))
  assert.ok(dist(guard, worker) < 85)
  assert.deepEqual(guard.order, order)
  assert.equal(worker.hp, stats.worker.hp)
  command(b, 0, { type: 'order', ids: [guard.id] })
  assert.equal(guard.order, undefined)
})

test('a battle continued from its JSON snapshot matches the original, as online clients assume', () => {
  const b = createBattle({ map: 0, start: 'Imperial', difficulty: 'Duel' })
  const monument = spawn(b, 0, 'monument', { x: 300, y: 700 })
  monument.progress = 1
  for (const side of [0, 1]) {
    const units = b.pieces.filter((p) => p.side === side && isMilitary(p.kind))
    const to = { x: 700, y: 700 }
    // Skip the long walk to the front.
    for (const p of units) Object.assign(p, { x: to.x + (side ? 260 : -260) + (p.x % 90), y: 600 + (p.y % 200) })
    const ids = units.map((p) => p.id)
    assert.equal(command(b, side, { type: 'order', ids, order: { type: 'march', to } }), undefined)
  }
  const seen = new Set<string>()
  let copy: Battle = structuredClone(b)
  for (let i = 0; i < 400 && b.winner === undefined; i++) {
    copy = JSON.parse(JSON.stringify(copy))
    if (i === 100) {
      const ids = b.pieces.filter((p) => p.cargo).map((p) => p.id)
      const side = b.pieces.find((p) => p.cargo)!.side
      for (const each of [b, copy]) assert.equal(command(each, side, { type: 'deliver', ids }), undefined)
    }
    step(copy)
    step(b)
    for (const p of b.pieces)
      for (const key of ['windup', 'runUp', 'delivery', 'triumph'] as const) if (p[key]) seen.add(key)
    assert.deepEqual(JSON.parse(JSON.stringify(copy)), JSON.parse(JSON.stringify(b)), 'tick ' + b.tick)
  }
  assert.equal(seen.size, 4, [...seen].join())
})

test('motion on the screen is the same at each frame rate and forgets lost pieces', () => {
  const run = (hz: number) => {
    const b = start()
    const p = spawn(b, 0, 'sword', { x: 900, y: 1200 })
    p.order = { type: 'move', to: { x: 1100, y: 1200 } }
    const poses = new Map<number, Pose>()
    for (let i = 0; i <= hz * 2; i++) {
      const tick = (i * 10) / hz
      while (b.tick < Math.floor(tick + 1e-6)) step(b)
      poses.set(p.id, glide(poses.get(p.id), b, p, tick))
    }
    return { b, p, poses, pose: poses.get(p.id)! }
  }
  const slow = run(30),
    fast = run(120)
  assert.ok(slow.pose.pace > 0.8 && slow.pose.turn === 1)
  for (const key of ['x', 'walk', 'pace'] as const) assert.ok(Math.abs(slow.pose[key] - fast.pose[key]) < 1, key)

  const { b, p, poses } = fast
  b.pieces = b.pieces.filter((q) => q !== p)
  b.traces = [{ type: 'fallen', x: p.x, y: p.y, tick: b.tick, size: 50 }]
  mourn(b, poses)
  assert.equal(poses.get(p.id)?.fell, b.tick)
  b.tick += 8
  mourn(b, poses)
  assert.equal(poses.size, 0)
})

// A wall with an opening at the south end, and arms that make a pocket on the east side.
function pocket() {
  const b = start()
  b.pieces = []
  for (let i = -5; i < 7; i++) if (i !== 4) spawn(b, 0, 'wall', { x: 1030, y: 1500 + i * 69 })
  for (let i = 1; i < 4; i++) for (const y of [1293, 1707]) spawn(b, 0, 'wall', { x: 1030 + i * 69, y })
  return b
}

test('units find the way out of a pocket, also when each tick starts from a JSON copy', () => {
  const b = pocket()
  const units = Array.from({ length: 6 }, (_, i) => spawn(b, 0, 'sword', { x: 1150 + i * 30, y: 1500 }))
  const foe = spawn(b, 1, 'sword', { x: 760, y: 1500 })
  foe.hp = 1e6
  const ids = units.map((p) => p.id)
  command(b, 0, { type: 'order', ids, order: { type: 'move', to: { x: 760, y: 1650 } } })
  let copy: Battle = structuredClone(b)
  for (let i = 0; i < 260; i++) {
    copy = JSON.parse(JSON.stringify(copy))
    if (i === 60)
      for (const each of [b, copy]) command(each, 0, { type: 'order', ids, order: { type: 'target', id: foe.id } })
    step(copy)
    step(b)
    assert.deepEqual(JSON.parse(JSON.stringify(copy)), JSON.parse(JSON.stringify(b)), 'tick ' + b.tick)
  }
  for (const p of units) assert.ok(dist(p, foe) < 90)
})

test('a move into a closed ring stops at the wall, and an attack breaks through', () => {
  const b = start()
  b.pieces = []
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6
    spawn(b, 1, 'wall', { x: 900 + 133 * Math.cos(angle), y: 900 + 133 * Math.sin(angle) }).hp = 20
  }
  const target = spawn(b, 1, 'worker', { x: 900, y: 900 })
  const p = spawn(b, 0, 'sword', { x: 400, y: 900 })
  spawn(b, 0, 'beacon', { x: 500, y: 700 })
  command(b, 0, { type: 'order', ids: [p.id], order: { type: 'move', to: target } })
  step(b, 120)
  assert.equal(p.order, undefined)
  assert.equal(target.hp, stats.worker.hp)
  command(b, 0, { type: 'order', ids: [p.id], order: { type: 'target', id: target.id } })
  step(b, 200)
  assert.ok(!b.pieces.includes(target))
})

test('a group faces its direction of travel with melee in front, and arrives together', () => {
  const b = start()
  b.pieces = []
  const kinds = ['medic', 'archer', 'sword', 'ram', 'knight', 'archer', 'sword', 'pike', 'medic'] as const
  const units = kinds.map((kind, i) =>
    spawn(b, 0, kind, { x: 400 + (i % 3) * 39, y: 1500 + Math.floor(i / 3) * 39 }),
  )
  const to = { x: 439, y: 939 }
  command(b, 0, { type: 'order', ids: units.map((p) => p.id), order: { type: 'move', to } })
  step(b, 20)
  const [medic, archer, sword, , knight] = units
  assert.ok(Math.abs(knight.y - sword.y) < 45, 'the knight keeps the pace of the group')
  step(b, 100)
  assert.ok(units.every((p) => !p.order && dist(p, to) < 75))
  assert.ok(sword.y < archer.y - 20 && archer.y < medic.y - 20)
  // Alone, the knight uses its own speed.
  command(b, 0, { type: 'order', ids: [knight.id], order: { type: 'move', to: { x: 439, y: 1500 } } })
  assert.ok(knight.order && !('march' in knight.order && knight.order.march))
})

test('an order during a windup starts on the next tick', () => {
  const b = start()
  b.pieces = []
  const p = spawn(b, 0, 'sword', { x: 500, y: 500 })
  spawn(b, 1, 'worker', { x: 530, y: 500 })
  step(b)
  assert.ok(p.windup)
  command(b, 0, { type: 'order', ids: [p.id], order: { type: 'move', to: { x: 300, y: 500 } } })
  step(b)
  assert.ok(p.x < 500)
})

test('a selection box takes a unit when it touches the body, not only the feet', () => {
  const p = spawn(start(), 0, 'sword', { x: 1000, y: 1000 })
  const box = (left: number, top: number, right: number, bottom: number) =>
    touches(p, p, { x: right, y: bottom }, { x: left, y: top })
  assert.ok(box(950, 940, 1050, 975))
  assert.ok(box(1008, 950, 1100, 1010))
  assert.ok(!box(1030, 950, 1100, 1010))
  assert.ok(!box(950, 1020, 1050, 1100))
  assert.ok(!box(950, 850, 1050, 900))
})

test('a click on a unit selects it, also in front of a building', () => {
  const b = start()
  const hall = find(b, 'hall')
  const p = spawn(b, 0, 'worker', { x: hall.x + 20, y: hall.y + 20 })
  const field = Object.assign(Object.create(Field.prototype), {
    things: [hall, p],
    battle: b,
    zoom: 1,
    pos: new Map(),
  }) as Field
  const at = { x: p.x + 9, y: p.y - 40 }
  assert.equal(field.pick(at, (q) => q === p)?.id, p.id)
  assert.equal(field.pick({ x: hall.x - 40, y: hall.y - 60 }, (q) => q === p)?.id, hall.id)
})

test('unload during the town bell lets the villagers out and back to work', () => {
  const b = start()
  const hall = find(b, 'hall')
  const workers = b.pieces.filter((p) => p.side === 0 && p.kind === 'worker')
  const jobs = workers.map((p) => p.order && { ...p.order })
  command(b, 0, { type: 'bell' })
  step(b, 200)
  assert.ok(workers.every((p) => p.inside === hall.id))
  assert.equal(command(b, 0, { type: 'unload', id: hall.id }), undefined)
  step(b, 20)
  assert.ok(!b.factions[0].alarm && workers.every((p) => !p.sheltered && !p.inside))
  assert.deepEqual(
    workers.map((p) => p.order?.type),
    jobs.map((o) => o?.type),
  )
})

test('sixteen commanders each get their own dry town, and an army can cross the river between them', () => {
  for (const [map] of maps.entries()) {
    const players = Array.from({ length: 16 }, (_, i) => ({ name: 'P' + i, team: i < 12 ? 1 : 2, house: i % 7 }))
    const b = newMatch({ map, seed: map + 4, difficulty: 'Duel', players })
    const towns = players.map((_, i) => home(i, b))
    towns.forEach((t, i) => {
      assert.ok(!water(t, b))
      assert.ok(towns.every((o, j) => i === j || dist(t, o) > 900))
    })
    // The longest way along a bank to a bridge stays short enough for an attack.
    const ways = crossings(b)
    assert.ok(towns.every((t) => Math.min(...ways.map((y) => Math.abs(y - t.y))) < 2700))
    const west = towns.findIndex((t) => t.x < worldWidth(b) / 2)
    const east = towns.findIndex((t) => t.x > worldWidth(b) / 2 && Math.abs(t.y - towns[west].y) < 1500)
    const p = spawn(b, west, 'knight', { x: towns[west].x + 200, y: towns[west].y })
    command(b, west, { type: 'order', ids: [p.id], order: { type: 'move', to: towns[east] } })
    b.pieces = b.pieces.filter((q) => (q.side === west && (q === p || q.kind === 'hall')) || q.kind === 'hall')
    step(b, 900)
    assert.ok(dist(p, towns[east]) < 200, maps[map] + ' ' + Math.round(dist(p, towns[east])))
  }
})

test('an order into the river goes to the nearest bank, and a waiting unit defends itself', () => {
  const b = start()
  const p = spawn(b, 0, 'sword', { x: 1300, y: 1660 })
  const wet = { x: river(1660, b) - 20, y: 1660 }
  assert.equal(command(b, 0, { type: 'order', ids: [p.id], order: { type: 'move', to: wet } }), undefined)
  const { order } = p
  assert.ok(order?.type === 'move' && !water(order.to, b) && order.to.x < wet.x)
  p.order = { type: 'move', to: { x: p.x, y: p.y }, march: { pace: 10, ticks: 500 } }
  const foe = spawn(b, 1, 'sword', { x: p.x + 40, y: p.y })
  step(b, 20)
  assert.ok(foe.hp < stats.sword.hp)
})

test('creatures return to a fallen camp unless a commander is near, and their fall pays gold', () => {
  const players = [1, 2].map((team) => ({ name: 'Player', team, house: 0 }))
  const b = newMatch({ map: 0, seed: 5, size: 3, start: 'Frontier', difficulty: 'Duel', players })
  assert.ok(b.camps!.length > 60 && b.shrines!.length > 10)
  const wild = (i: number) => b.pieces.filter((p) => p.camp === i)
  const [near, far] = [0, 2]
  const guard = spawn(b, 0, 'knight', { x: b.camps![near].x + 90, y: b.camps![near].y })
  guard.stance = 'Passive'
  const prey = wild(near)[0]
  prey.hp = 1
  const gold = b.factions[0].stock.gold
  command(b, 0, { type: 'order', ids: [guard.id], order: { type: 'target', id: prey.id } })
  step(b, 40)
  assert.ok(b.factions[0].stock.gold > gold)
  b.pieces = b.pieces.filter((p) => p.camp !== near && p.camp !== far)
  guard.hp = 1e6
  const loaded = JSON.parse(JSON.stringify(b)) as typeof b
  step(loaded, 3100)
  assert.equal(loaded.pieces.filter((p) => p.camp === near).length, 0)
  assert.equal(loaded.pieces.filter((p) => p.camp === far).length, 3)
})

test('house Enzo has its own picture and every unit has a voice', async () => {
  const units = troops.filter((k) => !(k in creatures))
  const shared = ['wall', 'farm', 'warden', 'breaker', 'rider', 'ranger', 'lancer', 'sentinel']
  const cells = new Set<string>()
  for (const kind of [...units, ...buildings]) {
    if (shared.includes(kind)) continue
    const { sheet, index } = artFor(kind, 2, { house: 6, research: [] })
    assert.ok(existsSync(`public/art/${sheet}.webp`), sheet)
    // Only Enzo can train a nurse, so that picture needs no second version.
    if (kind !== 'nurse') assert.notDeepEqual({ sheet, index }, artFor(kind, 2, { house: 0, research: [] }), kind)
    assert.ok(!cells.has(sheet + index), kind)
    cells.add(sheet + index)
  }
  for (const kind of units)
    for (let house = 0; house < 7; house++)
      for (const moment of ['select', 'move', 'attack'] as const)
        for (let i = 1; i <= lines(voiceOf(kind, house), moment); i++) {
          const file = `public/voice/${voiceOf(kind, house)}/${moment}${i}.mp3`
          assert.ok(existsSync(file), file)
        }
  for (const line of announcements) assert.ok(existsSync(`public/voice/herald/${line}.mp3`), line)
  const effects = [{ harm: 1 }, { stun: 1 }, { heal: 1 }, { ward: 1 }, { inspire: 1 }].map(effectSound)
  for (const name of [...Object.values(placeSound), ...Object.keys(creatures), ...effects])
    assert.ok(existsSync(`public/sound/fx/${name}.mp3`), name)
})

test('every layout is equal for both banks, joins all towns and lets troops walk between them', () => {
  for (let layout = 1; layout < layouts.length; layout++) {
    const b = newMatch({
      map: layout % maps.length,
      layout,
      seed: 40 + layout,
      size: 0,
      start: 'Frontier',
      difficulty: 'Duel',
    })
    const tiles = ground(b)!
    const W = worldWidth(b),
      H = worldHeight(b),
      rng = random(layout)
    for (let i = 0; i < 400; i++) {
      const p = { x: rng() * W, y: rng() * H }
      assert.equal(water(p, b), water({ x: W - p.x, y: H - p.y }, b), layouts[layout].name)
    }
    assert.ok(deposits(b).every((d) => !water(d, b)))
    const goal = home(1, b)
    let at: Point = home(0, b),
      length = 0
    for (let i = 0; i < 400 && dist(at, goal) > 1; i++) {
      const next = tiles.step(at, goal)
      length += dist(at, next)
      at = next
    }
    assert.ok(dist(at, goal) <= 1, layouts[layout].name + ' has no way')
    assert.ok(length < 4 * dist(home(0, b), goal), layouts[layout].name + ' has a long way')
    const p = b.pieces.find((q) => q.side === 0 && q.kind === 'worker')!
    p.order = { type: 'move', to: { x: goal.x, y: goal.y + 200 } }
    const before = dist(p, goal)
    for (let i = 0; i < 500; i++) {
      step(b)
      assert.ok(!water(p, b), layouts[layout].name + ' lets a unit into closed ground')
    }
    assert.ok(p.hp <= 0 || dist(p, goal) < before - 250 || dist(p, goal) < 400, layouts[layout].name)
    assert.deepEqual(JSON.parse(JSON.stringify(b)).options.layout, layout)
  }
})

test('no painted unit is cut off at the edge of its cell', async () => {
  const { default: sharp } = await import('sharp')
  const { enzoMotions, motions } = await import('./ui/sprites')
  const sheets = [
    'army',
    'assault',
    'vanguard',
    'expedition',
    'veterans',
    'heroes',
    'champion',
    'creatures',
    'beasts',
  ]
  for (const sheet of [
    ...sheets,
    'enzoCare',
    'enzoCrew',
    'enzoElite',
    'enzoLabor',
    ...[...motions, ...enzoMotions].map((k) => k + 'Motion'),
  ]) {
    const image = sharp(`public/art/${sheet}.webp`).ensureAlpha()
    const { data, info } = await image.raw().toBuffer({ resolveWithObject: true })
    const w = info.width / (sheet.endsWith('Motion') ? 8 : 3),
      h = sheet.endsWith('Motion') ? w : info.height / 2
    for (let i = 0; i < info.width * info.height; i++) {
      const x = (i % info.width) % w,
        y = Math.floor(i / info.width) % h
      const edge = x < 1 || x >= w - 1 || y < 1 || y >= h - 1
      assert.ok(
        !edge || data[i * 4 + 3] <= 60,
        `${sheet} is cut at ${i % info.width}, ${Math.floor(i / info.width)}`,
      )
    }
  }
})

test('painted frames follow the steps and the blow', async () => {
  const { motionFrame } = await import('./ui/sprites')
  assert.equal(motionFrame(100, 0, 0, 100), undefined)
  assert.deepEqual(
    [0, 6, 42, 48].map((walk) => motionFrame(walk, 1, 0, 100)?.index),
    [0, 1, 7, 0],
  )
  assert.deepEqual(
    [0.1, 0.6, 1].map((prep) => motionFrame(0, 1, prep, 100)?.index),
    [0, 2, 3],
  )
  assert.deepEqual(
    [0, 1.5, 3.9, 4].map((after) => motionFrame(0, 0, 0, after)?.index),
    [4, 5, 7, undefined],
  )
})
