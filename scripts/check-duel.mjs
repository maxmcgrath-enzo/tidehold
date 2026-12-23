import assert from 'node:assert/strict'
const base = process.argv[2] || 'http://127.0.0.1:5186'
if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw Error('Use a local preview')
const players = Array.from({ length: 3 }, () => crypto.randomUUID())
async function post(seat, action, options = {}) {
  const response = await fetch(base + '/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: players[seat], action, ...options }),
  })
  assert.equal(response.status, 200)
  return response.json()
}
const { code, waiting } = await post(0, 'create', { map: 2, house: 1, start: 'Imperial' })
assert.ok(waiting)
const claims = await Promise.all([1, 2].map((i) => post(i, 'join', { code, house: 2 })))
assert.equal(claims.filter((r) => r.side === 1).length, 1)
const guest = claims.findIndex((r) => r.side === 1) + 1
const start = claims[guest - 1].battle
assert.deepEqual(
  start.factions.map((f) => f.house),
  [1, 2],
)
assert.equal(start.options.map, 2)
assert.ok((await post(3 - guest, 'sync', { code })).error)
const halls = start.pieces.filter((p) => p.kind === 'hall')
function train(seat, id, sequence) {
  return post(seat, 'sync', { code, orders: [{ type: 'train', kind: 'worker', id }], sequence })
}
const results = await Promise.all([train(0, halls[0].id, 1), train(guest, halls[1].id, 1)])
assert.ok(results.every((r) => r.battle))
await train(guest, halls[1].id, 1)
const denied = await train(guest, halls[0].id, 2)
assert.ok(denied.warnings.length)
const sync = await post(0, 'sync', { code })
assert.deepEqual(
  sync.battle.pieces.filter((p) => p.kind === 'hall').map((p) => p.queue),
  [['worker'], ['worker']],
)
assert.equal(start.options.start, 'Imperial')
const keep = start.pieces.find((p) => p.side === 1 && p.kind === 'keep')
const owned = (kind) => start.pieces.find((p) => p.side === 1 && p.kind === kind)
const engine = owned('trebuchet')
const scout = owned('scout')
const rally = { x: 2400, y: 1200 }
const orders = [
  { type: 'special', action: 'deploy', ids: [engine.id] },
  { type: 'special', action: 'explore', ids: [scout.id] },
  { type: 'train', id: owned('academy').id, kind: 'gunner' },
  { type: 'trade', key: 'wood', buy: true },
  { type: 'train', id: keep.id, kind: 'rider' },
  { type: 'order', ids: [keep.id], order: { type: 'move', to: rally } },
  { type: 'bell' },
]
const expanded = await post(guest, 'sync', { code, sequence: 3, orders })
assert.deepEqual(expanded.warnings, [])
await post(guest, 'sync', { code, sequence: 3, orders })
const other = (await post(0, 'sync', { code })).battle
assert.equal(other.prices.wood, 105)
assert.equal(other.pieces.find((p) => p.id === scout.id).scout, true)
assert.ok(other.pieces.some((p) => p.id === engine.id && (p.setup || p.deployed)))
assert.deepEqual(other.pieces.find((p) => p.id === owned('academy').id).queue, ['gunner'])
assert.equal(other.factions[1].alarm, true)
assert.deepEqual(other.pieces.find((p) => p.id === keep.id).queue, ['rider'])
assert.deepEqual(other.pieces.find((p) => p.id === keep.id).rally, rally)
const farm = start.pieces.find((p) => p.kind === 'farm' && p.side === 0)
const worker = start.pieces.find((p) => p.kind === 'worker' && p.side === 0)
const artillery = start.pieces.find((p) => p.kind === 'trebuchet' && p.side === 0)
const target = { x: artillery.x - 310, y: artillery.y }
const line = { type: 'build', kind: 'wall', ids: [worker.id], to: { x: 750, y: 1160 }, end: { x: 957, y: 1160 } }
const building = await post(0, 'sync', {
  code,
  sequence: 2,
  orders: [
    line,
    { type: 'autoSeed', id: farm.id },
    { type: 'order', ids: [artillery.id], order: { type: 'bombard', to: target } },
  ],
})
assert.deepEqual(building.warnings, [])
const seen = (await post(guest, 'sync', { code })).battle.pieces
assert.equal(seen.filter((p) => p.kind === 'wall' && p.side === 0).length, 4)
assert.equal(seen.find((p) => p.id === farm.id).autoSeed, false)
assert.deepEqual(seen.find((p) => p.id === artillery.id).order, { type: 'bombard', to: target })
const site = seen.find((p) => p.kind === 'wall' && p.side === 0)
const cancel = { type: 'abandon', id: site.id }
assert.ok((await post(guest, 'sync', { code, sequence: 4, orders: [cancel] })).warnings.length)
assert.deepEqual((await post(0, 'sync', { code, sequence: 3, orders: [cancel] })).warnings, [])
assert.equal(
  (await post(guest, 'sync', { code })).battle.pieces.some((p) => p.id === site.id),
  false,
)
await post(guest, 'leave', { code })
assert.equal((await post(0, 'sync', { code })).battle.winner, 0)
console.log(
  'Concurrent join, ownership, order retries, Imperial, siege, gunners, scouting, elite troops, rally points, trade, bell, wall lines, cancellations, crop settings, bombardment, synchronization and resignation passed.',
)
