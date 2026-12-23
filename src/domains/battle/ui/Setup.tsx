import { useMemo } from 'react'
import { colors, type Commander, houses, maps, starts, stats, type Options } from '../catalog'
import { crossings, river, W, worldHeight, home, deposits } from '../world'
export function Crest({ house }: { house: number }) {
  // Houses 3 to 5 reuse the painted crests in another color.
  const style =
    house === 6
      ? { background: 'url(/art/enzo.svg) center/contain no-repeat' }
      : { backgroundPosition: (house % 3) * 50 + '% center', filter: house > 2 ? 'hue-rotate(110deg)' : undefined }
  return <i className="crest" style={style} />
}
export function MapView({ map, count = 2, players }: { map: number; count?: number; players?: Commander[] }) {
  const board = useMemo(
    () => ({
      options: {
        map,
        difficulty: 'Duel' as const,
        players:
          players?.length && players.length >= 2
            ? players
            : Array.from({ length: count }, (_, i) => ({ name: '', house: 0, team: (i % 2) + 1 })),
      },
    }),
    [map, count, players],
  )
  const H = worldHeight(board)
  const camps = board.options.players.map((_, i) => home(i, board))
  const paths = useMemo(() => {
    const dots = ['', '', '', '']
    for (const d of deposits(board)) {
      const i = ['wood', 'stone', 'gold', 'food'].indexOf(d.key)
      dots[i] += 'M' + Math.round(d.x) + ' ' + Math.round(d.y) + 'h1'
    }
    return dots
  }, [board])
  const water = Array.from({ length: H / 40 + 2 }, (_, i) => river(i * 40) + ',' + i * 40).join(' ')
  return (
    <svg className="preview" viewBox={'0 0 ' + W + ' ' + H} aria-hidden="true">
      <rect width={W} height={H} fill={['#899452', '#b39554', '#63785e'][map]} />
      {paths.map((d, i) => (
        <path
          key={i}
          d={d}
          stroke={[['#37492b', '#813e19', '#1d3c36'][map], '#d5ceab', '#ffd568', '#b43621'][i]}
          strokeLinecap="round"
          strokeWidth={i ? 55 : 112}
        />
      ))}
      <polyline points={water} fill="none" stroke="#2a5968" strokeWidth={245} />
      <polyline points={water} fill="none" stroke="#518b94" strokeWidth={161} />
      {crossings(board).map((y) => (
        <g key={y}>
          <path
            d={camps.map((p) => 'M' + p.x + ' ' + p.y + ' L' + river(y) + ' ' + y).join(' ')}
            fill="none"
            stroke="#ebc789"
            strokeWidth={54}
          />
          <rect
            x={river(y) - 170}
            y={y - 68}
            width="340"
            height="136"
            fill="#e4bf7b"
            stroke="#533318"
            strokeWidth="31"
          />
        </g>
      ))}
      {camps.map((camp, side) => (
        <circle key={side} cx={camp.x} cy={camp.y} r="136" strokeWidth="52" stroke="#ffe7b1" fill={colors[side]} />
      ))}
    </svg>
  )
}
type Props = {
  solo: boolean
  house: number
  map: number
  start: Options['start']
  setMap: (n: number) => void
  choose: (n: number) => void
  setStart: (s: (typeof starts)[number]) => void
}
export function Setup({ solo, house, map, start, setMap, choose, setStart }: Props) {
  const houseData = houses[house]
  return (
    <>
      <h3>Your house</h3>
      <div className="tabs banners">
        {houses.map((h, i) => (
          <button key={h.name} onClick={() => choose(i)} aria-pressed={house === i}>
            <Crest house={i} />
            {h.name}
          </button>
        ))}
      </div>
      <p className="hint">
        <b>{stats[houseData.elite].name}</b> · {houseData.bonus}
      </p>
      <h3>{solo ? 'Battlefield' : 'Host battlefield'}</h3>
      <div className="tabs maps">
        {maps.map((name, i) => (
          <button key={name} onClick={() => setMap(i)} aria-pressed={map === i}>
            <MapView map={i} />
            <span>
              {name}
              <small>{['Two bridges', 'One bridge', 'Three bridges'][i]}</small>
            </span>
          </button>
        ))}
      </div>
      <h3>{solo ? 'Starting settlement' : 'Host settlement'}</h3>
      <div className="tabs">
        {starts.map((s) => (
          <button key={s} aria-pressed={start === s} onClick={() => setStart(s)}>
            {s}
          </button>
        ))}
      </div>
      <p className="hint">
        {start === 'Frontier'
          ? 'A hall, three villagers and a Pathfinder. Build from scratch.'
          : start === 'Town'
            ? 'A working village with a mill, barracks and a small guard.'
            : start === 'Imperial'
              ? 'A veteran army, trebuchet and enough stone to raise a Sunspire.'
              : 'Crown Age with a citadel, siege ram and a standing army.'}
      </p>
    </>
  )
}
