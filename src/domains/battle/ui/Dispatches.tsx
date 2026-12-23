import { useState } from 'react'
import { Flag, Users, ChevronDown } from 'lucide-react'
import { allied, colors, resources, score } from '../catalog'
import type { Control } from './control'
import { Sprite } from './Commands'

export function Dispatches({ c }: { c: Control }) {
  const { b, side } = c
  const players = b.options.players
  const [collapsed, toggle] = useState(false)
  const [gift, select] = useState<number>()
  const news = b.reports
    ?.filter((e) => e.side === side || (e.type !== 'news' && allied(b, e.side, side)))
    .slice(-4)
    .reverse()
  const team = players?.some((_, i) => i !== side && allied(b, i, side))
  const lost = b.factions[side].defeated
  return (
    <>
      <div className="dispatches">
        {news?.map((e, i) => (
          <button
            className={e.type}
            key={i}
            title={e.unitId ? 'Find trained unit' : 'Go to event'}
            onClick={() => {
              const unit = e.unitId && c.mine.find((p) => p.id === e.unitId)
              const at = unit || e
              if (unit) c.choose([unit])
              c.field?.pan(at.x, at.y)
              c.render()
            }}
          >
            {e.side !== side && <strong style={{ color: colors[e.side] }}>{players?.[e.side].name} · </strong>}
            {e.message}
          </button>
        ))}
      </div>
      {players && (
        <aside className="standings">
          <div className="rankHead">
            <button onClick={() => toggle(!collapsed)}>
              <Users size={16} />
              Players <ChevronDown size={14} />
            </button>
            {team && !lost && (
              <button title="Signal allies on the map (L)" onClick={() => c.aim('signal')}>
                <Flag size={15} />
                Ping
              </button>
            )}
          </div>
          {!collapsed && (
            <>
              {players.map((p, i) => {
                const ally = allied(b, i, side)
                const out = b.factions[i].defeated
                const hall = c.field?.things.find((t) => 'kind' in t && t.side === i && t.kind === 'hall')
                return (
                  <button
                    key={i}
                    disabled={!hall}
                    className={'scoreLine' + (out ? ' out' : '')}
                    style={{ color: colors[i] }}
                    title={
                      out
                        ? 'Eliminated'
                        : i === side
                          ? 'Your settlement'
                          : ally
                            ? 'Center on ally and send resources'
                            : hall
                              ? 'Last scouted Town Hall'
                              : 'Scout to locate this town'
                    }
                    onClick={() => {
                      if (hall) c.field?.pan(hall.x, hall.y)
                      select(!lost && !out && i !== side && ally && i !== gift ? i : undefined)
                    }}
                  >
                    <small>{p.team ? 'T' + p.team : '—'}</small>
                    <b>
                      {p.name}
                      {side === i ? ' · You' : ''}
                    </b>
                    <span>{out ? 'Out' : score(b.factions[i])}</span>
                  </button>
                )
              })}
              {gift !== undefined && !lost && !b.factions[gift].defeated && (
                <div className="aidBox">
                  Send 100 to {players[gift].name}
                  <div>
                    {resources.map((key, i) => (
                      <button
                        key={key}
                        title={'Send 100 ' + key}
                        onClick={() => c.send({ type: 'aid', recipient: gift, key })}
                      >
                        <Sprite sheet="supplies" index={i} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {lost && <p>Eliminated · Watching allies</p>}
            </>
          )}
        </aside>
      )}
    </>
  )
}
