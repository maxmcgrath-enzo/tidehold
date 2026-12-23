import { type Battle, type Piece, charging, canExplore, factionOf, isTroop, stats, troops } from '../catalog'
import { tilt } from '../world'
import { capacity } from '../economy'
import { artillery } from '../combat'
import { type Art, sprite, oval } from './terrain'
import { artFor } from './sprites'
import { villager } from './villagers'
type Brush = CanvasRenderingContext2D

function trail(g: Brush, p: Piece, tick: number) {
  const v = p.velocity
  if (!v || Math.abs(v.x) + Math.abs(v.y) < 1) return
  const strong = charging(p)
  const count = strong ? 8 : canExplore(p.kind) ? 5 : 2
  g.save()
  for (let i = 0; i < count; i++) {
    const t = (tick / (strong ? 6 : 4) + i / count) % 1
    g.globalAlpha = (1 - t) * (strong ? 0.48 : 0.25)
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

export function actor(g: Brush, b: Battle, p: Piece, art: Art, z: number, tick: number) {
  const f = factionOf(b, p.side)
  const facing = p.facing || (p.side ? -1 : 1)
  const after = tick - (p.fired ?? -100)
  const chargingHit = p.charged === p.fired && after < 4
  const prep = p.windup ? (tick - p.windup.start) / (p.windup.release - p.windup.start) : 0
  const angle = p.aim ? Math.atan2((p.aim.y - p.y) * tilt, p.aim.x - p.x) : 0
  const close = stats[p.kind].range < 100
  const heavy = artillery(p.kind) || p.kind === 'ram' || p.kind === 'cart'
  const lunge = close
    ? (chargingHit ? 14 : 7) * Math.max(0, 1 - after / 3) - prep * 3
    : Math.max(0, 1 - after / 3) * -4
  const stride = p.moving && !heavy ? Math.abs(Math.sin(tick * (canExplore(p.kind) ? 1.78 : 1.33) + p.id)) * 3 : 0
  trail(g, p, tick)
  g.translate(Math.cos(angle) * lunge, Math.sin(angle) * lunge - stride)
  if (p.kind === 'worker') {
    g.scale(facing, 1)
    villager(g, b, p, tick, (p.cargo?.amount ?? 0) / capacity(f))
    return
  }
  const pose = troops.findIndex((k) => k === p.kind)
  const a = artFor(p.kind, f.age, f, !!p.deployed)
  g.save()
  g.scale(-facing, 1)
  if ((after < 2.4 || (!close && prep > 0.45)) && pose > 0 && pose < 6 && a.sheet === 'army')
    sprite(g, art.assault[p.side], pose, 0, 0, z)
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
