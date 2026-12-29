import type { ReactNode } from 'react'
import {
  Castle,
  Swords,
  ChevronsUp,
  Shield,
  Pickaxe,
  Tractor,
  ShoppingCart,
  Coins,
  Footprints,
  Target,
  Leaf,
  Anvil,
  Crosshair,
  Axe,
  NotebookPen,
  HeartPulse,
} from 'lucide-react'
import {
  type Entry,
  batchSize,
  type Faction,
  type Kind,
  type Product,
  resources,
  promotions,
  isTroop,
  ages,
} from '../catalog'
import { artFor } from './sprites'
export function Sprite({ sheet, index }: { sheet: string; index: number }) {
  return (
    <i
      className={sheet === 'strongholds' ? 'sprite fortArt' : 'sprite'}
      style={{
        backgroundImage: 'url(/art/' + sheet + '.webp)',
        backgroundPosition: (index % 3) * 50 + '% ' + Math.floor(index / 3) * 100 + '%',
      }}
    />
  )
}
// Painted icons: one column for each house with its three skills, then the items.
export function Icon({ skill, house = 0, item }: { skill?: number; house?: number; item?: number }) {
  // The first eight items are in the sheet of the skills, the others have their own.
  if (item !== undefined && item > 7)
    return (
      <i
        className="icon relic"
        style={{ backgroundPosition: ((item - 8) % 5) * 25 + '% ' + Math.floor((item - 8) / 5) * 100 + '%' }}
      />
    )
  const [x, y] = item === undefined ? [house, skill ?? 0] : [item % 7, 3 + Math.floor(item / 7)]
  return <i className="icon" style={{ backgroundPosition: (x / 6) * 100 + '% ' + (y / 4) * 100 + '%' }} />
}
type Look = Pick<Faction, 'house' | 'research'> & { age?: number }
export function Portrait({ kind, age = 0, f }: { kind: Kind; age?: number; f?: Look }) {
  return <Sprite {...artFor(kind, f?.age ?? age, f)} />
}
function Info({ s, age, batch }: { s: Entry; age: number; batch?: boolean }) {
  return (
    <span className="tip">
      <b>
        {s.name} · {s.seconds}s
      </b>
      {s.description}
      <em>
        {resources
          .filter((r) => s.cost[r])
          .map((r) => s.cost[r] + ' ' + r)
          .join(' · ')}
      </em>
      {batch && <b>Shift-click to queue {batchSize}</b>}
      {s.age > age && <strong>Requires {ages[s.age]} Age</strong>}
    </span>
  )
}
export function icon(k: Product, f?: Faction) {
  if (isTroop(k)) return <Portrait kind={k} f={f} />
  const bonus = Object.values(promotions).find((v) => v.tech === k)
  if (bonus)
    return <Sprite sheet={k === 'cannons' || k === 'estates' ? 'dominion' : 'veterans'} index={bonus.index} />
  if (k === 'advance') return <ChevronsUp />
  if (k === 'armor') return <Shield />
  if (k === 'tools') return <Pickaxe />
  const Icon: typeof Swords | undefined = (
    {
      rotation: Tractor,
      saws: Axe,
      ballistics: Crosshair,
      carts: ShoppingCart,
      mining: Pickaxe,
      coinage: Coins,
      stirrups: Footprints,
      fletching: Target,
      engines: Castle,
      herbs: Leaf,
      plate: Anvil,
      steel: Swords,
      scribe: NotebookPen,
      telehealth: HeartPulse,
    } as Partial<Record<Product, typeof Swords>>
  )[k]
  return Icon ? <Icon /> : <ChevronsUp />
}
export function Action({
  onClick,
  children,
  label,
  s,
  batch,
  age,
  locked = !!s && age < s.age,
}: {
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void
  children: ReactNode
  label: string
  s?: Entry
  batch?: boolean
  age: number
  locked?: boolean
}) {
  return (
    <button aria-label={label} onClick={onClick} className={'action ' + (locked ? 'locked' : '')}>
      {children}
      <span>{label}</span>
      {s && <Info s={s} age={age} batch={batch} />}
    </button>
  )
}
