import { creatures, type Battle, type Piece, type Point } from '../catalog'
import { artillery } from '../combat'
import { deposits, tilt, visible } from '../world'
import type { Field } from './field'

// Pitch, resonance, noise cutoff and decay. Render once per sound, vary pitch per strike.
const profiles = {
  axe: [155, 0.27, 1800, 0.115],
  pick: [1670, 0.15, 2900, 0.27],
  hammer: [435, 0.3, 1550, 0.12],
  rustle: [100, 0, 2300, 0.16],
  bow: [295, 0.17, 3800, 0.155],
  blade: [1100, 0.14, 2700, 0.21],
  gun: [86, 0.4, 1700, 0.4],
  siege: [62, 0.37, 570, 0.46],
}
type Hit = keyof typeof profiles
function sample(ctx: AudioContext, hit: Hit) {
  const [pitch, ring, cutoff, duration] = profiles[hit]
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate)
  const out = buffer.getChannelData(0)
  const alpha = 1 - Math.exp((-Math.PI * 2 * cutoff) / ctx.sampleRate)
  let low = 0
  for (let i = 0; i < out.length; i++) {
    const t = i / ctx.sampleRate
    low += alpha * (Math.random() * 2 - 1 - low)
    const sweep = hit === 'bow' ? 1.5 : hit === 'gun' || hit === 'siege' ? 0.85 : 0.055
    const a = 2 * Math.PI * pitch * (t + sweep * 0.016 * (1 - Math.exp(-t / 0.016)))
    const tone = Math.sin(a) + 0.38 * Math.sin(2.46 * a) + 0.15 * Math.sin(4.08 * a)
    const knock = low * Math.exp((-t / duration) * (hit === 'rustle' ? 3 : 9))
    out[i] = Math.min(1, t * 750) * (knock + tone * ring * Math.exp((-5 * t) / duration))
  }
  return buffer
}

function soundOf(b: Battle, p: Piece): Hit | undefined {
  if (p.fired === b.tick) {
    if (artillery(p.kind) || p.kind === 'ram') return 'siege'
    if (p.kind === 'gunner') return 'gun'
    return p.kind in creatures ||
      ['knight', 'lancer', 'sentinel', 'warden', 'sword', 'pike', 'scout', 'worker'].includes(p.kind)
      ? 'blade'
      : 'bow'
  }
  if (!p.working || p.labor !== 0 || p.order?.type !== 'target') return
  const id = p.order.id
  if (id > 0)
    return b.pieces.some((q) => q.id === id && q.kind === 'farm' && q.progress === 1) ? 'rustle' : 'hammer'
  const key = deposits(b)[-id - 1]?.key
  return key === 'wood' ? 'axe' : key === 'food' ? 'rustle' : 'pick'
}

export class Soundscape {
  private ctx?: AudioContext
  private samples = new Map<Hit, AudioBuffer>()
  private last = new Map<string, number>()
  private recordings = new Map<string, AudioBuffer | 'loading'>()
  private heard = 0
  unlock() {
    if (typeof AudioContext === 'undefined') return
    try {
      this.ctx ??= new AudioContext()
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
    } catch {
      /* Audio may be unavailable on this device. */
    }
  }
  close() {
    if (this.ctx) void this.ctx.close().catch(() => {})
    this.ctx = undefined
  }
  // Recorded sounds load on their first use, so the first one can be silent.
  private recording(name: string) {
    const known = this.recordings.get(name)
    if (known) return known === 'loading' ? undefined : known
    this.recordings.set(name, 'loading')
    fetch(`/sound/fx/${name}.mp3`)
      .then((r) => r.arrayBuffer())
      .then((data) => this.ctx!.decodeAudioData(data))
      .then((buffer) => this.recordings.set(name, buffer))
      .catch(() => {})
  }
  // Play a sound at a place on the land, unless it is off screen or the same sound was just heard.
  private emit(
    key: string,
    at: Point,
    field: Field,
    gap: number,
    volume: number,
    find: () => AudioBuffer | undefined,
  ) {
    const ctx = this.ctx!
    if (ctx.currentTime - (this.last.get(key) ?? -9) < gap) return
    const dx = ((at.x - field.center.x) * field.zoom * 2) / field.w
    const dy = ((at.y - field.center.y) * tilt * field.zoom * 2) / field.h
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) return
    const buffer = find()
    if (!buffer) return
    this.last.set(key, ctx.currentTime)
    const node = ctx.createBufferSource()
    node.buffer = buffer
    node.playbackRate.value = 0.92 + 0.14 * Math.random()
    const gain = ctx.createGain()
    gain.gain.value = volume / (1 + dx * dx + dy * dy)
    const pan = ctx.createStereoPanner()
    pan.pan.value = dx * 0.72
    node.connect(gain).connect(pan).connect(ctx.destination)
    node.start()
  }
  play(b: Battle, field: Field, volume: number, side: number) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || !volume) return
    for (const p of field.things) {
      if (!('kind' in p)) continue
      const hit = soundOf(b, p)
      if (!hit) continue
      if (p.kind in creatures && p.fired === b.tick)
        this.emit(p.kind, p, field, 2.5, volume * 0.5, () => this.recording(p.kind))
      this.emit(hit, p, field, 0.16, volume * (p.working ? 0.15 : 0.33), () => {
        const buffer = this.samples.get(hit) ?? sample(ctx, hit)
        this.samples.set(hit, buffer)
        return buffer
      })
    }
    for (const t of b.traces ?? []) {
      if (t.tick <= this.heard || !visible(b, side, t)) continue
      if (t.type === 'power' && t.side !== side) {
        const name = t.healing ? 'mend' : 'harm'
        this.emit(name, t, field, 0.5, volume * 0.6, () => this.recording(name))
      } else if (t.type === 'ruin')
        this.emit('collapse', t, field, 0.6, volume * 0.6, () => this.recording('collapse'))
      else if (t.type === 'fallen') {
        const cry = 'death' + (1 + (Math.round(t.x) % 3))
        this.emit('death', t, field, 0.7, volume * 0.35, () => this.recording(cry))
      }
    }
    this.heard = b.tick
  }
}
