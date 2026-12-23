import { useMemo } from 'react'
import { looks } from './terrain'
import { type Commander, houses, maps, regions, sizes, starts, stats, type Options } from '../catalog'
import { crossings, river, worldWidth, worldHeight, deposits } from '../world'
export function Crest({ house }: { house: number }) {
  // The second sheet holds Enzo, Thornwood, Highmoor and Duskhaven.
  const cell = [0, 1, 2, 1, 2, 3, 0][house]
  const style =
    house > 2
      ? { background: `url(/art/blazons.webp) ${(cell % 2) * 100}% ${cell > 1 ? 100 : 0}% / 200% 200% no-repeat` }
      : { backgroundPosition: cell * 50 + '% center' }
  return <i className="crest" style={style} />
}
type View = { map: number; size?: number; count?: number; players?: Commander[] }
export function MapView({ map, size = 0, count = 2, players }: View) {
  const board = useMemo(
    () => ({
      options: {
        map,
        seed: 0,
        size,
        difficulty: 'Duel' as const,
        players:
          players?.length && players.length >= 2
            ? players
            : Array.from({ length: count }, (_, i) => ({ name: '', house: 0, team: (i % 2) + 1 })),
      },
    }),
    [map, size, count, players],
  )
  const H = worldHeight(board)
  const W = worldWidth(board)
  const paths = useMemo(() => {
    const dots = ['', '', '', '']
    for (const d of deposits(board)) {
      const i = ['wood', 'stone', 'gold', 'food'].indexOf(d.key)
      dots[i] += 'M' + Math.round(d.x) + ' ' + Math.round(d.y) + 'h1'
    }
    return dots
  }, [board])
  const water = Array.from({ length: H / 40 + 2 }, (_, i) => river(i * 40, board) + ',' + i * 40).join(' ')
  return (
    <svg className="preview" viewBox={'0 0 ' + W + ' ' + H} aria-hidden="true">
      <rect width={W} height={H} fill={looks[map].map} />
      {paths.map((d, i) => (
        <path
          key={i}
          d={d}
          stroke={[looks[map].tree, '#d5ceab', '#ffd568', '#b43621'][i]}
          strokeLinecap="round"
          strokeWidth={i ? 55 : 112}
        />
      ))}
      <polyline points={water} fill="none" stroke={looks[map].river[6]} strokeWidth={245} />
      <polyline points={water} fill="none" stroke={looks[map].river[4]} strokeWidth={161} />
      {crossings(board).map((y) => (
        <g key={y}>
          <rect
            x={river(y, board) - 170}
            y={y - 68}
            width="340"
            height="136"
            fill="#e4bf7b"
            stroke="#533318"
            strokeWidth="31"
          />
        </g>
      ))}
    </svg>
  )
}
export function RandomMap({ setMap }: { setMap: (n: number) => void }) {
  return <button onClick={() => setMap(Math.floor(Math.random() * maps.length))}>Surprise me</button>
}
export function SizeTabs({ size, setSize }: { size: number; setSize: (n: number) => void }) {
  return (
    <>
      <h3>Map size</h3>
      <div className="tabs">
        {sizes.map((s, i) => (
          <button key={s} aria-pressed={size === i} onClick={() => setSize(i)}>
            {s}
          </button>
        ))}
      </div>
      <p className="hint">Each match has new land. Every size also grows with the number of commanders.</p>
    </>
  )
}
type Props = {
  solo: boolean
  house: number
  map: number
  size: number
  start: Options['start']
  setMap: (n: number) => void
  setSize: (n: number) => void
  choose: (n: number) => void
  setStart: (s: (typeof starts)[number]) => void
}
export function Setup({ solo, house, map, size, start, setMap, setSize, choose, setStart }: Props) {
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
            <MapView map={i} size={size} />
            <span>
              {name}
              <small>{regions[i].text}</small>
            </span>
          </button>
        ))}
        <RandomMap setMap={setMap} />
      </div>
      <SizeTabs size={size} setSize={setSize} />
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
          ? 'Four idle villagers, a hall and a Pathfinder. Scout to find enemy towns.'
          : start === 'Town'
            ? 'Four idle villagers, a mill, barracks and a small guard.'
            : start === 'Imperial'
              ? 'A veteran army, trebuchet and enough stone to raise a Sunspire.'
              : 'Crown Age with a citadel, siege ram and a standing army.'}
      </p>
    </>
  )
}
