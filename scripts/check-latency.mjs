// Network check: two real clients play one match through a slow and unreliable link.
// node --import tsx scripts/check-latency.mjs [address] [seconds]
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const base = process.argv[2] || 'http://127.0.0.1:5186'
if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw Error('Use a local preview')
const seconds = Number(process.argv[3] || 15)
const root = pathToFileURL(resolve('.') + '/').href
// Drawing needs a browser. Replace only that part of the client.
const stub =
  'data:text/javascript,export class Field{things=[];pan(){}draw(){}};export const loadArt=async()=>({})'
registerHooks({
  resolve: (name, context, next) =>
    /^\.\/(field|terrain)$/.test(name) ? { url: stub, format: 'module', shortCircuit: true } : next(name, context),
})
globalThis.window = globalThis
Object.defineProperty(globalThis, 'sessionStorage', { value: { getItem: () => null } })
globalThis.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 16)
globalThis.cancelAnimationFrame = clearTimeout
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const real = fetch
let link = 'good'
const faults = { lostRequest: 0, lostReply: 0, busy: 0 }
// The round trip is 100 ms, plus or minus 50 ms.
const half = () => sleep(25 + Math.random() * 50)
globalThis.fetch = (path, options) =>
  Promise.race([
    travel(path, options),
    new Promise((_, stop) => options.signal.addEventListener('abort', () => stop(options.signal.reason))),
  ])
async function travel(path, options) {
  await half()
  const fault = link === 'faulty' ? Math.random() : 1
  if (link === 'down' || fault < 0.12) {
    faults.lostRequest++
    throw TypeError('Lost request')
  }
  if (fault < 0.24) {
    faults.busy++
    return Response.json({ error: 'Room busy.', retry: true })
  }
  const reply = await real(base + path, options)
  const text = await reply.text()
  await half()
  if (fault < 0.4) {
    faults.lostReply++
    throw TypeError('Lost reply')
  }
  return new Response(text, { status: reply.status })
}
const { Control } = await import(root + 'src/domains/battle/ui/control.ts')
const { isTroop } = await import(root + 'src/domains/battle/catalog.ts')
async function post(token, action, extras) {
  const r = await real(base + '/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, action, ...extras }),
  })
  assert.equal(r.status, 200)
  const data = await r.json()
  assert.equal(data.error, undefined)
  return data
}
const tokens = [crypto.randomUUID(), crypto.randomUUID()]
const { code } = await post(tokens[0], 'create', { start: 'Imperial', name: 'Player', capacity: 2 })
await post(tokens[1], 'join', { code, name: 'Player' })
await post(tokens[1], 'ready', { code, ready: true })
await post(tokens[0], 'start', { code })
const jumps = { own: [], others: [] },
  ticks = []
// Every sound call does nothing.
const silent = new Proxy({ muted: true }, { get: (o, key) => o[key] ?? (() => {}) })
const clients = await Promise.all(
  tokens.map(async (token) => {
    const session = { ...(await post(token, 'sync', { code })), seat: { code, token } }
    const c = new Control(
      session,
      silent,
      () => {},
      () => {},
    )
    let battle = c.b
    // Compare the visible state immediately before and after each reply.
    Object.defineProperty(c, 'b', {
      get: () => battle,
      set(next) {
        ticks.push(next.tick - battle.tick)
        const now = new Map(next.pieces.map((p) => [p.id, p]))
        for (const { id, kind, side, x, y, velocity: v } of battle.pieces) {
          const q = now.get(id)
          const speed = v && Math.hypot(v.x, v.y)
          if (q && speed && isTroop(kind))
            jumps[side === c.side ? 'own' : 'others'].push(((x - q.x) * v.x + (y - q.y) * v.y) / speed)
        }
        battle = next
      },
    })
    await c.start()
    assert.equal(c.limit, c.b.tick + 20, 'Prediction is bounded even before the first reply')
    return c
  }),
)
// Four Shift-clicks can exceed current housing. Check the last refund on both clients.
const host = clients[0]
const hall = host.selection[0]
assert.equal(hall.kind, 'hall')
for (let i = 1; i <= 4; i++) {
  host.train('worker', true)
  assert.equal(hall.queue.length, i * 5)
}
assert.ok(host.send({ type: 'cancel', id: hall.id, index: 19 }))
await sleep(3000)
for (const client of clients) {
  const orders = client.b.pieces.find((p) => p.id === hall.id).queue
  assert.deepEqual(orders, Array(19).fill('worker'))
}
jumps.own.length = jumps.others.length = ticks.length = 0
for (const until = Date.now() + seconds * 1000; Date.now() < until; await sleep(300 + Math.random() * 400))
  for (const c of clients) {
    const home = c.mine[0]
    const to = { x: home.x + Math.random() * 500 - 250, y: home.y + Math.random() * 500 - 250 }
    const ids = c.mine.filter((p) => isTroop(p.kind)).map((p) => p.id)
    c.send({ type: 'order', ids, order: { type: 'move', to } })
  }
// How far the replies pull moving units back, in map units.
function pull(all) {
  const back = all.filter((j) => j > 0.5).sort((a, b) => a - b)
  const sum = back.reduce((a, b) => a + b, 0)
  return {
    units: ((100 * back.length) / all.length).toFixed(1) + '%',
    mean: (sum / all.length).toFixed(2),
    p95: (all.sort((a, b) => a - b)[Math.floor(all.length * 0.95)] ?? 0).toFixed(1),
  }
}
console.log({
  replies: ticks.length,
  tickBack: ticks.filter((t) => t < 0).length,
  tickForward: ticks.filter((t) => t > 0).length,
  tickRange: [Math.min(...ticks), Math.max(...ticks)],
  own: pull(jumps.own),
  others: pull(jumps.others),
})
// Each order changes one switch, so a lost or repeated order leaves a wrong switch.
const farms = clients.map((c) => c.mine.filter((p) => p.kind === 'farm').map((p) => p.id))
const flips = new Map()
link = 'faulty'
let sent = 0
for (const until = Date.now() + 12000; Date.now() < until; await sleep(150), sent++)
  clients.forEach((c, i) => {
    const id = farms[i][Math.floor(Math.random() * farms[i].length)]
    assert.ok(c.send({ type: 'autoSeed', id }))
    flips.set(id, !flips.get(id))
  })
link = 'down'
await sleep(5000)
const stopped = clients.map((c) => c.b.tick)
await sleep(500)
const frozen = clients.every((c, i) => c.b.tick === stopped[i])
link = 'good'
await sleep(4000)
const server = (await post(tokens[0], 'sync', { code })).battle
const wrong = [...flips].filter(([id, off]) => (server.pieces.find((p) => p.id === id).autoSeed === false) !== off)
console.log({
  sent,
  faults,
  wrong: wrong.length,
  frozen,
  aheadOfServer: clients.map((c) => c.b.tick - server.tick),
  network: clients.map((c) => c.network),
  tickRange: [Math.min(...ticks), Math.max(...ticks)],
})
for (const c of clients) c.stop()
assert.equal(wrong.length, 0, 'Every order is applied once')
assert.ok(
  clients.every((c) => !c.network && !c.pending.length),
  'Clients recover without a reload',
)
assert.ok(frozen, 'A client without a server does not run away')
assert.ok(
  ticks.every((t) => t >= 0),
  'The visible tick never moves back',
)
