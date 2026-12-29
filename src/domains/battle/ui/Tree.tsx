import { useState } from 'react'
import {
  buildings,
  ages,
  stats,
  local,
  offered,
  houses,
  advances,
  isTroop,
  resources,
  product,
  type Faction,
  type Entry,
  type Product,
  type Building,
} from '../catalog'
import { icon, Portrait } from './Commands'
import { Crest } from './Setup'

type Focus = { building: Building; item?: Product; age: number }
export function Tree({ house, faction }: { house: number; faction?: Faction }) {
  const [h, choose] = useState(house)
  const [focus, set] = useState<Focus>({ building: 'keep', item: houses[house].elite, age: 2 })
  const elite = houses[h].elite
  const look = { house: h, research: [] }
  const entries = (k: Building) => offered(k, h).filter((p) => p !== 'advance')
  const { building: k, age } = focus
  const item = k === 'keep' && focus.item ? elite : focus.item
  const s: Entry = item ? product(item, age, h) : local(k, h)
  const unit = item ? (isTroop(item) ? stats[item] : undefined) : stats[k]
  const done = !!(item && !isTroop(item) && faction?.research.includes(item))
  const detail = item
    ? isTroop(item)
      ? 'Trained at '
      : 'Researched at '
    : k === 'hall'
      ? 'Start with one. Villagers can build more.'
      : 'Built by villagers'
  return (
    <>
      <h2>Tech Tree</h2>
      {!faction && (
        <div className="tabs treeHouses">
          {houses.map((o, i) => (
            <button
              key={o.name}
              aria-pressed={h === i}
              onClick={() => {
                choose(i)
                if (item && !offered(k, i).includes(item)) set({ building: 'keep', item: houses[i].elite, age: 2 })
              }}
            >
              <Crest house={i} />
              {o.name}
            </button>
          ))}
        </div>
      )}
      <div className="treeLayout">
        <div className="scrollTree">
          <div className="treeGrid">
            {ages.map((name, a) => (
              <div key={name} className="treeBranch">
                <div className={'era ' + (faction?.age === a ? 'current' : '')}>
                  <b>{name}</b>
                  {a > 0 && (
                    <small>
                      {resources
                        .filter((r) => advances[a - 1].cost[r])
                        .map((r) => advances[a - 1].cost[r] + ' ' + r)
                        .join(' · ')}
                    </small>
                  )}
                  {!a && <small>Starting age</small>}
                </div>
                {buildings.map((building) => {
                  const row = entries(building).filter((p) => product(p, a).age === a)
                  if (!row.length && a !== stats[building].age) return null
                  return (
                    <div className="treeCell" key={building}>
                      <button
                        className="producer"
                        aria-pressed={building === k && !item && age === a}
                        onClick={() => set({ building, age: stats[building].age })}
                      >
                        <Portrait kind={building} age={faction?.age} f={look} />
                        {local(building, h).name}
                      </button>
                      {row.map((p) => (
                        <button
                          key={p}
                          className={'technology ' + (!isTroop(p) && faction?.research.includes(p) ? 'known' : '')}
                          aria-pressed={p === item}
                          title={product(p, a, h).name}
                          onClick={() => set({ building, item: p, age: a })}
                        >
                          {icon(p)}
                          {product(p, a, h).name}
                        </button>
                      ))}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
        <aside className="techDetail">
          <div className="medallion">{item ? icon(item) : <Portrait kind={k} age={faction?.age} f={look} />}</div>
          <h3>{s.name}</h3>
          <b>
            {ages[age]} Age{done ? ' · Researched' : s.seconds ? ' · ' + s.seconds + 's' : ''}
          </b>
          <p>
            {detail}
            {item && local(k, h).name}
          </p>
          <p>{s.description}</p>
          {unit && (
            <p>
              {unit.hp} HP
              {unit.power > 0 && (
                <>
                  {' '}
                  · {unit.power} ATK · {unit.range} range
                </>
              )}
            </p>
          )}
          <b>
            {resources
              .filter((r) => s.cost[r])
              .map((r) => s.cost[r] + ' ' + r)
              .join(' · ')}
          </b>
        </aside>
      </div>
    </>
  )
}
