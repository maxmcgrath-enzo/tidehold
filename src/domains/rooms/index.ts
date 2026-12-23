import { z } from 'zod'
import { createBattle, starts, step, stepMs, command, battleCommand, type Battle } from '@/domains/battle'
import { storage } from './repository'

const request = z.object({
  action: z.enum(['create', 'join', 'sync', 'leave']),
  token: z.string().uuid(),
  code: z
    .string()
    .regex(/^[A-Z2-9]{6}$/)
    .optional(),
  start: z.enum(starts).optional(),
  house: z.number().int().min(0).max(2).default(0),
  map: z.number().int().min(0).max(2).default(0),
  orders: z.array(battleCommand).max(20).default([]),
  sequence: z.number().int().positive().optional(),
})
type Snapshot = { battle: Battle; last: [number, number] }
function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => alphabet[n % 32]).join('')
}
export async function playRoom(input: unknown) {
  const data = request.safeParse(input)
  if (!data.success) return { error: 'Check your six-character room code.' }
  const { action, token, code, map, house, orders, sequence } = data.data
  if (action === 'create') {
    const battle = createBattle({ map, house, start: data.data.start, difficulty: 'Duel' })
    const value = JSON.stringify({ battle, last: [0, 0] })
    for (let i = 0; i < 3; i++) {
      const name = newCode()
      if (await storage.create(name, token, Date.now(), value)) return { code: name, waiting: true, side: 0 }
    }
    return { error: 'Unable to open a room.' }
  }
  if (!code) return { error: 'Enter a room code.' }
  // A revision check serializes simultaneous claims and orders from the two seats.
  for (let i = 0; i < 5; i++) {
    const row = await storage.find(code)
    const now = Date.now()
    if (!row || now - row.updated > 86400000) return { error: 'Room closed or expired.' }
    const side = row.host === token ? 0 : 1
    if (side === 1 && row.guest !== token && (row.guest || action !== 'join'))
      return { error: 'This room is unavailable.' }
    if (!row.guest && side === 0) {
      if (action !== 'leave') return { code, waiting: true, side }
      if (await storage.remove(code, row.revision)) return { closed: true }
      continue
    }
    const state: Snapshot = JSON.parse(row.battle)
    const { battle, last } = state
    if (!row.guest) battle.factions[1].house = house
    const previousWinner = battle.winner
    const ticks = row.guest ? Math.max(0, Math.floor((now - row.updated) / stepMs)) : 0
    // Bound recovery work if both browsers have been asleep.
    step(battle, Math.min(ticks, 65))
    const warnings: string[] = []
    const fresh = orders.length && sequence && sequence > last[side]
    if (fresh) {
      for (const c of orders) {
        const error = command(battle, side, c)
        if (error) warnings.push(error)
      }
      last[side] = sequence
    }
    if (action === 'leave') command(battle, side, { type: 'resign' })
    if (
      !row.guest ||
      fresh ||
      action === 'leave' ||
      (previousWinner === undefined && (ticks >= 15 || battle.winner !== undefined))
    ) {
      const updated = !row.guest || ticks > 65 ? now : row.updated + ticks * stepMs
      if (!(await storage.update(code, row.revision, row.guest || token, updated, JSON.stringify(state)))) continue
    }
    return { code, side, battle, warnings, sequence: last[side] }
  }
  return { error: 'Room busy. Please reconnect.' }
}
