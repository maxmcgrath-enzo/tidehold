import type { Sighting, Sightings } from '../world'
import { Soundscape } from './soundscape'
import { lines, type Line, type Moment } from './voices'
import type { Lobby, Listing } from '@/domains/rooms'
import type { Battle, Options, Command, Level, Side } from '../catalog'

export type Seat = { code: string; token: string }
export type Session = {
  battle: Battle & { sightings?: [number, Sighting][] }
  side: Side
  seat?: Seat
  sequence?: number
}
export const saved = 'tidehold-campaign-v1',
  online = 'tidehold-room-v1',
  started = 'tidehold-match-v1'
export const chapterKey = (n: number) => 'tidehold-chapter-' + n
const scouting = 'tidehold-scouting-v1'
export function loadSightings({ battle, seat, side }: Session): Sightings {
  if (!seat) return new Map(battle.sightings)
  const saved = sessionStorage.getItem(scouting)
  if (saved) {
    const last = JSON.parse(saved)
    if (last.code === seat.code && last.side === side) return new Map(last.sightings)
  }
  return new Map()
}

export function saveBattle(b: Battle, memory: Sightings, side: Side, seat?: Seat) {
  const sightings = [...memory]
  if (seat) {
    sessionStorage.setItem(scouting, JSON.stringify({ code: seat.code, side, sightings }))
    return
  }
  const key = b.mission ? chapterKey(b.mission.chapter) : saved
  if (b.winner === undefined) localStorage.setItem(key, JSON.stringify({ ...b, sightings }))
  else {
    localStorage.removeItem(key)
    if (b.mission && b.winner === 0) {
      const best = key + '-best'
      if (!localStorage.getItem(best) || Number(localStorage.getItem(best)) > b.tick)
        localStorage.setItem(best, String(b.tick))
    }
  }
}
type Reply = Session & {
  lobby?: Lobby
  rooms?: Listing[]
  code: string
  waiting?: boolean
  warnings?: string[]
  error?: string
  retry?: boolean
}
export class RoomError extends Error {}
export async function exchange(
  action: 'list' | 'start' | 'ready' | 'configure' | 'kick' | 'recruit' | 'create' | 'join' | 'sync' | 'leave',
  seat: Seat,
  extras: {
    member?: string
    computer?: Level
    team?: number
    ready?: boolean
    capacity?: number
    listed?: boolean
    teams?: boolean
    name?: string
    start?: Options['start']
    house?: number
    map?: number
    size?: number
    layout?: number
    orders?: Command[]
    sequence?: number
  } = {},
  cancel?: AbortSignal,
): Promise<Reply> {
  const r = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action,
      token: seat.token,
      code: seat.code || undefined,
      ...extras,
    }),
    // A sync repeats safely, so give up early on a dead connection.
    signal: AbortSignal.any([AbortSignal.timeout(action === 'sync' ? 4000 : 9000), ...(cancel ? [cancel] : [])]),
    keepalive: action === 'leave',
  })
  if (!r.ok) throw Error('Connection interrupted')
  const data: Reply = await r.json()
  if (data.retry) throw Error(data.error)
  if (data.error) throw new RoomError(data.error)
  return data
}
// shortcut: one seat per browser, the last tab to enter or close wins. Keep a list if players hold more.
export function keptSeat(): Seat | undefined {
  return JSON.parse(localStorage.getItem(started) ?? 'null') ?? undefined
}
export function forgetSeat(seat?: Seat) {
  // Another tab can have stored its own seat.
  if (seat && keptSeat()?.token === seat.token) localStorage.removeItem(started)
}
export async function findMatch(): Promise<Session | undefined> {
  const seat = keptSeat()
  if (!seat) return
  try {
    const { battle, side, sequence } = await exchange('sync', seat)
    if (battle && battle.winner === undefined) return { seat, battle, side, sequence }
  } catch (e) {
    if (!(e instanceof RoomError)) throw e
  }
  forgetSeat(seat)
}
// The sound of the land in each region.
const airs = ['meadow', 'forest', 'forest', 'snow', 'desert', 'lava', 'swamp']
export class AudioBus {
  scene = new Soundscape()
  music = 38
  effects = 63
  voices = 70
  muted = false
  track?: HTMLAudioElement
  private speech?: { voice: string; audio: HTMLAudioElement }
  private herald?: HTMLAudioElement
  private said = new Map<string, number>()
  private battle?: HTMLAudioElement
  private air?: HTMLAudioElement
  // How much of the music is battle music, from 0 to 1.
  private heat = 0
  toggleMute() {
    this.muted = !this.muted
  }
  toggleMusic() {
    if (this.track && !this.track.paused && this.music) this.music = 0
    else {
      this.music = this.music || 38
      this.muted = false
    }
  }
  volume(k: 'music' | 'effects' | 'voices', value: number) {
    this.muted = false
    this[k] = value
  }
  update() {
    if (!this.muted && this.effects) this.scene.unlock()
    if (!this.track) {
      const songs = ['theme', 'peace']
      this.track = new Audio('/sound/theme.mp3')
      this.track.onended = () => {
        songs.reverse()
        this.track!.src = `/sound/${songs[0]}.mp3`
        this.level()
      }
    }
    this.level()
    localStorage.setItem(
      'tidehold-audio',
      JSON.stringify({ music: this.music, effects: this.effects, voices: this.voices, muted: this.muted }),
    )
  }
  // Set the volume of everything that plays for a long time.
  private level() {
    const set = (audio: HTMLAudioElement | undefined, volume: number) => {
      if (!audio) return
      audio.volume = volume
      if (this.muted || !volume) audio.pause()
      else if (audio.paused) void audio.play().catch(() => {})
    }
    set(this.track, (this.music / 100) * (1 - this.heat))
    set(this.battle, (this.music / 100) * this.heat)
    set(this.air, (this.effects / 100) * 0.3)
  }
  // Called on each tick of a match, so the music changes slowly.
  mix(fight: boolean) {
    const heat = Math.min(1, Math.max(0, this.heat + (fight ? 0.05 : -0.02)))
    if (heat === this.heat) return
    if (heat && !this.battle) {
      this.battle = new Audio('/sound/battle.mp3')
      this.battle.loop = true
    }
    this.heat = heat
    this.level()
  }
  enter(map: number) {
    this.leave()
    this.air = new Audio(`/sound/air/${airs[map] ?? airs[0]}.mp3`)
    this.air.loop = true
    this.level()
  }
  leave() {
    this.air?.pause()
    this.air = undefined
    this.heat = 0
    this.battle?.pause()
    this.herald?.pause()
    this.level()
  }
  finish(won: boolean) {
    this.leave()
    this.announce(won ? 'victory' : 'defeat')
    if (!this.music || this.muted) return
    const end = new Audio(`/sound/${won ? 'victory' : 'defeat'}.mp3`)
    end.volume = this.music / 100
    void end.play().catch(() => {})
  }
  // The announcer finishes a line before the next one, and does not repeat a line too soon.
  announce(line: Line) {
    if (!this.voices || this.muted) return
    const now = performance.now()
    if (now - (this.said.get(line) ?? -1e9) < (line === 'attack' || line === 'ally' ? 25000 : 8000)) return
    const urgent = ['fallen', 'age', 'victory', 'defeat'].includes(line)
    if (this.herald && !this.herald.ended && !this.herald.paused) {
      if (!urgent) return
      this.herald.pause()
    }
    this.said.set(line, now)
    this.herald = new Audio(`/voice/herald/${line}.mp3`)
    this.herald.volume = this.voices / 100
    void this.herald.play().catch(() => {})
  }
  effect(name: string, gain = 0.5) {
    if (!this.effects || this.muted) return
    const s = new Audio(`/sound/fx/${name}.mp3`)
    s.volume = (this.effects / 100) * gain
    void s.play().catch(() => {})
  }
  play(name: 'build' | 'clash' | 'click') {
    if (!this.effects || this.muted) return
    const s = new Audio('/sound/' + name + '.mp3')
    s.volume = (this.effects / 100) * (name === 'click' ? 0.65 : 0.46)
    void s.play().catch(() => {})
  }
  // One unit speaks at a time. The same unit finishes its line, and another unit interrupts it.
  speak(voice: string, moment: Moment) {
    if (!this.voices || this.muted) return
    const old = this.speech
    if (old && !old.audio.ended && !old.audio.error) {
      if (old.voice === voice) return
      old.audio.pause()
    }
    const line = 1 + Math.floor(Math.random() * lines(voice, moment))
    const audio = new Audio(`/voice/${voice}/${moment}${line}.mp3`)
    audio.volume = this.voices / 100
    this.speech = { voice, audio }
    void audio.play().catch(() => {
      if (this.speech?.audio === audio) this.speech = undefined
    })
  }
}
