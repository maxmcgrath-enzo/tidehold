import { useMemo } from 'react'
import { looks } from './terrain'
import { type Commander, houses, layouts, maps, regions, sizes, starts, stats, type Options } from '../catalog'
import { crossings, ground, river, worldWidth, worldHeight, deposits } from '../world'
export function Crest({ house }: { house: number }) {
  // The second sheet holds Enzo, Thornwood, Highmoor and Duskhaven.
  const cell = [0, 1, 2, 1, 2, 3, 0][house]
  const style =
    house > 2
      ? { background: `url(/art/blazons.webp) ${(cell % 2) * 100}% ${cell > 1 ? 100 : 0}% / 200% 200% no-repeat` }
      : { backgroundPosition: cell * 50 + '% center' }
  return <i className="crest" style={style} />
}
type View = { map: number; layout?: number; size?: number; count?: number; players?: Commander[] }
export function MapView({ map, layout = 0, size = 0, count = 2, players }: View) {
  const board = useMemo(
    () => ({
      options: {
        map,
        layout,
        seed: 0,
        size,
        difficulty: 'Duel' as const,
        players:
          players?.length && players.length >= 2
            ? players
            : Array.from({ length: count }, (_, i) => ({ name: '', house: 0, team: (i % 2) + 1 })),
      },
    }),
    [map, layout, size, count, players],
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
  const tiles = ground(board)
  const rock = tiles?.rock
  // One line for each run of closed ground in a row.
  const closed = useMemo(() => {
    const tiles = ground(board)
    if (!tiles) return
    let d = ''
    for (let y = 30; y < worldHeight(board); y += 60)
      for (let x = 30, from = -1; x < worldWidth(board) + 60; x += 60) {
        const wet = x < worldWidth(board) && tiles.gap({ x, y }) <= 0
        if (wet && from < 0) from = x
        if (!wet && from >= 0) {
          d += 'M' + (from - 30) + ' ' + y + 'H' + (x - 30)
          from = -1
        }
      }
    return d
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
      {closed !== undefined ? (
        <path d={closed} stroke={rock ? looks[map].rock : looks[map].river[4]} strokeWidth={62} />
      ) : (
        <>
          <polyline points={water} fill="none" stroke={looks[map].river[6]} strokeWidth={245} />
          <polyline points={water} fill="none" stroke={looks[map].river[4]} strokeWidth={161} />
        </>
      )}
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
type LandProps = {
  map: number
  layout: number
  size: number
  setMap: (n: number) => void
  setLayout: (n: number) => void
  setSize: (n: number) => void
}
// The region, the shape and the size of the land. The pictures always show a small map, because they must be fast.
export function LandTabs({ map, layout, size, setMap, setLayout, setSize }: LandProps) {
  const random = (n: number) => Math.floor(Math.random() * n)
  return (
    <>
      <div className="tabs maps">
        {maps.map((name, i) => (
          <button key={name} onClick={() => setMap(i)} aria-pressed={map === i}>
            <MapView map={i} />
            <span>
              {name}
              <small>{regions[i].text}</small>
            </span>
          </button>
        ))}
        <button
          onClick={() => {
            setMap(random(maps.length))
            setLayout(random(layouts.length))
          }}
        >
          Surprise me
        </button>
      </div>
      <h3>Shape of the land</h3>
      <div className="tabs maps layouts">
        {layouts.map(({ name, text }, i) => (
          <button key={name} onClick={() => setLayout(i)} aria-pressed={layout === i}>
            <MapView map={map} layout={i} />
            <span>
              {name}
              <small>{text}</small>
            </span>
          </button>
        ))}
      </div>
      <SizeTabs size={size} setSize={setSize} />
    </>
  )
}
function SizeTabs({ size, setSize }: { size: number; setSize: (n: number) => void }) {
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
type Props = LandProps & {
  solo: boolean
  house: number
  start: Options['start']
  choose: (n: number) => void
  setStart: (s: (typeof starts)[number]) => void
}
export function Setup({ solo, house, start, choose, setStart, ...land }: Props) {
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
      <LandTabs {...land} />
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
