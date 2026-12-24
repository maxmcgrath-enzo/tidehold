import { House } from 'lucide-react'
import { allied, isTroop, local, monumentTicks, product } from '../catalog'
import { construction } from '../economy'
import type { Control } from './control'
import { MissionNote } from './Campaign'
import { icon, Portrait } from './Commands'

export function Activity({ c }: { c: Control }) {
  const { b, side } = c
  const busy = c.mine.filter((p) => p.queue.length || p.progress < 1)
  const { age, house } = b.factions[side]
  return (
    <>
      <div className="activity">
        {busy.slice(0, 7).map((p) => {
          const k = p.queue[0]
          const s = k ? product(k, age, house) : local(p.kind, house)
          const fraction = k ? p.training / s.seconds : p.progress
          const site = k ? undefined : construction(b, p)
          const waiting = k && isTroop(k) && fraction >= 1
          const name =
            s.name +
            ' · ' +
            (waiting
              ? 'Waiting for housing'
              : site && !site.seconds
                ? site.assigned
                  ? 'En route'
                  : site.queued
                    ? 'Queued'
                    : 'Paused'
                : (site?.seconds ?? Math.ceil((1 - fraction) * s.seconds)) + 's')
          return (
            <button
              className={waiting ? 'housingAlert' : ''}
              title={name}
              key={p.id}
              aria-label={name}
              onClick={() => {
                c.choose([p])
                c.field?.pan(p.x, p.y)
              }}
            >
              {waiting ? (
                <House size={21} />
              ) : k ? (
                icon(k, b.factions[side])
              ) : (
                <Portrait kind={p.kind} f={b.factions[side]} />
              )}
              {p.queue.length > 1 && <b>{p.queue.length}</b>}
              <span style={{ width: fraction * 100 + '%' }} />
            </button>
          )
        })}
      </div>
      <div className="countdown">
        {b.mission && <MissionNote b={b} onHint={(s) => c.notify(s)} />}
        {b.pieces
          .filter((p) => p.kind === 'monument' && p.progress === 1)
          .map((p) => {
            const t = Math.ceil((monumentTicks - (p.triumph ?? 0)) / 10)
            return (
              <button
                key={p.id}
                className={allied(b, p.side, side) ? 'defend' : 'besiege'}
                disabled={!c.field?.things.some((t) => t.id === p.id)}
                onClick={() => c.field?.pan(p.x, p.y)}
              >
                <Portrait kind="monument" />
                <span>{allied(b, p.side, side) ? 'Defend' : 'Destroy'} Sunspire</span>
                <b>
                  {Math.floor(t / 60)}:{String(t % 60).padStart(2, '0')}
                </b>
              </button>
            )
          })}
      </div>
    </>
  )
}
