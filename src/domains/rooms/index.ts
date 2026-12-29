import { z } from 'zod'
import {
  createBattle,
  newMatch,
  starts,
  sizes,
  layouts,
  maps,
  houses,
  levels,
  step,
  stepMs,
  command,
  battleCommand,
  maxPlayers,
  type Battle,
  type Commander,
} from '@/domains/battle'
import { storage } from './repository'

const name = z
  .string()
  .trim()
  .min(1)
  .max(18)
  .regex(/^[\p{L}\p{N} ._'-]+$/u)
const request = z.object({
  action: z.enum(['list', 'create', 'join', 'configure', 'ready', 'kick', 'recruit', 'start', 'sync', 'leave']),
  token: z.string().uuid(),
  code: z
    .string()
    .regex(/^[A-Z2-9]{6}$/)
    .optional(),
  start: z.enum(starts).optional(),
  name: name.optional(),
  house: z
    .number()
    .int()
    .min(0)
    .max(houses.length - 1)
    .optional(),
  computer: z.enum(levels).optional(),
  map: z
    .number()
    .int()
    .min(0)
    .max(maps.length - 1)
    .default(0),
  layout: z
    .number()
    .int()
    .min(0)
    .max(layouts.length - 1)
    .default(0),
  size: z
    .number()
    .int()
    .min(0)
    .max(sizes.length - 1)
    .default(0),
  capacity: z.number().int().min(2).max(maxPlayers).optional(),
  listed: z.boolean().default(false),
  teams: z.boolean().default(true),
  team: z.number().int().min(0).max(4).optional(),
  ready: z.boolean().optional(),
  member: z.string().uuid().optional(),
  // One malformed order must not reject the other orders.
  orders: z.array(battleCommand.nullable().catch(null)).max(20).default([]),
  sequence: z.number().int().positive().optional(),
})
type Input = z.infer<typeof request>
export type Lobby = {
  code: string
  capacity: number
  listed: boolean
  teams: boolean
  map: number
  // Rooms from before the random land have no size.
  size?: number
  layout?: number
  start: (typeof starts)[number]
  members: (Commander & { id: string; ready: boolean })[]
}
export type Listing = Omit<Lobby, 'members'> & { host: string; count: number }
type Seat = { token: string; seen: number }
type State = { seats: Seat[]; lobby?: Lobby; battle?: Battle; last: number[] }
const stale = 90000
// The running matches of this server. Each step is calculated once and not again for each request.
// The stored row stays the truth: a copy counts only for the exact revision that it came from.
type Live = { revision: number; state: State; saved: number }
const live = new Map<string, Live>()
function keep(code: string, entry: Live) {
  live.delete(code)
  live.set(code, entry)
  if (live.size > 8) live.delete(live.keys().next().value!)
}

function newCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => alphabet[n % 32]).join('')
}
function addPlayer(state: State, input: Partial<Input>, now: number, computer?: Commander['computer']) {
  const lobby = state.lobby!
  const i = lobby.members.length
  const count = (team: number) => lobby.members.filter((m) => m.team === team).length
  const team = lobby.teams ? (input.team ?? (count(1) <= count(2) ? 1 : 2)) : 0
  const base = input.name ?? (computer ? 'Computer' : 'Commander ' + (i + 1))
  let name = base
  let n = 1
  while (lobby.members.some((m) => m.name.toLowerCase() === name.toLowerCase()))
    name = base.slice(0, 15) + ' ' + ++n
  lobby.members.push({
    id: crypto.randomUUID(),
    name,
    team,
    house: input.house ?? 0,
    ready: !i || !!computer,
    computer,
  })
  state.seats.push({ token: input.token ?? crypto.randomUUID(), seen: now })
}
function removePlayer(state: State, i: number) {
  state.seats.splice(i, 1)
  state.lobby!.members.splice(i, 1)
}
function visibility(lobby: Lobby) {
  return lobby.listed && lobby.members.length < lobby.capacity ? 'public' : 'waiting'
}
function manage(state: State, input: Input, now: number) {
  const lobby = state.lobby!
  const { members } = lobby
  const { action, token } = input
  let changed = false
  if (now - state.seats[0].seen > stale) return { error: 'The host left this room.' }
  for (let i = state.seats.length - 1; i > 0; i--)
    if (!members[i].computer && now - state.seats[i].seen > stale) {
      removePlayer(state, i)
      changed = true
    }
  let side = state.seats.findIndex((p) => p.token === token)
  if (side < 0) {
    if (action !== 'join') return { error: 'Your seat is no longer available.' }
    if (members.length >= lobby.capacity) return { error: 'Room is full.' }
    side = members.length
    addPlayer(state, input, now)
    changed = true
  }
  const member = members[side]
  if (action === 'leave') {
    if (!side) return { close: true }
    removePlayer(state, side)
    return { left: true, changed: true }
  }
  if (action === 'kick') {
    if (side !== 0) return { error: 'Only the host can remove players.' }
    const i = members.findIndex((m) => m.id === input.member)
    if (i <= 0) return { error: 'Choose a guest to remove.' }
    removePlayer(state, i)
    changed = true
  }
  if (action === 'recruit') {
    if (side !== 0) return { error: 'Only the host can add computers.' }
    if (members.length >= lobby.capacity) return { error: 'Room is full.' }
    const house = Math.floor(Math.random() * houses.length)
    addPlayer(state, { team: input.team ?? 2, house }, now, input.computer ?? 'Standard')
    changed = true
  }
  if (action === 'configure') {
    const target = input.member ? members.find((m) => m.id === input.member) : member
    if (!target || (target !== member && (side !== 0 || !target.computer)))
      return { error: 'Only the host can change computers.' }
    if (input.team !== undefined && lobby.teams) target.team = input.team
    if (input.house !== undefined) target.house = input.house
    if (input.computer && target.computer) target.computer = input.computer
    if (side) member.ready = false
    changed = true
  }
  if (action === 'ready' && side > 0) {
    member.ready = !!input.ready
    changed = true
  }
  if (action === 'start') {
    if (side !== 0) return { error: 'Only the host can start.' }
    if (members.length < 2 || members.every((m) => m.team && m.team === members[0].team))
      return { error: 'At least two opposing sides are needed.' }
    if (!members.every((m) => m.ready)) return { error: 'Wait for everyone to ready up.' }
    const players = members.map(({ name, team, house, computer }) => ({ name, team, house, computer }))
    state.battle = newMatch({
      players,
      map: lobby.map,
      layout: lobby.layout,
      size: lobby.size,
      start: lobby.start,
      difficulty: 'Duel',
    })
    state.last = members.map(() => 0)
    delete state.lobby
    changed = true
  }
  if (now - state.seats[side].seen > 12000) changed = true
  state.seats[side].seen = now
  return { changed, side }
}

