import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { campaign } from './missions'
import { artFor } from './ui/sprites'
import {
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
  type Battle,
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
  water,
  visible,
  worldHeight,
  W,
  remember,
  type Sightings,
} from './world'
import { buildQueue, idleVillagers } from './economy'
import { command, price, available, buildingSite, placement } from './orders'
import { gridSpacing, halfWidth, align } from './layout'
import { step } from './simulation'
import { battleCommand } from './validate'

const start = (map = 0) => createBattle({ map, difficulty: 'Duel' })
const find = (b: Battle, kind: string, side = 0) => b.pieces.find((p) => p.side === side && p.kind === kind)!

test('each age gives halls and cottages distinct artwork while Enzo keeps its signature buildings', () => {
  for (const kind of ['hall', 'house'] as const) {
    const designs = [0, 1, 2, 3].map((age) => artFor(kind, age, { house: 0, research: [] }))
    assert.equal(new Set(designs.map((a) => a.sheet + a.index)).size, 4)
    for (const age of [0, 1, 2, 3]) assert.equal(artFor(kind, age, { house: 6, research: [] }).sheet, 'houses')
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

test('all camps offer four well-spaced gold mines and plentiful nearby food, wood and stone', () => {
  for (const map of [0, 1, 2])
    for (const start of ['Frontier', 'Imperial'] as const) {
      const players = Array.from({ length: 8 }, (_, i) => ({ name: String(i), team: 0, house: i % 7 }))
      const b = newMatch({ map, seed: 1, players, start, difficulty: 'Duel' })
      for (const hall of b.pieces.filter((p) => p.kind === 'hall')) {
        const local = deposits(b).filter((d) => dist(hall, d) <= 600 && remaining(b, d))
        const mines = local.filter((d) => d.key === 'gold')
        assert.equal(mines.length, 4)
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

test('buying every troop type debits once and produces a selectable unit after a save and reload', () => {
  for (const kind of troops) {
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
  const b = newMatch({ map: 0, seed: 0, difficulty: 'Duel' })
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
  step(b, 60)
  for (const p of army) assert.ok(Math.abs(p.y - to.y) < 15)
  command(b, 0, { type: 'hold', ids })
  const enemy = find(b, 'knight', 1)
  Object.assign(enemy, { x: 1390, y: 2000 })
  command(b, 1, { type: 'hold', ids: [enemy.id] })
  step(b, 20)
  assert.ok(army.every((p) => p.x < 1320 && p.holding))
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
  assert.equal(worker.sheltered, west.id)
  const enemy = spawn(b, 1, 'sword', { x: 500, y: 700 })
  const attack = (id: number) => command(b, 1, { type: 'order', ids: [enemy.id], order: { type: 'target', id } })
  west.hp = 1
  assert.equal(attack(west.id), undefined)
  step(b, 5)
  assert.equal(b.winner, undefined)
  assert.ok(!worker.sheltered && worker.hp > 0)
  step(b, 100)
  assert.equal(worker.sheltered, east.id)
  east.hp = 1
  enemy.x = 1200
  assert.equal(attack(east.id), undefined)
  step(b, 20)
  assert.equal(b.winner, 1)
  assert.equal(b.victory, 'conquest')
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
  assert.ok(command(b, 0, { ...set, order: { type: 'move', to: { x: 1800, y: 1440 } } }))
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
  command(b, 1, { type: 'hold', ids: [enemy.id, flank.id] })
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
  const s = b.shrines![0]
  const { x, y } = s
  const w = spawn(b, 0, 'worker', { x, y })
  step(b, 70)
  assert.equal(s.control, 0)
  const defender = spawn(b, 0, 'pike', { x: x + 72, y })
  command(b, 0, { type: 'hold', ids: [defender.id] })
  step(b, 60)
  assert.equal(shrineOwner(s), 0)
  const gold = b.factions[0].stock.gold
  step(b, 10)
  assert.ok(Math.abs(b.factions[0].stock.gold - gold - 2) < 0.001)
  const enemy = spawn(b, 1, 'sword', { x: x - 73, y })
  command(b, 1, { type: 'hold', ids: [enemy.id] })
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
  assert.ok(f.stock.food - before > 70)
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

test('a braced pike hits mounted units harder and standing orders clear when moving', () => {
  const b = start()
  const p = find(b, 'pike'),
    r = find(b, 'knight', 1)
  const before = damage(b, p, r)
  command(b, 0, { type: 'hold', ids: [p.id] })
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
  step(b, 95)
  assert.ok(dist(p, to) < 16)
  assert.ok(foe.x > 900)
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
  assert.deepEqual([ally.hp, foe.hp, far.hp], [13, 10, 10])
  for (const f of b.factions) Object.assign(f, { age: 2, stock: { food: 500, wood: 500, gold: 500, stone: 500 } })
  const clinics = [0, 1].map((side) => spawn(b, side, 'abbey', { x: 300 + side * 300, y: 1200 }))
  assert.equal(command(b, 0, { type: 'train', id: clinics[0].id, kind: 'telehealth' }), undefined)
  assert.ok(command(b, 1, { type: 'train', id: clinics[1].id, kind: 'telehealth' }))
  step(b, 180)
  far.hp = 10
  step(b, 10)
  assert.equal(far.hp, 15)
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
    const to = { x: 975, y: 2180 }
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
    command(b, 1, { type: 'hold', ids: [target.id] })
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
