import assert from 'node:assert/strict'
const base = process.argv[2] || 'http://127.0.0.1:5186'
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Use a local preview')
const tokens = Array.from({ length: 10 }, () => crypto.randomUUID())
let code
async function send(i, action, fields = {}) {
  const res = await fetch(base + '/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: tokens[i], action, code, ...fields }),
  })
  assert.equal(res.status, 200)
  const result = await res.json()
  assert.ok(!tokens.some((t) => JSON.stringify(result).includes(t)), 'Private seat leaked')
  return result
}
const listed = async () => (await send(9, 'list')).rooms.find((r) => r.code === code)
code = (await send(0, 'create', { name: 'Captain', listed: false, capacity: 2 })).code
assert.equal(await listed(), undefined)
const guest = await send(1, 'join', { computer: 'Veteran' })
assert.equal(guest.lobby.members[1].computer, undefined)
assert.equal(guest.lobby.members[1].ready, false)
assert.match((await send(1, 'recruit')).error, /Only the host/)
await send(1, 'configure', { team: 1 })
await send(1, 'ready', { ready: true })
assert.match((await send(0, 'start')).error, /opposing/)
await send(0, 'kick', { member: (await send(0, 'sync')).lobby.members[1].id })
assert.ok((await send(1, 'recruit')).error)
const [, robot] = (await send(0, 'recruit', { computer: 'Veteran' })).lobby.members
assert.match((await send(0, 'recruit')).error, /full/)
const tuned = await send(0, 'configure', { member: robot.id, house: 6, team: 3 })
assert.deepEqual(
  tuned.lobby.members.map((m) => [m.house, m.team, m.computer]),
  [
    [0, 1, undefined],
    [6, 3, 'Veteran'],
  ],
)
const solo = await send(0, 'start')
assert.equal(solo.battle.options.players[1].computer, 'Veteran')
assert.equal(solo.battle.options.start, 'Frontier')
assert.equal(typeof solo.battle.options.seed, 'number')
const workers = solo.battle.pieces.filter((p) => p.side === 0 && p.kind === 'worker')
assert.equal(workers.length, 4)
assert.ok(workers.every((p) => !p.order))
const hall = solo.battle.pieces.find((p) => p.side === 0 && p.kind === 'hall')
const early = await send(0, 'sync', { sequence: 1, orders: [{ type: 'train', kind: 'advance', id: hall.id }] })
assert.deepEqual(early.warnings, ['Need 40 more food · 20 more gold'])
assert.deepEqual(early.battle.factions[0].stock, solo.battle.factions[0].stock)
await send(0, 'leave')
code = (await send(0, 'create', { name: 'Captain', capacity: 8, listed: true, map: 2, start: 'Imperial' })).code
assert.equal((await listed()).count, 1)
const spare = await send(9, 'join')
const recruited = await send(0, 'recruit')
const member = recruited.lobby.members[2].id
assert.match((await send(9, 'configure', { member, computer: 'Peaceful', house: 5 })).error, /Only the host/)
assert.equal((await send(0, 'configure', { member, computer: 'Veteran' })).lobby.members[2].computer, 'Veteran')
await send(0, 'kick', { member })
assert.ok((await send(9, 'start')).error)
assert.ok((await send(9, 'kick', { member: spare.lobby.members[0].id })).error)
await send(0, 'kick', { member: spare.lobby.members[1].id })
assert.ok((await send(9, 'sync')).error)
const guests = await Promise.all(
  tokens.slice(1, 8).map((_, i) => send(i + 1, 'join', { name: 'Player ' + (i + 2), house: i % 3 })),
)
assert.ok(
  guests.every((r) => r.lobby),
  JSON.stringify(guests.filter((r) => !r.lobby)),
)
assert.equal(new Set(guests.map((r) => r.side)).size, 7)
assert.equal(await listed(), undefined)
assert.match((await send(8, 'join')).error, /full/)
assert.match((await send(0, 'start')).error, /ready/)
await Promise.all(guests.map((_, i) => send(i + 1, 'configure', { team: i < 3 ? 1 : 2 })))
await Promise.all(guests.map((_, i) => send(i + 1, 'ready', { ready: true })))
const opening = await send(0, 'start')
assert.ok(opening.battle, opening.error)
assert.equal(opening.battle.factions.length, 8)
assert.equal(opening.battle.options.players.filter((p) => p.team === 1).length, 4)
assert.ok((await send(8, 'join')).error)
const ids = opening.battle.pieces.filter((p) => p.kind === 'hall').map((p) => p.id)
const orders = await Promise.all(
  [opening, ...guests].map(({ side }, i) =>
    send(i, 'sync', { sequence: 1, orders: [{ type: 'train', kind: 'worker', id: ids[side] }] }),
  ),
)
assert.ok(orders.every((r) => r.battle && r.warnings.length === 0))
assert.ok(
  (await send(1, 'sync', { sequence: 2, orders: [{ type: 'train', kind: 'worker', id: ids[0] }] })).warnings
    .length,
)
const rejoined = await send(3, 'sync')
assert.equal(rejoined.sequence, 1)
const bell = [{ type: 'bell' }]
const repeated = await send(3, 'sync', { sequence: rejoined.sequence, orders: bell })
assert.ok(!repeated.battle.factions[rejoined.side].alarm)
const resumed = await send(3, 'sync', { sequence: rejoined.sequence + 1, orders: bell })
assert.equal(resumed.sequence, 2)
assert.ok(resumed.battle.factions[rejoined.side].alarm)
assert.match((await send(8, 'sync')).error, /already started/)
const mixed = await send(2, 'sync', { sequence: 2, orders: [{ type: 'unknown' }, { type: 'bell' }] })
assert.deepEqual(mixed.warnings, ['Order refused'])
assert.ok(mixed.battle.factions[mixed.side].alarm)
const check = await send(0, 'sync')
assert.equal(check.battle.pieces.filter((p) => p.kind === 'hall' && p.queue.length === 1).length, 8)
assert.equal((await send(4, 'leave')).battle.winner, undefined)
await send(5, 'leave')
await send(6, 'leave')
const victory = (await send(7, 'leave')).battle
assert.equal(victory.winner, 0)
assert.equal((await send(2, 'sync')).battle.winner, 0)
console.log(
  'Lobby discovery, private codes, host permissions, seat races, eight clients, readiness, teams, computers, synchronized training, rejoin, ownership and 4v4 victory passed.',
)