export async function playRoom(raw: unknown) {
  const parsed = request.safeParse(raw)
  if (!parsed.success) return { error: 'Check your name and six-character room code.' }
  const input = parsed.data
  const { action, token, code, map, house, orders, sequence } = input
  if (action === 'list') {
    const rows = await storage.open(Date.now() - stale)
    const rooms: Listing[] = rows.map(({ room }) => {
      const { members, ...settings }: Lobby = JSON.parse(room)
      return { ...settings, host: members[0].name, count: members.length }
    })
    return { rooms }
  }
  if (action === 'create') {
    for (let i = 0; i < 3; i++) {
      const code = newCode(),
        now = Date.now()
      if (input.capacity) {
        const lobby: Lobby = {
          code,
          map,
          size: input.size,
          layout: input.layout,
          start: input.start ?? 'Frontier',
          capacity: input.capacity,
          listed: input.listed,
          teams: input.teams,
          members: [],
        }
        const state: State = { lobby, seats: [], last: [] }
        addPlayer(state, input, now)
        if (await storage.create(code, token, now, JSON.stringify(state), visibility(lobby)))
          return { code, side: 0, lobby }
      } else {
        // Older clients create invite-only instant duels.
        const battle = createBattle({ map: map % 3, house, start: input.start, difficulty: 'Duel' })
        if (await storage.create(code, token, now, JSON.stringify({ battle, last: [0, 0] })))
          return { code, side: 0, waiting: true }
      }
    }
    return { error: 'Unable to open a room.' }
  }
  if (!code) return { error: 'Enter a room code.' }
  // Retry the whole transition after a competing join, ready change or command.
  for (let i = 0; i < 12; i++) {
    const row = await storage.find(code),
      now = Date.now()
    if (!row || now - row.updated > 86400000) return { error: 'Room closed or expired.' }
    const copy = live.get(code)
    const current = copy?.revision === row.revision ? copy : undefined
    const state: State = current?.state ?? JSON.parse(row.battle)
    if (state.lobby) {
      const result = manage(state, input, now)
      if (result.error) return { error: result.error }
      if (result.close) {
        if (await storage.remove(code, row.revision)) return { closed: true }
        continue
      }
      const audience = state.lobby ? visibility(state.lobby) : 'playing'
      if (result.changed && !(await storage.update(code, row.revision, audience, now, JSON.stringify(state))))
        continue
      if (result.left) return { closed: true }
      return { code, side: result.side, lobby: state.lobby, battle: state.battle, sequence: 0 }
    }
    const { battle, last } = state
    if (!battle) return { error: 'Room unavailable.' }
    let side: number
    if (state.seats) {
      side = state.seats.findIndex((p) => p.token === token)
      if (side < 0) return { error: 'Match already started.' }
    } else {
      side = row.host === token ? 0 : 1
      if (side === 1 && row.guest !== token && (row.guest || action !== 'join'))
        return { error: 'Room unavailable.' }
      if (!row.guest && side === 0) {
        if (action !== 'leave') return { code, waiting: true, side }
        if (await storage.remove(code, row.revision)) return { closed: true }
        continue
      }
      if (!row.guest) battle.factions[1].house = house ?? 0
    }
    const previousWinner = battle.winner
    const ticks = row.guest ? Math.max(0, Math.floor((now - row.updated) / stepMs)) : 0
    const limit = battle.factions.length > 4 ? 20 : 65
    const saved = current?.saved ?? battle.tick
    step(battle, Math.max(0, saved + Math.min(ticks, limit) - battle.tick))
    if (!current && !(copy && copy.revision > row.revision)) keep(code, { revision: row.revision, state, saved })
    const warnings: string[] = []
    const fresh = action === 'sync' && orders.length && sequence && sequence > last[side]
    if (fresh) {
      for (const c of orders) {
        const error = c ? command(battle, side, c) : 'Order refused'
        if (error) warnings.push(error)
      }
      last[side] = sequence
    }
    if (action === 'leave') command(battle, side, { type: 'resign' })
    if (
      !row.guest ||
      fresh ||
      action === 'leave' ||
      (previousWinner === undefined && (ticks >= 10 || battle.winner !== undefined))
    ) {
      const updated = !row.guest || ticks > limit ? now : row.updated + ticks * stepMs
      const at = battle.tick
      if (!(await storage.update(code, row.revision, row.guest || token, updated, JSON.stringify(state)))) {
        live.delete(code)
        continue
      }
      keep(code, { revision: row.revision + 1, state, saved: at })
    }
    return { code, side, battle, warnings, sequence: last[side] }
  }
  return { error: 'Room busy. Please reconnect.', retry: true }
}
