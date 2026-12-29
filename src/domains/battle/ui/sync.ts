import { type Command, stepMs } from '../catalog'
import { command } from '../orders'
import { step } from '../simulation'
import type { Control } from './control'
import { exchange, RoomError } from './session'

export async function connect(c: Control) {
  const seat = c.session.seat!
  c.limit = c.b.tick + 20
  let seq = c.session.sequence || 0
  let orders: Command[] = []
  const wait = (ms: number) => {
    window.clearTimeout(c.timer)
    c.timer = window.setTimeout(poll, ms)
  }
  const poll = async () => {
    if (c.quit) return
    c.flush = undefined
    if (!orders.length && c.pending.length) {
      orders = c.pending.splice(0, 20).map((p) => p.order)
      seq++
    }
    // A request without orders is only a question, so a new order replaces it and does not wait for the reply.
    const idle = orders.length ? undefined : new AbortController()
    if (idle) c.flush = () => idle.abort()
    const sent = performance.now()
    try {
      const reply = await exchange('sync', seat, { orders, sequence: seq || undefined }, idle?.signal)
      if (c.quit) return
      orders = []
      seq = reply.sequence ?? seq
      const b = reply.battle
      const ended = b.winner !== undefined
      // Run ahead of the server by one round trip. Then an order arrives there on the tick that shows it here.
      c.drift = (b.tick - c.b.tick) * stepMs + Math.min(400, performance.now() - sent)
      c.limit = b.tick + 20
      // Bring the reply to the visible tick, so that nothing moves back.
      // A tick is slow in a large match, so let the screen draw between two ticks.
      for (let i = 0; ;) {
        while (c.pending[i]?.tick <= b.tick) command(b, c.side, c.pending[i++].order)
        if (b.tick >= c.b.tick || b.winner !== undefined) break
        step(b)
        await new Promise((r) => window.setTimeout(r))
        if (c.quit) return
      }
      c.b = b
      c.ended = ended
      if (reply.warnings?.length) c.notify(reply.warnings[0])
      c.network = ''
    } catch (e) {
      if (c.quit) return
      if (idle?.signal.aborted) return void poll()
      if (e instanceof RoomError) {
        c.network = e.message
        c.render()
        return
      }
      c.network = 'Reconnecting…'
    }
    c.render()
    // Only the server decides the end. The local copy can be wrong.
    if (c.ended) return
    c.flush = () => wait(15)
    // The round trip is part of the period, so a distant player sees the others move as often as a near one.
    wait(c.network ? 1200 : c.pending.length ? 15 : Math.max(100, 240 - (performance.now() - sent)))
  }
  await poll()
}
