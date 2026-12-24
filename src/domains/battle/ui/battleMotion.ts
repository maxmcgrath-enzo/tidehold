import {
  type Battle,
  type Piece,
  type Point,
  charging,
  canExplore,
  factionOf,
  isHealer,
  isTroop,
  stats,
  troops,
} from '../catalog'
import { clamp, dist, tilt } from '../world'
import { artillery } from '../combat'
import { type Art, frame, sprite, oval } from './terrain'
import { artFor, motionFor } from './sprites'
import { villager } from './villagers'
type Brush = CanvasRenderingContext2D

// What the screen shows of a piece. The battle changes in steps of a tick, and this follows it on each frame.
export type Pose = Point & {
  p: Piece
  tick: number
  hp: number
  progress: number
  // From -1 for left to 1 for right.
  turn: number
  // Distance on foot, so that the steps match the ground.
  walk: number
  // From 0 for standing to 1 for full steps.
  pace: number
  // Below 0 while an attack is prepared, 1 at the blow.
  swing: number
  // The tick on which the screen saw the death.
  fell?: number
}
const follow = (from: number, to: number, rate: number) => from + (to - from) * (1 - Math.exp(-rate))
const readiness = (p: Piece, tick: number) =>
  p.windup ? clamp((tick - p.windup.start) / (p.windup.release - p.windup.start), 0, 1) : 0

export function glide(last: Pose | undefined, b: Battle, p: Piece, tick: number): Pose {
  const { x, y, hp, progress } = p
  const facing = p.facing || Math.sign(last?.turn ?? 0) || (p.side ? -1 : 1)
  if (!last || last.fell !== undefined || tick - last.tick > 5)
    return { p, x, y, hp, progress, tick, turn: facing, walk: p.id * 37, pace: 0, swing: 0 }
  const time = Math.max(0, tick - last.tick)
  // Glide at a constant speed to arrive a little after the next tick, at any frame rate.
  const part = clamp(time / (b.tick + 1.2 - last.tick), 0, 1)
  const at = { x: last.x + (x - last.x) * part, y: last.y + (y - last.y) * part }
  const moved = dist(last, at)
  const blow = tick - (p.fired ?? -100) < 1.2 || (isHealer(p.kind) && p.cooldown > 0.85)
  return {
    ...at,
    p,
    tick,
    hp: follow(last.hp, hp, time * 0.6),
    progress: last.progress + (progress - last.progress) * part,
    turn: last.turn + clamp(facing - last.turn, -time * 0.9, time * 0.9),
    walk: last.walk + moved,
    pace: follow(last.pace, p.moving && time ? Math.min(1, moved / time / 5) : 0, time * 0.8),
    swing: follow(last.swing, blow ? 1 : -readiness(p, tick), time * (blow ? 2.5 : p.windup ? 1.6 : 0.7)),
  }
}

// Forget the pieces that are gone, and let the troops that fell in view drop to the ground.
export function mourn(b: Battle, poses: Map<number, Pose>) {
  const present = new Set(b.pieces.map((p) => p.id))
  for (const [id, pose] of poses) {
    if (present.has(id)) continue
    if (pose.fell === undefined) {
      const seen = isTroop(pose.p.kind) && b.tick - pose.tick < 3
      if (seen && b.traces?.some((t) => t.type === 'fallen' && dist(t, pose) < 40)) pose.fell = b.tick
      else poses.delete(id)
    } else if (b.tick - pose.fell > 7) poses.delete(id)
  }
}
export function falling(g: Brush, b: Battle, pose: Pose, art: Art, tick: number) {
  const t = clamp((tick - pose.fell!) / 7, 0, 1)
  const p = { ...pose.p, moving: false, working: false, windup: undefined, velocity: undefined }
  g.save()
  g.globalAlpha = Math.min(1, (1 - t) * 2.5)
  g.translate(pose.x, pose.y * tilt + 3)
  if (!artillery(p.kind)) g.rotate(-Math.sign(pose.turn || 1) * Math.min(1, t * 1.5) ** 2 * 1.45)
  actor(g, b, p, art, stats[p.kind].size, tick, { ...pose, pace: 0, swing: 0 })
  g.restore()
}

