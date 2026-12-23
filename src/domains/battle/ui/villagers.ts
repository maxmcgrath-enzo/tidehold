import { colors, type Battle, type Piece, type Material } from '../catalog'
import { deposits } from '../world'
import { preparation, rhythm } from '../economy'
import { oval } from './terrain'

type Brush = CanvasRenderingContext2D
type Tool = 'axe' | 'pick' | 'hammer' | 'sickle' | 'spear' | 'hand'
type Joint = [number, number]
const ink = '#301e18',
  hide = '#814720',
  linen = '#fff1c4',
  metal = '#b8ccda'
function line(g: Brush, c: string, w: number, ...points: Joint[]) {
  g.beginPath()
  for (const [x, y] of points) g.lineTo(x, y)
  g.strokeStyle = c
  g.lineWidth = w
  g.stroke()
}
function shape(g: Brush, c: string, ...points: Joint[]) {
  g.beginPath()
  for (const [x, y] of points) g.lineTo(x, y)
  g.closePath()
  g.fillStyle = c
  g.fill()
}
function leg(g: Brush, hip: Joint, foot: Joint, front: boolean) {
  const bend = Math.sqrt(Math.max(0, 9.5 ** 2 - ((hip[0] - foot[0]) ** 2 + (hip[1] - foot[1]) ** 2) / 4))
  const knee: Joint = [(foot[0] + hip[0]) / 2 + bend, (hip[1] + foot[1]) / 2]
  const toe: Joint = [foot[0] + 3.2, foot[1] + 0.3]
  line(g, ink, 5.2, hip, knee, foot, toe)
  line(g, front ? '#c49a64' : '#896a49', 3.7, hip, knee)
  line(g, front ? '#945121' : '#593522', 3.5, knee, foot, toe)
  if (front) {
    line(g, '#edc891', 1.3, [hip[0] - 1, hip[1]], [knee[0] - 1, knee[1] - 2])
    line(g, '#ce8540', 1.1, [knee[0] - 1, knee[1] + 1], [foot[0] - 0.6, foot[1] - 1])
    line(g, '#4b2514', 1.1, [foot[0], foot[1]], [toe[0] + 1, toe[1]])
  }
  line(g, '#d9a363', 1, [knee[0] - 2, knee[1]], [knee[0] + 2, knee[1] + 0.3])
}
function arm(g: Brush, shoulder: Joint, hand: Joint, skin: string, near: boolean) {
  const dx = hand[0] - shoulder[0],
    dy = hand[1] - shoulder[1]
  const d = Math.hypot(dx, dy) || 1
  const bend = Math.sqrt(Math.max(0, 7.6 ** 2 - (d * d) / 4))
  const elbow: Joint = [shoulder[0] + dx * 0.5 - (dy / d) * bend, shoulder[1] + dy * 0.5 + (dx / d) * bend]
  line(g, ink, 5, shoulder, elbow, hand)
  line(g, near ? linen : '#aa8961', 4, shoulder, elbow)
  line(g, skin, 3, elbow, hand)
  if (near) {
    line(g, '#cb965e', 1.4, shoulder, elbow)
    line(g, '#ffda9d', 1, [elbow[0] - 1, elbow[1] - 0.5], [hand[0] - 1, hand[1] - 1])
  }
  line(g, hide, 3.8, [hand[0] * 0.6 + elbow[0] * 0.4, hand[1] * 0.6 + elbow[1] * 0.4], hand)
  oval(g, ...hand, 2.25, skin, 1)
}
function load(g: Brush, key: Material, full: number) {
  if (key === 'wood') {
    g.rotate(-0.25)
    for (let i = 0; i < 1 + Math.floor(full * 2.2); i++) {
      const x = i === 1 ? -2 : 0,
        y = 3 - i * 3.7
      line(g, ink, 5, [x - 12, y], [x + 11, y])
      line(g, '#985324', 3.8, [x - 12, y], [x + 11, y])
      line(g, '#d2924d', 1.2, [x - 12, y - 1], [x + 11, y - 1])
      oval(g, x + 11, y, 1.6, '#ffe2a2', 1.3)
    }
    for (const x of [-7, 5]) line(g, '#422a1a', 1.8, [x, -5], [x, 5])
    return
  }
  shape(g, ink, [-8, -6], [8, -6], [5, 7], [-5, 7])
  shape(g, '#bd793d', [-7, -5], [7, -5], [4, 6], [-4, 6])
  for (let i = 0; i < 4; i++)
    line(g, i % 2 ? '#925225' : '#ecc275', 1.2, [-6 + i * 0.45, -3 + i * 2.4], [6 - i * 0.45, -3 + i * 2.4])
  for (let i = 0; i < 3 + full * 5; i++) {
    const x = ((i * 4) % 11) - 5,
      y = -6 - Math.floor(i / 3) * 2.5
    const c = key === 'gold' ? '#ffbb20' : key === 'stone' ? '#a2abae' : i % 2 ? '#df6128' : '#f9ce62'
    oval(g, x, y, 2.8, '#543017', 1)
    oval(g, x, y - 0.35, 2.1, c, 1)
    oval(g, x - 0.6, y - 1.3, 0.85, linen, 0.75)
  }
  line(g, '#ffc46d', 1.4, [-7, -4], [7, -4])
}
function head(g: Brush, skin: string, cloth: string, variant: number, straw: boolean) {
  const hair = variant === 0 ? '#70361b' : '#382521'
  oval(g, 0, 0, 5.2, ink, 1.19)
  oval(g, 1, 0.3, 4.1, skin, 1.17)
  oval(g, 1.8, -0.1, 2.5, '#ffd19586', 1.3)
  line(g, '#5e2a15', 0.78, [2, -1.7], [4, -1.2])
  shape(g, skin, [4, -1], [6, 1.2], [3.6, 1.5])
  oval(g, 3.3, -0.6, 0.78, ink, 0.84)
  shape(g, hair, [-5, 0], [-4, -4], [2, -4], [1, -1], [-1, 0], [-1, 2], [-4, 4])
  if (variant === 1) oval(g, -4.5, 1, 3, hair, 1.13)
  else shape(g, hair, [-1, 0], [2, 2], [5, 2], [4, 5], [1, 6], [-2, 3])
  oval(g, -0.5, 0.5, 1, skin, 1.3)
  if (straw) {
    oval(g, -0.5, -2, 8.3, '#55351b', 0.35)
    oval(g, -0.5, -3, 8.3, '#f1bf61', 0.34)
    oval(g, -0.8, -4.2, 5, '#bd8236', 0.77)
    oval(g, -1, -6, 3.9, '#ffdd87', 0.39)
    line(g, '#99501f', 1, [-7.6, -2], [-2, -1], [5, -1.7])
    line(g, cloth, 1.5, [-5, -4], [0, -3], [4, -4])
  } else {
    oval(g, -0.6, -3.6, 5.4, ink, 0.78)
    oval(g, -0.6, -4, 5, variant === 1 ? linen : cloth, 0.68)
    line(g, variant === 1 ? cloth : linen, 1.4, [-5, -2.7], [0, -3.1], [4.2, -2.7])
  }
}
function tool(g: Brush, kind: Tool, grip: Joint, angle: number) {
  g.save()
  g.translate(...grip)
  g.rotate(angle)
  const len = kind === 'hammer' ? 11 : kind === 'sickle' ? 8 : kind === 'spear' ? 21 : 16
  line(g, ink, 3.4, [-5, 0], [len, 0])
  line(g, '#cc8a4b', 1.85, [-5, -0.3], [len, -0.3])
  g.translate(len, 0)
  if (kind === 'spear') {
    shape(g, metal, [0, -2], [8, 0], [0, 2])
    line(g, '#fafaff', 0.7, [0, -1.3], [6, 0])
  } else if (kind === 'pick') {
    shape(g, ink, [-2, -3], [1, -11], [1, -4], [2, 1], [0.6, 7], [-2, 10], [-1, 4])
    line(g, metal, 1.9, [0.8, -9], [-0.7, -2], [0.6, 3], [-1.5, 9])
  } else if (kind === 'sickle') {
    g.beginPath()
    g.arc(0, -4, 5, -Math.PI * 0.55, Math.PI * 0.6)
    g.lineWidth = 2
    g.strokeStyle = '#e6eceb'
    g.stroke()
  } else {
    shape(g, ink, [-3, -3], [2, -3], [kind === 'axe' ? 5 : 3, 5], [0, 7], [-4, 6])
    shape(g, '#7d8f9b', [-2, -2], [1, -2], [kind === 'axe' ? 4 : 2, 5], [-3, 5])
    line(g, '#fcf6dd', 1.6, [-3, 5], [0, 5.5], [kind === 'axe' ? 4 : 2, 4.6])
  }
  g.restore()
}

