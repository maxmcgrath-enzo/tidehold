import { type Battle, type Piece, stats, reach, pieceName } from '../catalog'
import { deposits } from '../world'
import { construction, capacity, cropSize, farmRate, preparation, staffed } from '../economy'
import { reload } from '../combat'

function occupation(b: Battle, p: Piece) {
  if (p.delivery || (p.returning && p.order?.type === 'target' && p.order.id < 0)) return 'Delivering'
  if (!p.order) return 'Idle'
  if (p.order.type !== 'target') return 'Moving'
  const id = p.order.id,
    d = deposits(b)[-id - 1]
  if (d) {
    if (!p.working) return 'To ' + (d.sprite >= 6 ? 'game' : d.key)
    if (preparation(b, d)) return d.key === 'wood' ? 'Felling' : 'Hunting'
    if (d.key === 'food') return d.sprite >= 6 ? 'Butchering' : 'Foraging'
    return d.key === 'wood' ? 'Chopping' : 'Mining'
  }
  const target = b.pieces.find((q) => q.id === id)
  if (!target) return 'Idle'
  if (target.side !== p.side) return 'Fighting'
  if (target.progress < 1) return 'Building ' + pieceName(b, target)
  return target.kind === 'farm' ? 'Farming' : 'Repairing'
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
        {staffed(b, p) ? '1 farmer' : 'Unstaffed'}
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
  if (p.kind === 'hall' && f.alarm)
    return <small>{b.pieces.filter((q) => q.side === p.side && q.sheltered).length} sheltered</small>
  if (p.scout) return <small>Exploring</small>
  if (p.order?.type === 'target' && !stats[p.kind].speed) return <small>Focusing fire</small>
  if (p.rally) return <small>Rally point set</small>
  if (p.setup)
    return (
      <small>
        {p.deployed ? 'Packing' : 'Deploying'} · {Math.ceil(p.setup / 10)}s
      </small>
    )
  if (p.next?.length) return <small>{p.next.length} orders queued</small>
  if (p.order?.type === 'patrol') return <small>Patrolling</small>
  if (p.kind === 'pike' && p.holding) return <small>Braced · +50% vs riders</small>
  if (!stats[p.kind].power) return null
  return (
    <small>
      {p.order?.type === 'bombard'
        ? 'Bombarding'
        : p.kind === 'trebuchet'
          ? p.deployed
            ? 'Deployed'
            : 'Packed'
          : p.holding
            ? 'Holding'
            : reach(b, p) + ' range'}{' '}
      · {p.cooldown > 0 ? p.cooldown.toFixed(1) + 's' : reload(b, p).toFixed(1) + 's / hit'}
    </small>
  )
}