function trail(g: Brush, p: Piece, tick: number, pace: number) {
  const v = p.velocity
  if (!v || Math.abs(v.x) + Math.abs(v.y) < 1) return
  const strong = charging(p)
  const count = strong ? 8 : canExplore(p.kind) ? 5 : 2
  g.save()
  for (let i = 0; i < count; i++) {
    const t = (tick / (strong ? 6 : 4) + i / count + p.id * 0.37) % 1
    g.globalAlpha = (1 - t) * (strong ? 0.48 : 0.25) * pace
    const x = -v.x * t * 3.8 + Math.sin(i * 46) * 6
    const y = -v.y * tilt * t * 3.8 - 9 * t + Math.cos(i * 53) * 4
    oval(g, x, y, (strong ? 5 : 2) + t * 7, '#ddbc82', 0.77)
  }
  g.restore()
}

function attack(g: Brush, p: Piece, z: number, angle: number, progress: number, after: number, charge: boolean) {
  const spear = p.kind === 'pike'
  const gun = p.kind === 'gunner'
  const range = stats[p.kind].range
  if (gun && after < 7) {
    const t = after / 7
    g.translate(Math.cos(angle) * z * 0.42, Math.sin(angle) * z * 0.42)
    g.globalAlpha = 1 - t
    for (let i = 0; i < 8; i++) oval(g, i * 3 * t, Math.sin(i * 24) * t * 12 - t * 23, 2 + 8 * t, '#e5decba6', 1)
    if (t < 0.3) {
      g.rotate(angle)
      oval(g, 0, 0, 16, '#ff9a23b0', 0.55)
      oval(g, 5, 0, 12, '#fff7c9', 0.3)
    }
    return
  }
  if (range >= 100) return
  g.rotate(angle)
  const reach = range + (p.kind === 'ram' ? 21 : 10)
  if (p.kind === 'ram' || spear) {
    const end =
      p.kind === 'ram'
        ? z * 0.32 + 12 * progress + 10 * Math.max(0, 1 - after / 3)
        : reach * (0.55 + progress * 0.22 + Math.max(0, 1 - after / 2) * 0.32)
    const w = spear ? 2 : 7
    g.globalAlpha *= clamp(p.windup ? progress * 3 : (7 - after) / 3, 0, 1)
    g.fillStyle = '#402513'
    g.fillRect(8, -w * 0.5, end - 8, w)
    g.fillStyle = '#f3c087'
    g.fillRect(9, -w * 0.5, end - 9, w * 0.36)
    g.fillStyle = '#fcf2db'
    if (spear) {
      g.beginPath()
      g.moveTo(end - 5, -3)
      g.lineTo(end + 7, 0)
      g.lineTo(end - 5, 3)
      g.fill()
    } else g.fillRect(end - 6, -5, 6, 10)
  } else if (after < 3) {
    const t = after / 3
    g.globalAlpha = (1 - t) * 0.98
    g.lineWidth = charge ? 5 : 2.5
    g.strokeStyle = charge ? '#ffcf61' : '#fff5ce'
    g.beginPath()
    g.arc(0, 0, reach * 0.85, -1.1 + t * 1.5, 0.1 + t * 1.2)
    g.stroke()
    g.beginPath()
    g.arc(0, 0, reach * 0.68, -1.1 + t * 1.5, 0.1 + t * 1.2)
    g.strokeStyle = '#fff9d98c'
    g.lineWidth = 1.25
    g.stroke()
  }
}

// The row and frame of a motion sheet, or nothing while the unit stands. Two steps of 24 are one walk of 8 frames.
export function motionFrame(walk: number, pace: number, prep: number, after: number) {
  if (after < 4) return { row: 1, index: 4 + Math.floor(Math.max(0, after)) }
  if (prep > 0) return { row: 1, index: Math.min(3, Math.floor(prep * 4)) }
  if (pace > 0.15) return { row: 0, index: Math.floor(walk / 6) % 8 }
}

