'use client'
import { useEffect, useReducer, useRef, useState } from 'react'
import {
  Users,
  Castle,
  VolumeX,
  Volume2,
  Maximize,
  MousePointer2,
  MousePointerClick,
  Minimize,
  Menu,
  Pause,
  Play,
  Plus,
  Minus,
  Flag,
  Swords,
  X,
  PersonStanding,
  HelpCircle,
  BookOpen,
  BellRing,
} from 'lucide-react'
import { type AudioBus, type Session, exchange, RoomError } from './session'
import { Control } from './control'
import { Tree } from './Tree'
import { Crest } from './Setup'
import { Guide } from './Guide'
import {
  allied,
  colors,
  pieceName,
  damage,
  isMilitary,
  shrineOwner,
  resources,
  stats,
  population,
  houses,
  ages,
  isTroop,
  maps,
} from '../catalog'
import { remaining, W, worldHeight } from '../world'
import { Dispatches } from './Dispatches'
import { Activity } from './Activity'
import { Portrait, Sprite } from './Commands'
import { Selection } from './Selection'
import { canRally, gathersAtRally } from '../orders'
import { ledger } from '../economy'
import { followMouse, lockMouse, locked } from './mouse'
import './match.css'

type Props = {
  initial: Session
  sound: AudioBus
  toggleSound: () => void
  fullscreen: () => void
  exit: () => void
}
const time = (seconds: number) =>
  Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
