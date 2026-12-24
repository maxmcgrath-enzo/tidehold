import { items, maxItems, usable } from '../catalog'
import type { Control } from './control'
import { Icon } from './Commands'

export function Inventory({ c }: { c: Control }) {
  const own = c.b.factions[c.side].items ?? []
  return (
    <div className="items" aria-label="Inventory">
      {Array.from({ length: maxItems }, (_, slot) => {
        const item = items[own[slot]]
        if (!item)
          return (
            <span key={slot}>
              <span className="tip">Empty slot. Creature camps drop items, and a market sells them.</span>
            </span>
          )
        return (
          <button
            key={slot}
            className={usable(item) ? 'usable' : ''}
            aria-label={item.name + ' · ' + item.text}
            onClick={() => c.item(slot, 'use')}
            onContextMenu={(e) => {
              e.preventDefault()
              c.item(slot, 'drop')
            }}
          >
            <Icon item={own[slot]} />
            <kbd>{slot + 1}</kbd>
            <span className="tip">
              <b>{item.name}</b>
              {item.text}.
              <em>{usable(item) ? `Click or Alt+${slot + 1} to use it once. ` : ''}Right-click to drop it.</em>
            </span>
          </button>
        )
      })}
    </div>
  )
}
