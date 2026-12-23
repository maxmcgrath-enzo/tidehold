import {
  type Battle,
  items,
  maxItems,
  type Piece,
  stats,
  reach,
  heroLevel,
  nextRank,
  pieceName,
  braced,
  lodging,
  occupants,
  charging,
  canGuard,
  allied,
} from '../catalog'
import { Sprite, Portrait, Action, Icon } from './Commands'
import type { Control } from './control'
import { deposits, type Deposit } from '../world'
import { resourceDetail, construction, capacity, cropSize, farmRate, preparation, staffed } from '../economy'
import { reload } from '../combat'

function occupation(b: Battle, p: Piece) {
  if (p.delivery || (p.returning && p.order?.type === 'target')) return 'Delivering'
  if (!p.order) return 'Idle'
  if (p.order.type !== 'target') return 'Moving'
  const id = p.order.id,
    d = deposits(b)[-id - 1]
  if (d) {
    if (!p.working) return 'To ' + (d.sprite >= 6 ? 'game' : d.key)
    if (preparation(b, d))
      return (d.key === 'wood' ? 'Felling' : 'Hunting') + ' · ' + preparation(b, d).toFixed(1) + 's'
    if (d.key === 'food') return d.sprite >= 6 ? 'Butchering' : 'Foraging'
    return d.key === 'wood' ? 'Chopping' : 'Mining'
  }
  const target = b.pieces.find((q) => q.id === id)
  if (!target) return 'Idle'
  if (target.side !== p.side) return 'Fighting'
  if (target.progress < 1) return 'Building ' + pieceName(b, target)
  return target.kind === 'farm'
    ? target.sowing
      ? 'Sowing'
      : target.crop === 0
        ? 'Fallow'
        : p.working
          ? 'Reaping'
          : 'To field'
    : 'Repairing'
}
export function Status({ b, p }: { b: Battle; p: Piece }) {
  const f = b.factions[p.side]
  if (p.progress < 1) {
    const { assigned: crew, active, seconds, queued } = construction(b, p)
    return (
      <small>
        {Math.floor(100 * p.progress)}% ·{' '}
        {active
          ? active + ' building · ' + seconds + 's'
          : crew
            ? crew + ' en route'
            : queued
              ? 'Queued'
              : 'Paused'}
      </small>
    )
  }
  if (p.kind === 'farm')
    return (
      <small>
        {p.sowing
          ? 'Sowing · ' + Math.ceil(p.sowing / 10) + 's'
          : p.crop === 0
            ? 'Fallow'
            : Math.ceil(p.crop ?? cropSize) + ' food · ' + farmRate(b, p).toFixed(1) + '/s'}
        <br />
        {staffed(b, p) ? '1 farmer · harvest rate' : 'Unstaffed'}
      </small>
    )
  if (p.kind === 'worker')
    return (
      <small>
        {occupation(b, p)}
        {p.cargo && (
          <>
            {' '}
            · {Math.floor(p.cargo.amount)}/{capacity(f)} {p.cargo.key}
          </>
        )}
        {!!p.next?.length && <> · {p.next.length} queued</>}
      </small>
    )
  const inside = lodging[p.kind] ? occupants(b, p).length : 0
  if (inside)
    return (
      <small>
        {inside} / {lodging[p.kind]} inside{p.kind !== 'ram' && ' · more attack'}
      </small>
    )
  if (p.kind === 'hero') {
    const next = nextRank(f)
    return (
      <>
        <small>
          Level {heroLevel(f)} · {next ? (f.valor ?? 0) + ' / ' + next + ' XP' : 'highest level'}
        </small>
        <div className="items" aria-label="Inventory">
          {Array.from({ length: maxItems }, (_, i) => {
            const item = f.items?.[i]
            if (item === undefined) return <span key={i} title="Empty slot. Creature camps drop items." />
            const { name, text } = items[item]
            return (
              <span key={i} role="img" aria-label={name + ' · ' + text}>
                <Icon item={item} />
                <span className="tip">
                  <b>{name}</b>
                  {text}
                </span>
              </span>
            )
          })}
        </div>
      </>
    )
  }
  if (p.windup)
    return (
      <small>
        {stats[p.kind].range < 100 ? 'Striking' : 'Aiming'} · {((p.windup.release - b.tick) / 10).toFixed(1)}s
      </small>
    )
  if (charging(p)) return <small>Charging · +50% vs troops</small>
  if (p.scout) return <small>Exploring</small>
  if (canGuard(p.kind) && p.order?.type === 'target') {
    const id = p.order.id
    const ward = b.pieces.find((q) => q.id === id)
    if (ward && allied(b, p.side, ward.side)) return <small>Guarding {pieceName(b, ward)}</small>
  }
  if (p.order?.type === 'target' && !stats[p.kind].speed) return <small>Focusing fire</small>
  if (p.rallyNode) return <small>Rally · Gather {deposits(b)[-p.rallyNode - 1]?.key}</small>
  if (p.rally) return <small>Rally point set</small>
  if (p.setup)
    return (
      <small>
        {p.deployed ? 'Packing' : 'Deploying'} · {Math.ceil(p.setup / 10)}s
      </small>
    )
  if (p.next?.length) return <small>{p.next.length} orders queued</small>
  if (p.order?.type === 'patrol') return <small>Patrolling</small>
  if (braced(p)) return <small>Braced · +50% vs riders</small>
  if (!stats[p.kind].power) return null
  return (
    <small>
      {p.order?.type === 'bombard'
        ? 'Bombarding'
        : p.kind === 'trebuchet'
          ? p.deployed
            ? 'Deployed'
            : 'Packed'
          : p.stance === 'Hold'
            ? 'Holding'
            : reach(b, p) + ' range'}{' '}
      · {p.cooldown > 0 ? p.cooldown.toFixed(1) + 's' : reload(b, p).toFixed(1) + 's / hit'}
    </small>
  )
}