export function villager(g: Brush, b: Battle, p: Piece, tick: number, fill: number, walk: number, pace: number) {
  const target = p.order?.type === 'target' ? p.order.id : 0
  const d = target < 0 ? deposits(b)[-target - 1] : undefined
  const field = target > 0 && b.pieces.some((q) => q.id === target && q.kind === 'farm' && q.progress === 1)
  const fighting = p.windup || (p.fired !== undefined && tick - p.fired < 3)
  const job: Tool | undefined = fighting
    ? 'axe'
    : !p.working
      ? undefined
      : field
        ? 'sickle'
        : !d
          ? 'hammer'
          : d.key === 'wood'
            ? 'axe'
            : d.key !== 'food'
              ? 'pick'
              : d.sprite >= 6 && preparation(b, d)
                ? 'spear'
                : 'hand'
  const carry = !job ? p.cargo : undefined
  const phase = ((p.labor ?? 0) + (tick - b.tick)) / rhythm(d)
  const lift = job ? Math.sin(Math.PI * Math.min(1, Math.max(0, (phase - 0.12) / 0.88))) ** 1.5 : 0
  const raise = p.windup ? 1 - (tick - p.windup.start) / (p.windup.release - p.windup.start) : fighting ? 0 : lift
  // The foot on the ground moves back about as fast as the body moves forward.
  const swing = walk * 0.15
  const stride = Math.sin(swing) * pace
  const kick = Math.cos(swing) * pace
  const bend = job ? (job === 'hand' || job === 'sickle' ? 0.85 : 0.6) * (1 - raise) : carry ? 0.18 : 0.12 * pace
  const hip: Joint = [-bend * 3, -18 + Math.abs(kick) * -1.6 + bend * 4 + Math.sin(tick * 0.2 + p.id) * 0.45]
  const variant = p.id % 3,
    skin = ['#edb17d', '#d5915d', '#b17048'][variant],
    cloth = colors[p.side]
  g.save()
  g.lineCap = 'round'
  g.lineJoin = 'round'
  leg(g, hip, [4 + stride * 10, -3 - Math.max(0, kick) * 6], false)
  leg(g, hip, [-4 - stride * 10, -2 - Math.max(0, -kick) * 6], true)
  const chest: Joint = [hip[0] + Math.sin(bend) * 14, hip[1] - Math.cos(bend) * 13]
  const [x, y] = chest
  const angle = job === 'sickle' ? 0.8 - raise * 0.8 : job === 'spear' ? 0.42 - raise * 0.65 : 0.66 - raise * 2.7
  const grip: Joint = [x + 10 - raise * 5, y + (job === 'hand' || job === 'sickle' ? 12 : 6) - raise * 15]
  const far: Joint = job
    ? [grip[0] + Math.cos(angle) * 4, grip[1] + Math.sin(angle) * 4]
    : [x + 2 - stride * 8, y + 12]
  arm(g, [x + 3, y], far, skin, false)
  g.save()
  g.translate(...hip)
  g.rotate(bend)
  if (carry && carry.key !== 'wood') {
    g.save()
    g.translate(-10, -9)
    load(g, carry.key, fill)
    g.restore()
  }
  shape(g, ink, [-7, 5], [-6, -14], [-3, -17], [6, -14], [6, -1], [8, 5])
  shape(g, cloth, [-6, 4], [-5, -13], [0, -16], [5, -13], [5, -2], [7, 4])
  const shade = g.createLinearGradient(-6, -2, 6, -2)
  shade.addColorStop(0, '#1d101cba')
  shade.addColorStop(0.3, '#22183675')
  shade.addColorStop(0.46, '#fff6c92d')
  shade.addColorStop(0.8, '#130f255e')
  shade.addColorStop(1, '#19121ab0')
  g.fillStyle = shade
  g.fill()
  for (let i = -4; i < 6; i += 3) line(g, '#261b388c', 0.9, [i, -3], [i - 1, 3])
  line(g, '#e9bb63', 1, [-5, 3], [0, 3.6], [6, 3])
  shape(g, linen, [-1, -15], [5, -13], [3, -8])
  shape(g, '#d9bc8c', [0, -4], [5, -3], [6, 4], [0, 6])
  line(g, '#794016', 1.9, [-4, -14], [4, -4])
  line(g, '#d99244', 0.65, [-3, -14], [5, -4])
  line(g, '#4b2b18', 2.7, [-6, -3], [6, -3])
  line(g, '#ffce70', 1.6, [2, -3], [4, -3])
  oval(g, -4, -1.6, 2.3, hide, 1.2)
  line(g, '#e5ac67', 0.8, [-6, -2], [-3, -2])
  g.translate(1.2, -19)
  g.scale(0.9, 0.91)
  g.rotate(-bend * 0.38)
  head(g, skin, cloth, variant, field || variant === 2)
  g.restore()
  if (carry?.key === 'wood') {
    g.save()
    g.translate(x - 4, y - 1)
    load(g, 'wood', fill)
    g.restore()
  }
  if (job && job !== 'hand') tool(g, job, grip, angle)
  const hand: Joint = job
    ? grip
    : carry
      ? [x + 4, y + (carry.key === 'wood' ? -1 : 3)]
      : [x + stride * 8, y + 13 - Math.abs(stride) * 3]
  arm(g, [x - 4, y + 0.3], hand, skin, true)
  if (job && !fighting && phase < 0.38) {
    const t = phase / 0.38
    g.globalAlpha *= 1 - t
    for (let i = 0; i < 6; i++) {
      const c =
        job === 'pick'
          ? d?.key === 'gold'
            ? '#ffda6b'
            : '#e5e4d8'
          : job === 'hand' || job === 'sickle'
            ? '#bfda64'
            : '#ffc477'
      oval(
        g,
        22 + (i % 2 ? 1 : -1) * t * (8 + i * 3),
        -10 - Math.sin(t * 2.8) * (6 + ((i * 7) % 14)),
        1.2 + (i % 2),
        c,
        0.6,
      )
    }
  }
  g.restore()
}
