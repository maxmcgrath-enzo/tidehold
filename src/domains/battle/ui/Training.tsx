import { House, Users, X } from 'lucide-react'
import { isTroop, population, populationCap, product, queueLimit, type Piece } from '../catalog'
import type { Control } from './control'
import { icon } from './Commands'

export function Population({ c }: { c: Control }) {
  const { used, limit, queued } = population(c.b, c.side)
  const short = used + queued > limit
  const hint =
    limit === populationCap ? 'Population cap reached' : 'Build housing for ' + (used + queued - limit) + ' more'
  return (
    <span
      className={short ? 'housingAlert' : ''}
      title={used + ' units · ' + queued + ' queued · ' + limit + ' capacity' + (short ? ' · ' + hint : '')}
    >
      {short ? <House /> : <Users />}
      <b>
        {used}/{limit}
        {queued > 0 && <small>+{queued} queued</small>}
      </b>
    </span>
  )
}

export function Training({ c, p }: { c: Control; p: Piece }) {
  const f = c.b.factions[p.side]
  const k = p.queue[0]
  const current = product(k, f.age, f.house)
  const waiting = isTroop(k) && p.training >= current.seconds
  const status = waiting
    ? population(c.b, p.side).limit === populationCap
      ? 'Population full'
      : 'Needs housing'
    : Math.ceil(current.seconds - p.training) + 's'
  // Stack adjacent identical orders. Refund the last one first to preserve progress.
  return (
    <div className="queue training">
      <span className={waiting ? 'housingAlert' : ''}>
        {current.name} · {status}
      </span>
      <progress value={p.training} max={current.seconds} />
      <b>
        {p.queue.length}/{queueLimit}
      </b>
      <div className="trainItems">
        {p.queue.map((kind, i) => {
          if (p.queue[i + 1] === kind) return null
          const amount = i - p.queue.slice(0, i).findLastIndex((q) => q !== kind)
          const label = 'Cancel one ' + product(kind, f.age, f.house).name + ' and refund'
          return (
            <button
              key={i}
              className="cancelTraining"
              title={label}
              aria-label={label}
              onClick={() => c.send({ type: 'cancel', id: p.id, index: i })}
            >
              {icon(kind, f)}
              {amount > 1 && <b>×{amount}</b>}
              <X />
            </button>
          )
        })}
      </div>
    </div>
  )
}