export function Match({ initial, sound, toggleSound, fullscreen, exit }: Props) {
  const main = useRef<HTMLCanvasElement>(null),
    mini = useRef<HTMLCanvasElement>(null)
  const root = useRef<HTMLDivElement>(null),
    pointer = useRef<HTMLElement>(null)
  const [grab, setGrab] = useState(() => localStorage.getItem('tidehold-mouse') !== 'free')
  const [panel, show] = useState<'menu' | 'guide' | 'resign' | 'tree'>()
  const [manualPause, pause] = useState(false)
  const [, update] = useReducer((n) => n + 1, 0)
  const [c] = useState(() => new Control(initial, sound, update, () => show((p) => (p ? undefined : 'menu'))))
  const { b, side, view: v } = c,
    f = b.factions[side],
    pop = population(b, side)
  const online = !!initial.seat
  const done = online ? c.ended : b.winner !== undefined
  useEffect(() => {
    c.pause(!online && (!!panel || manualPause), !!panel)
  }, [c, panel, manualPause, online])
  useEffect(() => followMouse(root.current!, pointer.current!), [])
  useEffect(() => {
    if (locked() && (panel || done || !grab)) document.exitPointerLock()
  }, [panel, done, grab])
  useEffect(() => {
    void c
      .start(main.current!, mini.current!)
      .catch(() => c.notify('Could not load map. Reload the page to retry.'))
    const down = (e: KeyboardEvent) => c.key(e)
    const up = (e: KeyboardEvent) => c.keys.delete(e.key.toLowerCase())
    const size = () => {
      c.edge = { x: 0, y: 0 }
      c.field?.resize()
    }
    const move = (e: PointerEvent) => c.move(e)
    // Stop page zoom from a pinch and page history from a sideways swipe. React wheel listeners are passive.
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || !(e.target as Element).closest('.dialog, .standings, .shortcuts')) e.preventDefault()
    }
    // In fullscreen, let Esc cancel an order. A long press on Esc still leaves fullscreen.
    const { keyboard } = navigator as Navigator & {
      keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void }
    }
    const lock = () => {
      if (document.fullscreenElement) keyboard?.lock?.(['Escape']).catch(() => {})
    }
    lock()
    // In fullscreen, keep moving when the mouse goes on to a second monitor.
    const leave = () => {
      if (!document.fullscreenElement) c.edge = { x: 0, y: 0 }
    }
    const blur = () => {
      c.keys.clear()
      c.edge = { x: 0, y: 0 }
      c.save()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('wheel', wheel, { passive: false })
    document.addEventListener('fullscreenchange', lock)
    document.documentElement.addEventListener('mouseleave', leave)
    window.addEventListener('keyup', up)
    window.addEventListener('keydown', down)
    window.addEventListener('resize', size)
    window.addEventListener('pagehide', blur)
    window.addEventListener('blur', blur)
    return () => {
      c.stop()
      keyboard?.unlock?.()
      window.removeEventListener('pointermove', move)
      window.removeEventListener('wheel', wheel)
      document.removeEventListener('fullscreenchange', lock)
      document.documentElement.removeEventListener('mouseleave', leave)
      window.removeEventListener('keyup', up)
      window.removeEventListener('keydown', down)
      window.removeEventListener('resize', size)
      window.removeEventListener('pagehide', blur)
      window.removeEventListener('blur', blur)
    }
  }, [c])
  const mapDrag = useRef<number | null>(null)
  function mapMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const bounds = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - bounds.left) * W) / bounds.width,
      y = ((e.clientY - bounds.top) * worldHeight(b)) / bounds.height
    if (e.type === 'pointerdown') {
      if (e.button === 2 || v.march || v.mapAction) {
        mapDrag.current = null
        c.act({ x, y }, false, true, e.shiftKey)
        return
      }
      mapDrag.current = e.pointerId
    }
    if (e.buttons === 1 && mapDrag.current === e.pointerId) c.field?.pan(x, y)
    else if (!e.buttons) c.previewRally({ x, y })
  }
  async function leave() {
    if (initial.seat && !done) {
      try {
        await exchange('leave', initial.seat)
      } catch (error) {
        if (!(error instanceof RoomError)) {
          show(undefined)
          c.notify('Could not resign. Reconnect to try again.')
          return
        }
      }
    }
    c.save()
    exit()
  }
  const { jobs, income, carried } = ledger(b, side)
  const unit = c.selection[0]
  const hover = v.hover ? c.field?.things.find((p) => p.id === v.hover) : undefined
  const action =
    c.network ||
    c.message ||
    (v.mapAction === 'rally'
      ? 'Rally point · Choose a spot on the field or minimap'
      : v.mapAction === 'signal'
        ? 'Click the field or minimap to signal your team'
        : v.placing
          ? v.placing === 'wall'
            ? 'Drag a wall line · Shift to queue'
            : 'Place ' + stats[v.placing].name + ' · Shift to queue'
          : v.march
            ? v.march === 'bombard'
              ? 'Choose ground to bombard · Stop to cease fire'
              : v.march === 'patrol'
                ? 'Choose the far end of the patrol route'
                : 'Choose where to attack-move'
            : manualPause
              ? 'Paused'
              : null)
  return (
    <div
      ref={root}
      className="battle"
      data-side={side}
      onContextMenu={(e) => e.preventDefault()}
      // Keep focus off clicked buttons, or Space presses them again.
      onMouseDown={(e) => e.preventDefault()}
    >
      <canvas
        ref={main}
        className={'field ' + (v.placing || v.march || v.mapAction ? 'placing' : '')}
        aria-label="Battlefield"
        onPointerDown={(e) => {
          if (!locked()) e.currentTarget.setPointerCapture(e.pointerId)
          c.down(e.nativeEvent)
        }}
        onPointerUp={(e) => {
          c.up(e.nativeEvent)
          if (grab && e.pointerType === 'mouse' && !done) lockMouse(root.current!)
        }}
        onPointerLeave={() => {
          c.clearHover()
        }}
        onPointerCancel={() => {
          c.cancelDrag()
        }}
        onDoubleClick={() => c.double()}
        onWheel={(e) =>
          c.field?.scale(
            Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * (e.ctrlKey ? 0.01 : 0.001)),
            c.field.point(e.clientX, e.clientY),
          )
        }
      />
      {!c.field && <div className="loading">Preparing {maps[b.options.map]}…</div>}
      <div className="top">
        <button
          className="home"
          title={houses[f.house ?? 0].name + ' · Town Hall (H)'}
          aria-label="Town Hall"
          onClick={() => c.selectHome()}
        >
          <Crest house={f.house} />
        </button>
        <div className="stock">
          {resources.map((r, i) => (
            <span key={r} className="resource">
              <em>
                {r[0].toUpperCase() + r.slice(1)} · +{Math.floor(income[r])} in the last minute
                <br />
                {Math.floor(carried[r])} carried by villagers
              </em>
              <Sprite sheet="supplies" index={i} />
              <b>
                {Math.floor(f.stock[r])}
                <small>{jobs[r]} working</small>
              </b>
            </span>
          ))}
          <span title="Population">
            <Users />
            {pop.used}/{pop.limit}
          </span>
        </div>
        <button className="age" title="Tech Tree" onClick={() => show('tree')}>
          <span>{['I', 'II', 'III', 'IV'][f.age]}</span>
          {ages[f.age]} Age <BookOpen />
        </button>
        <div className="tools">
          <time>{time(b.tick / 10)}</time>
          {!online && (
            <>
              <button
                title="Game speed"
                onClick={() => {
                  c.changeSpeed()
                }}
              >
                {c.speed}×
              </button>
              <button title={manualPause ? 'Play' : 'Pause'} onClick={() => pause(!manualPause)}>
                {manualPause ? <Play /> : <Pause />}
              </button>
            </>
          )}
          <button title="Sound" onClick={toggleSound}>
            {sound.muted ? <VolumeX /> : <Volume2 />}
          </button>
          <button
            title={grab ? 'Mouse stays in the game (Esc frees it)' : 'Keep the mouse in the game'}
            aria-label="Keep the mouse in the game"
            aria-pressed={grab}
            onClick={() => {
              localStorage.setItem('tidehold-mouse', grab ? 'free' : 'locked')
              setGrab(!grab)
              c.notify(grab ? 'Mouse is free' : 'Click the map to keep the mouse in the game')
            }}
          >
            {grab ? <MousePointerClick /> : <MousePointer2 />}
          </button>
          <button title="Fullscreen" aria-label="Fullscreen" onClick={fullscreen}>
            {document.fullscreenElement ? <Minimize /> : <Maximize />}
          </button>
          <button title="How to play" onClick={() => show('guide')}>
            <HelpCircle />
          </button>
          <button title="Game menu" aria-label="Game menu" onClick={() => show('menu')}>
            <Menu />
          </button>
        </div>
      </div>
      <i ref={pointer} className="pointer" hidden>
        <MousePointer2 />
      </i>
      <Activity c={c} />
      <Dispatches c={c} />
      <aside className="shortcuts">
        <button title="Idle villagers (I)" onClick={() => c.selectIdle()}>
          <PersonStanding /> {c.idle.length}
        </button>
        <button title="Select army (F)" onClick={() => c.army()}>
          <Swords />
          {c.mine.filter((p) => isMilitary(p.kind)).length}
        </button>
        {f.alarm && (
          <button title="Return villagers to work" onClick={() => c.send({ type: 'bell' })}>
            <BellRing />
            All clear
          </button>
        )}
        {b.shrines && (
          <button
            className="shrine"
            title="River shrines · Station soldiers for 6 seconds to earn 2 gold each second"
            onClick={() => {
              const s =
                b.shrines!.find((s) => shrineOwner(s) === undefined || !allied(b, side, shrineOwner(s)!)) ??
                b.shrines![0]
              c.field?.pan(s.x, s.y)
              c.notify('Hold the ring with troops for 6 seconds to earn 2 gold/s')
            }}
          >
            <i />
            {b.shrines.filter((s) => shrineOwner(s) !== undefined && allied(b, side, shrineOwner(s)!)).length}/2
          </button>
        )}
        {[...c.groups.keys()].sort().map((key) => {
          const group = c.group(key)
          if (!group.length) return null
          const active = group.length === v.selected.length && group.every((p) => v.selected.includes(p.id))
          return (
            <button
              key={key}
              className="squad"
              aria-pressed={active}
              title={'Group ' + key + ' · ' + group.length + ' selected on recall · Press again to center'}
              onClick={() => c.recall(key)}
            >
              <strong>{key}</strong>
              <Portrait kind={group[0].kind} f={f} />
              <small>{group.length}</small>
            </button>
          )
        })}
      </aside>
      <div className="zoom">
        <button title="Zoom in" onClick={() => c.field?.scale(1.2)}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => c.field?.scale(1 / 1.2)}>
          <Minus />
        </button>
      </div>
      {action && (
        <div className="message">
          {action}
          {(v.march || v.placing || v.mapAction) && (
            <button aria-label="Cancel" onClick={() => c.cancelMode()}>
              <X />
            </button>
          )}
        </div>
      )}
      {!action && hover && (
        <span className="hoverLabel">
          {'key' in hover
            ? (['Stag', 'Sheep', 'Boar'][hover.sprite - 6] ?? hover.key) + ' · ' + Math.ceil(remaining(b, hover))
            : pieceName(b, hover) +
              (!allied(b, hover.side, side) && unit?.side === side && stats[unit.kind].power
                ? ' · ' + damage(b, unit, hover) + ' damage / hit'
                : '')}
        </span>
      )}
      <div className="mapFrame">
        <canvas
          ref={mini}
          width="360"
          // A map for many players is tall, so its minimap is also taller.
          height={worldHeight(b) > 4800 ? 480 : 288}
          aria-label="Minimap"
          onPointerDown={(e) => {
            if (!locked() && e.button !== 2 && !v.march && !v.mapAction)
              e.currentTarget.setPointerCapture(e.pointerId)
            mapMove(e)
          }}
          onPointerMove={mapMove}
          onPointerLeave={() => c.clearHover()}
        />
      </div>
      <section className="console">
        <Selection c={c} update={update} />
        <div className="advice">
          {unit && unit.side === side
            ? unit.kind === 'worker'
              ? 'Right-click to work  ·  R to drop off  ·  Shift to queue'
              : unit.progress < 1
                ? 'Add an idle villager or right-click the site with workers selected'
                : unit.kind === 'catapult'
                  ? 'G to bombard an area · Stop to cease fire'
                  : unit.kind === 'trebuchet'
                    ? 'T to pack or deploy · G to bombard an area'
                    : unit.kind === 'cart'
                      ? 'Link two markets · Longer journeys earn more gold'
                      : isTroop(unit.kind)
                        ? 'Right-click an ally to guard  ·  M to attack-move  ·  P to patrol'
                        : unit.kind === 'tower'
                          ? 'Right-click an enemy in range to focus fire'
                          : gathersAtRally(unit)
                            ? 'R to rally · Pick a resource to send new villagers straight to work'
                            : unit.kind === 'market'
                              ? 'R to rally new caravans · Clear to resume automatic trade'
                              : canRally(unit)
                                ? 'R to rally · Shift-click to train five · Click a queue item to cancel'
                                : stats[unit.kind].description
            : 'Drag to select  ·  WASD or screen edges to move camera  ·  Scroll to zoom'}
        </div>
      </section>
      {(panel || done) && (
        <div className="veil">
          <section className={'dialog ' + (panel === 'tree' && !done ? 'tree' : '')} role="dialog">
            {done ? (
              <>
                <Castle className="iconLarge" />
                <h2>{allied(b, b.winner!, side) ? 'Victory' : 'Defeat'}</h2>
                <p>
                  {maps[b.options.map]} · {time(b.tick / 10)} · {ages[f.age]} Age
                </p>
                <p className="hint">
                  {b.victory === 'mission'
                    ? 'Chapter complete'
                    : b.victory === 'monument'
                      ? 'Sunspire defended for two minutes'
                      : b.victory === 'surrender'
                        ? 'A commander resigned'
                        : 'Town Hall destroyed'}
                </p>
                <table className="summary">
                  <thead>
                    <tr>
                      <th>House</th>
                      <th>Age</th>
                      <th>Gathered</th>
                      <th>Kills</th>
                    </tr>
                  </thead>
                  <tbody>
                    {b.factions.map((q, i) => (
                      <tr key={i}>
                        <td>
                          <Crest house={q.house} />
                          {b.options.players ? (
                            <span style={{ color: colors[i] }}>
                              {b.options.players[i].name}{' '}
                              {b.options.players[i].team ? '· T' + b.options.players[i].team : ''}
                            </span>
                          ) : i === side ? (
                            'You'
                          ) : (
                            houses[q.house].name
                          )}
                        </td>
                        <td>{ages[q.age]}</td>
                        <td>{Math.floor(q.gathered)}</td>
                        <td>{q.kills}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button className="cta" onClick={leave}>
                  {b.mission ? 'Campaign' : 'Main menu'}
                </button>
              </>
            ) : panel === 'tree' || panel === 'guide' ? (
              <>
                <button aria-label="Close" className="close" onClick={() => show(undefined)}>
                  <X />
                </button>
                {panel === 'tree' ? <Tree house={f.house} faction={f} /> : <Guide />}
              </>
            ) : panel === 'resign' ? (
              <>
                <h2>Resign match?</h2>
                <p>
                  {b.options.players
                    ? 'Your forces will withdraw. Any surviving teammates can keep fighting.'
                    : 'Your opponent will win this battle.'}
                </p>
                <button className="cta" onClick={leave}>
                  Resign
                </button>
                <button className="plain" onClick={() => show(undefined)}>
                  Keep fighting
                </button>
              </>
            ) : (
              <>
                <h2>{online ? 'Match in progress' : 'Game paused'}</h2>
                <p>
                  {houses[f.house ?? 0].name} · {maps[b.options.map]} ·{' '}
                  {online ? 'Room ' + initial.seat?.code : b.options.difficulty}
                </p>
                <p className="hint">{houses[f.house ?? 0].bonus}</p>
                <button
                  className="cta"
                  onClick={() => {
                    pause(false)
                    show(undefined)
                  }}
                >
                  <Play />
                  Resume
                </button>
                <button className="plain" onClick={() => show('tree')}>
                  <BookOpen />
                  Tech Tree
                </button>
                <button className="plain" onClick={() => show('guide')}>
                  <HelpCircle />
                  How to play
                </button>
                <button className="plain full" onClick={fullscreen}>
                  <Maximize />
                  Fullscreen
                </button>
                <button className="plain" onClick={() => (online && !f.defeated ? show('resign') : leave())}>
                  <Flag />
                  {online ? (f.defeated ? 'Leave match' : 'Resign match') : 'Save and exit'}
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
