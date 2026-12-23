import { useMemo } from 'react'
import { houses, maps, starts, stats, type Options } from '../catalog'
import { crossings, river, W, H, home, deposits } from '../world'
export function Crest({ house }: { house: number }) {
  return <i className="crest" style={{ backgroundPosition: house * 50 + '% center' }} />
}
function MapView({ map }: { map: number }) {
  const paths = useMemo(() => {
    const dots = ['', '', '', '']
    for (const d of deposits({ options: { map, difficulty: 'Duel' } })) {
      const i = ['wood', 'stone', 'gold', 'food'].indexOf(d.key)
      dots[i] += 'M' + Math.round(d.x) + ' ' + Math.round(d.y) + 'h1'
    }
    return dots
  }, [map])
  const water = Array.from({ length: 74 }, (_, i) => river(i * 40) + ',' + i * 40).join(' ')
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
      {crossings(map).map((y) => (
        <g key={y}>
          <path
            d={'M825 1885 L' + river(y) + ' ' + y + ' L2775 995'}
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
      {([0, 1] as const).map((side) => (
        <circle
          key={side}
          cx={home(side).x}
          cy={home(side).y}
          r="136"
          strokeWidth="52"
          stroke="#ffe7b1"
          fill={side ? '#b73b28' : '#2565b5'}
        />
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