export function actor(g: Brush, b: Battle, p: Piece, art: Art, z: number, tick: number, pose: Pose) {
  const f = factionOf(b, p.side)
  const { turn, walk, pace, swing } = pose
  const side = Math.sign(turn) || 1
  // Keep some width in the middle of a turn, or the figure vanishes for a moment.
  const width = Math.max(0.35, Math.sqrt(Math.abs(turn)))
  const after = tick - (p.fired ?? -100)
  const chargingHit = p.charged === p.fired && after < 4
  const prep = readiness(p, tick)
  const angle = p.aim ? Math.atan2((p.aim.y - p.y) * tilt, p.aim.x - p.x) : side < 0 ? Math.PI : 0
  const close = stats[p.kind].range < 100 || isHealer(p.kind)
  const heavy = artillery(p.kind) || p.kind === 'ram' || p.kind === 'cart'
  const mounted = canExplore(p.kind)
  const lunge = close ? swing * (swing < 0 ? 4 : chargingHit ? 14 : 8) : Math.max(0, swing) * -4
  const step = (walk / (mounted ? 42 : 24)) * Math.PI
  const flinch = 0.09 * clamp(1 - (tick - (p.hit ?? -100)) / 3, 0, 1)
  trail(g, p, tick, pace)
  g.translate(Math.cos(angle) * lunge, Math.sin(angle) * lunge)
  if (p.kind === 'worker') {
    g.scale(-side * width, 1)
    villager(g, b, p, art, z, tick, walk, pace)
    return
  }
  const cell = troops.findIndex((k) => k === p.kind)
  const a = artFor(p.kind, f.age, f, !!p.deployed)
  const strip = motionFor(a)
  const moving = strip && motionFrame(walk, pace, prep, after)
  g.save()
  if (heavy) g.translate(0, -Math.abs(Math.sin(step)) * pace)
  else {
    // A horse rocks from front to back. A soldier sways from foot to foot and leans into the walk.
    const gait = mounted
      ? Math.cos(step * 2) * 0.05
      : Math.sin(step) * (strip ? 0.02 : 0.055) + side * (strip ? 0 : 0.05)
    const effort = swing * (close ? (mounted ? 0.1 : strip ? 0.06 : 0.2) : -0.07)
    g.translate(0, -Math.abs(Math.sin(step)) * pace * (mounted ? 5 : 3.5))
    g.rotate(gait * pace + side * (effort - flinch))
    g.scale(1, 1 + Math.sin(tick * 0.22 + p.id * 2.1) * 0.012 * (1 - pace))
  }
  g.scale(-side * width, 1)
  if (strip && moving) frame(g, art[strip][Math.max(0, p.side)], moving.row, moving.index, z)
  else if ((after < 2.4 || (!close && prep > 0.45)) && cell > 0 && cell < 6 && a.sheet === 'army')
    sprite(g, art.assault[p.side], cell, 0, 0, z)
  else sprite(g, art[a.sheet][Math.max(0, p.side)], a.index, 0, 0, z)
  g.restore()
  if (p.windup || after < 7) {
    g.translate(0, -z * 0.48)
    attack(g, p, z, angle, prep, after, chargingHit)
  }
}

export function impact(g: Brush, p: Piece, tick: number, z: number, show: boolean) {
  const age = tick - (p.hit ?? -100)
  if (age > 8) return
  g.save()
  g.translate(0, -z * (isTroop(p.kind) ? 0.46 : 0.36))
  if (age < 4) {
    const t = age / 4
    g.globalAlpha = 1 - t
    oval(g, 0, 0, 10 * (1 - t), '#ffca64c4', 1)
    for (let i = 0; i < 8; i++) {
      const a = i * 2.4 + p.id
      const r = (8 + ((i * 17) % 26)) * t
      const x = Math.cos(a),
        y = Math.sin(a)
      g.beginPath()
      g.moveTo(x * r, y * r + 9 * t * t)
      g.lineTo(x * (r + 6), y * (r + 6) + 9 * t * t)
      g.strokeStyle = i % 2 ? '#ffe88d' : '#fffce8'
      g.lineWidth = i % 2 ? 2 : 0.9
      g.stroke()
    }
  }
  if (show && p.wound) {
    g.globalAlpha = Math.min(1, (8 - age) / 2)
    g.font = 'bold 15px Source'
    g.textAlign = 'center'
    const y = -z * 0.6 - 16 - age * 2
    g.lineWidth = 3
    g.strokeStyle = '#2d0f0a'
    g.fillStyle = '#ffb39b'
    g.strokeText('−' + p.wound, 0, y)
    g.fillText('−' + p.wound, 0, y)
  }
  g.restore()
}
