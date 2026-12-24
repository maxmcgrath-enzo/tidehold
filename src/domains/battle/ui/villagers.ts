import { type Battle, type Piece, factionOf } from '../catalog'
import { deposits } from '../world'
import { preparation, rhythm } from '../economy'
import { type Art, frame, oval, sprite } from './terrain'
import { artFor, motionFor, motionFrame } from './sprites'

type Brush = CanvasRenderingContext2D
// Cells of the labor sheet, and the scale that gives each figure the same body height.
const poses = {
  axe: { index: 0, scale: 1.32 },
  pick: { index: 1, scale: 1.32 },
  hammer: { index: 2, scale: 1.24 },
  basket: { index: 3, scale: 1.02 },
  logs: { index: 4, scale: 1.16 },
  barrow: { index: 5, scale: 1.3 },
}

export function villager(
  g: Brush,
  b: Battle,
  p: Piece,
  art: Art,
  z: number,
  tick: number,
  walk: number,
  pace: number,
) {
  const target = p.order?.type === 'target' ? p.order.id : 0
  const d = target < 0 ? deposits(b)[-target - 1] : undefined
  const field = target > 0 && b.pieces.some((q) => q.id === target && q.kind === 'farm' && q.progress === 1)
  const fighting = p.windup || (p.fired !== undefined && tick - p.fired < 3)
  const hunting = d && d.key === 'food' && d.sprite >= 6 && preparation(b, d)
  const job =
    fighting || (p.working && (d?.key === 'wood' || hunting))
      ? 'axe'
      : !p.working
        ? undefined
        : field || d?.key === 'food'
          ? 'basket'
          : d
            ? 'pick'
            : 'hammer'
  const cargo = p.cargo && p.cargo.amount > 0 ? p.cargo.key : undefined
  const load = cargo && (cargo === 'wood' ? 'logs' : cargo === 'food' ? 'basket' : 'barrow')
  const phase = ((p.labor ?? 0) + (tick - b.tick)) / rhythm(d)
  // The tool goes up slowly and falls fast. It lands when a stroke of work completes.
  const lift = job ? Math.sin(Math.PI * Math.min(1, Math.max(0, (phase - 0.12) / 0.88))) ** 1.5 : 0
  const raise = p.windup ? (tick - p.windup.start) / (p.windup.release - p.windup.start) : fighting ? 0 : lift
  const step = (walk / 24) * Math.PI
  const f = factionOf(b, p.side)
  const own = artFor('worker', f.age, f)
  const strip = motionFor(own)
  // A stroke of the axe lands when the work of a phase is complete, and that is the fifth frame.
  const moving = !strip
    ? undefined
    : fighting
      ? motionFrame(walk, pace, raise, tick - (p.fired ?? -100))
      : job === 'axe'
        ? { row: 1, index: (4 + Math.floor(Math.max(0, phase) * 8)) % 8 }
        : job || load
          ? undefined
          : // The third row shows a villager who waits.
            (motionFrame(walk, pace, 0, 100) ?? { row: 2, index: Math.floor(tick / 4 + p.id * 3) % 8 })
  g.save()
  if (moving) g.translate(0, job ? 0 : -Math.abs(Math.sin(step)) * pace * 2)
  else if (job === 'basket') {
    g.translate(0, 2 * (1 - raise))
    g.rotate(-0.16 * (1 - raise))
  } else if (job) g.rotate(job === 'hammer' ? 0.1 - 0.42 * (1 - raise) : 0.12 * raise)
  else {
    // A wheelbarrow rolls on the ground, and a walker sways from foot to foot.
    const rolling = load === 'barrow'
    g.translate(0, -Math.abs(Math.sin(step)) * pace * (rolling ? 0.8 : 3))
    g.rotate((rolling ? 0.015 : 0.05) * Math.sin(step) * pace)
    g.scale(1, 1 + Math.sin(tick * 0.22 + p.id * 2.1) * 0.012 * (1 - pace))
  }
  const pose = job ?? load
  // Each tool that swings has one picture with the tool up and one with the tool down.
  const care = f.house === 6
  const down = raise < 0.35
  if (strip && moving) frame(g, art.motion(strip, p.side), moving.row, moving.index, z)
  else if (!pose) sprite(g, art[own.sheet][p.side], own.index, 0, 0, z)
  else if (job === 'pick' && down && !care) sprite(g, art.assault[p.side], 0, 0, 0, z)
  else sprite(g, art[care ? 'enzoLabor' : 'labor'][p.side], poses[pose].index, 0, 0, z * poses[pose].scale)
  g.restore()
  if (job && !fighting && phase < 0.38) {
    const t = phase / 0.38
    const color =
      job === 'pick' ? (d?.key === 'gold' ? '#ffda6b' : '#e5e4d8') : job === 'basket' ? '#bfda64' : '#ffc477'
    g.save()
    g.globalAlpha *= 1 - t
    for (let i = 0; i < 6; i++)
      oval(
        g,
        -22 + (i % 2 ? 1 : -1) * t * (8 + i * 3),
        -10 - Math.sin(t * 2.8) * (6 + ((i * 7) % 14)),
        1.2 + (i % 2),
        color,
        0.6,
      )
    g.restore()
  }
}
