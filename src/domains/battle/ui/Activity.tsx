import { House } from 'lucide-react'
import {
  allied,
  heroes,
  heroLevel,
  training,
  isTroop,
  local,
  maxHp,
  monumentTicks,
  product,
  stats,
} from '../catalog'
import { Inventory } from './Inventory'
import { construction } from '../economy'
import type { Control } from './control'
import { MissionNote } from './Campaign'
import { icon, Portrait } from './Commands'

function HeroIcon({ c }: { c: Control }) {
  const { b, side, hero } = c
  const f = b.factions[side]
  const hall = c.heroHall
  if (!hero && (f.age < stats.hero.age || !hall || f.defeated)) return null
  const place = hall?.queue.indexOf('hero') ?? -1
  const { name, skills } = heroes[f.house]
  // Show the shortest wait among the skills that the hero knows.
  const known = skills.filter((_, i) => training[i].level <= heroLevel(f))
  const waits = known.map((_, i) => Math.max(0, Math.ceil(((hero?.rest?.[i] ?? 0) - b.tick) / 10)))
  const wait = Math.min(...waits)
  const { food, gold } = stats.hero.cost
  const life = hero ? hero.hp / maxHp(b, hero) : place ? 0 : hall!.training / stats.hero.seconds
  const label = hero
    ? `${name} · Level ${heroLevel(f)} · ${Math.ceil(hero.hp)} HP · ${known.map((s, i) => `${s.name} (${training[i].key}) ${waits[i] ? 'in ' + waits[i] + 's' : 'ready'}`).join(' · ')}`
    : place >= 0
      ? name + ' is on the way'
      : `Call ${name} · ${food} food, ${gold} gold`
  const state = !hero ? 'away' : b.tick - (hero.hit ?? -100) < 10 ? 'hurt' : wait > 0 ? '' : 'ready'
  return (
    <button
      className={'heroIcon ' + state}
      title={label}
      aria-label={label}
      onClick={() => {
        if (hero) c.selectHero()
        else if (place < 0) c.callHero()
      }}
    >
      <Portrait kind="hero" f={f} />
      <b>{heroLevel(f)}</b>
      {hero ? wait > 0 && <em>{wait}</em> : <em>{place < 0 ? 'Call' : place ? 'Queued' : 'Coming'}</em>}
      <span className={hero && life < 0.35 ? 'low' : ''} style={{ width: life * 100 + '%' }} />
    </button>
  )
}
export function Activity({ c }: { c: Control }) {
  const { b, side } = c
  const busy = c.mine.filter((p) => p.queue.length || p.progress < 1)
  const { age, house } = b.factions[side]
  return (
    <>
      <HeroIcon c={c} />
      {(c.hero || !!b.factions[side].items?.length) && <Inventory c={c} />}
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