export function Supplies({ c, node }: { c: Control; node: Deposit }) {
  const { b, side } = c
  const { assigned, active, drop, rate, left, prep } = resourceDetail(b, side, node)
  const timber = node.key === 'wood' && !prep
  const game = node.sprite >= 6
  const stock = game && !prep
  const name = timber
    ? 'Felled timber'
    : stock
      ? 'Provisions'
      : node.sprite < 3 && b.options.map > 2
        ? 'Tree'
        : ['Oak', 'Pine', 'Maple', 'Berries', 'Stone', 'Gold', 'Stag', 'Sheep', 'Boar'][node.sprite]
  const age = b.factions[side].age
  return (
    <>
      <div className="portrait">
        <Sprite
          sheet={timber || stock ? 'trades' : game ? 'frontier' : 'wilds'}
          index={timber ? 1 : stock ? 2 : node.sprite % 6}
        />
        <div>
          <h3>{name}</h3>
          <div className="bar">
            <div style={{ width: (100 * left) / node.amount + '%', background: '#d8a24f' }} />
          </div>
          <small>
            {Math.ceil(left)} / {node.amount} {node.key}
          </small>
          <small>
            {prep
              ? (game ? 'Hunt' : 'Felling') + ' · ' + prep.toFixed(1) + 's'
              : rate.toFixed(1) + ' / sec per worker'}
          </small>
        </div>
      </div>
      <div className="commands">
        <div className="actionList">
          <Action age={age} label="Add worker" onClick={() => c.assignIdle(node)}>
            <Portrait kind="worker" />
          </Action>
          {drop && (
            <Action
              age={age}
              label="Drop-off"
              onClick={() => {
                c.choose([drop])
                c.field?.pan(drop.x, drop.y)
              }}
            >
              <Portrait kind={drop.kind} f={b.factions[side]} />
            </Action>
          )}
          <span className="structure">
            {assigned} assigned
            <br />
            {active} harvesting
          </span>
        </div>
      </div>
    </>
  )
}
