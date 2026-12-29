'use client'
import { useEffect, useState, type ReactNode } from 'react'
import {
  Swords,
  Users,
  ScrollText,
  Map as Atlas,
  BookOpen,
  Settings,
  Maximize,
  Minimize,
  Volume2,
  VolumeX,
  X,
  Play,
  Flag,
  Music2,
} from 'lucide-react'
import { Campaign } from './Campaign'
import { Setup } from './Setup'
import { Tree } from './Tree'
import './realm.css'
import { levels, type Options } from '../catalog'
import { newMatch } from '../world'
import { Seal } from './Seal'
import { Guide } from './Guide'
import { Multiplayer } from './Multiplayer'
import { AudioBus, findMatch, forgetSeat, keptSeat, online, saved, started, type Session } from './session'
import { Match } from './Match'

type Panel = 'campaign' | 'tree' | 'solo' | 'multiplayer' | 'guide' | 'settings'
function MenuButton({
  children,
  onClick,
  primary = false,
}: {
  children: ReactNode
  onClick: () => void
  primary?: boolean
}) {
  return (
    <button onClick={onClick} className={'menuButton ' + (primary ? 'red' : '')}>
      <span>{children}</span>
    </button>
  )
}
export function Game() {
  const [session, play] = useState<Session>()
  const [panel, open] = useState<Panel>()
  const [code, setCode] = useState('')
  const [house, choose] = useState(0)
  const [start, setStart] = useState<Options['start']>('Frontier')
  const [map, setMap] = useState(0)
  const [size, setSize] = useState(0)
  const [layout, setLayout] = useState(0)
  const [difficulty, level] = useState<Options['difficulty']>('Standard')
  const [resume, setResume] = useState(false)
  const [rejoin, offer] = useState('')
  const [sound] = useState(() => new AudioBus())
  const [full, setFull] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [, refresh] = useState(0)
  function update() {
    sound.update()
    refresh((x) => x + 1)
  }
  function toggleSound() {
    sound.toggleMute()
    update()
  }
  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
      setBlocked(false)
    } catch {
      setBlocked(true)
    }
  }
  useEffect(() => {
    if (!blocked) return
    const timer = window.setTimeout(() => setBlocked(false), 4200)
    return () => window.clearTimeout(timer)
  }, [blocked])
  useEffect(() => {
    const onFull = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFull)
    const init = requestAnimationFrame(() => {
      Object.assign(sound, JSON.parse(localStorage.getItem('tidehold-audio') || '{}'))
      refresh((x) => x + 1)
      const invite = new URLSearchParams(location.search).get('room')
      setResume(!!localStorage.getItem(saved))
      const previous = sessionStorage.getItem(online)
      const room = invite?.slice(0, 6).toUpperCase()
      const direct = !!room && keptSeat()?.code === room && (!previous || JSON.parse(previous).code !== room)
      if (room) {
        setCode(room)
        history.replaceState({}, '', location.pathname)
      }
      if (!direct && (room || previous)) open('multiplayer')
      if (direct || !previous)
        findMatch().then(
          (match) => {
            if (!direct) offer(match ? 'Rejoin match' : '')
            else if (match) play(match)
            else open('multiplayer')
          },
          () => offer('Rejoin match'),
        )
    })
    return () => {
      cancelAnimationFrame(init)
      sound.track?.pause()
      sound.scene.close()
      document.removeEventListener('fullscreenchange', onFull)
    }
  }, [sound])
  useEffect(() => {
    if (!session?.seat) return
    const seat = JSON.stringify(session.seat)
    const keep = () => localStorage.setItem(started, seat)
    sessionStorage.setItem(online, seat)
    keep()
    window.addEventListener('pagehide', keep)
    return () => window.removeEventListener('pagehide', keep)
  }, [session])
  async function returnToMatch() {
    try {
      const match = await findMatch()
      setCode('')
      offer('')
      if (match) play(match)
    } catch {
      offer('Connection lost. Retry')
    }
  }
  function close() {
    open(undefined)
  }
  useEffect(() => {
    if (!panel || panel === 'multiplayer') return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [panel])
  const mapOptions = (
    <Setup
      solo={panel === 'solo'}
      {...{ house, choose, map, setMap, layout, setLayout, size, setSize, start, setStart }}
    />
  )
  return (
    <main
      onPointerDownCapture={() => {
        if (!sound.muted && sound.effects) sound.scene.unlock()
      }}
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest('button:not(.now)')) {
          sound.update()
          sound.play('click')
        }
      }}
    >
      <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
        <defs>
          <filter id="cutout" colorInterpolationFilters="sRGB">
            <feComponentTransfer>
              <feFuncA type="linear" slope="5" intercept="-4" />
            </feComponentTransfer>
          </filter>
        </defs>
      </svg>
      {session ? (
        <Match
          initial={session}
          sound={sound}
          toggleSound={toggleSound}
          fullscreen={fullscreen}
          exit={() => {
            if (session.battle.mission) open('campaign')
            play(undefined)
            setResume(!!localStorage.getItem(saved))
            sessionStorage.removeItem(online)
            forgetSeat(session.seat)
            if (session.seat) offer('')
          }}
        />
      ) : (
        <div className="titleScene">
          <div aria-hidden className="embers">
            {Array.from({ length: 32 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: ((i * 37) % 100) + '%',
                  animationDelay: -i * 2.2 + 's',
                  animationDuration: 9 + (i % 8) + 's',
                }}
              />
            ))}
          </div>
          <nav className="utilities">
            <button
              aria-label={sound.muted ? 'Unmute' : 'Mute'}
              title={sound.muted ? 'Unmute' : 'Mute'}
              onClick={toggleSound}
            >
              {sound.muted ? <VolumeX /> : <Volume2 />}
            </button>
            <button aria-label="Settings" title="Settings" onClick={() => open('settings')}>
              <Settings />
            </button>
            <button className="full" title="Fullscreen" aria-label="Fullscreen" onClick={fullscreen}>
              {full ? <Minimize /> : <Maximize />}
            </button>
          </nav>
          <div className="hero">
            <Seal />
            <h1>Tidehold</h1>
            <div className="strap">
              <i />
              Real-Time Strategy
              <i />
            </div>
            <div className="menu">
              {rejoin && (
                <MenuButton primary onClick={returnToMatch}>
                  <Flag />
                  {rejoin}
                </MenuButton>
              )}
              <MenuButton primary onClick={() => open('solo')}>
                <Swords />
                Single Player
              </MenuButton>
              <MenuButton onClick={() => open('multiplayer')}>
                <Users />
                Multiplayer
              </MenuButton>
              <MenuButton onClick={() => open('campaign')}>
                <Atlas />
                Campaign
              </MenuButton>
              <MenuButton onClick={() => open('tree')}>
                <BookOpen />
                Tech Tree
              </MenuButton>
              <MenuButton onClick={() => open('guide')}>
                <ScrollText />
                How to Play
              </MenuButton>
            </div>
          </div>
          <footer>
            <span>v6.6</span>
            <button
              className="now"
              title={sound.track && !sound.track.paused ? 'Pause music' : 'Play music'}
              onClick={() => {
                sound.toggleMusic()
                update()
              }}
            >
              <Music2 size={17} />
              Harbor at Dusk
            </button>
          </footer>
          {panel === 'multiplayer' ? (
            <Multiplayer
              invite={code}
              close={() => {
                setCode('')
                close()
              }}
              enter={(session) => {
                setCode('')
                close()
                play(session)
              }}
            />
          ) : (
            panel && (
              <div
                className="veil"
                onMouseDown={(e) => {
                  if (e.target === e.currentTarget) close()
                }}
              >
                <section
                  className={
                    'dialog ' +
                    (panel === 'campaign'
                      ? 'chronicle'
                      : panel === 'tree'
                        ? 'tree'
                        : panel === 'solo'
                          ? 'setup'
                          : '')
                  }
                  role="dialog"
                  aria-modal="true"
                >
                  <button aria-label="Close" className="close" onClick={close}>
                    <X />
                  </button>
                  {panel === 'campaign' ? (
                    <Campaign
                      start={(battle) => {
                        open(undefined)
                        play({ battle, side: 0 })
                      }}
                    />
                  ) : panel === 'tree' ? (
                    <Tree house={house} />
                  ) : panel === 'guide' ? (
                    <Guide />
                  ) : panel === 'settings' ? (
                    <>
                      <h2>Settings</h2>
                      {(['music', 'effects', 'voices'] as const).map((k) => (
                        <label className="volume" key={k}>
                          {{ music: 'Music', effects: 'Sound effects', voices: 'Voices' }[k]}{' '}
                          <output>{sound[k]}%</output>
                          <input
                            type="range"
                            step="1"
                            min={0}
                            max={100}
                            value={sound[k]}
                            onChange={(e) => {
                              sound.volume(k, +e.target.value)
                              update()
                            }}
                            onPointerUp={() => sound.play('click')}
                          />
                        </label>
                      ))}
                      <button className="cta" onClick={close}>
                        Done
                      </button>
                    </>
                  ) : panel === 'solo' ? (
                    <>
                      <h2>Single Player</h2>
                      {resume && (
                        <button
                          className="cta resume"
                          onClick={() => {
                            play({ battle: JSON.parse(localStorage.getItem(saved)!), side: 0 })
                            open(undefined)
                          }}
                        >
                          <Play />
                          Continue skirmish
                        </button>
                      )}
                      {mapOptions}
                      <h3>Opponent</h3>
                      <div className="tabs">
                        {levels.map((l) => (
                          <button key={l} aria-pressed={l === difficulty} onClick={() => level(l)}>
                            {l}
                          </button>
                        ))}
                      </div>
                      <p className="hint">
                        {difficulty === 'Standard'
                          ? 'Time to build before small raids begin around 2:45.'
                          : difficulty === 'Peaceful'
                            ? 'Practice freely. The enemy only defends its town.'
                            : 'An aggressive rival with a larger army and earlier raids.'}
                      </p>
                      <button
                        className="cta"
                        onClick={() => {
                          play({ battle: newMatch({ map, layout, size, house, start, difficulty }), side: 0 })
                          open(undefined)
                        }}
                      >
                        <Swords />
                        Start skirmish
                      </button>
                      {resume && <p className="hint">Starting a new battle replaces your saved skirmish.</p>}
                    </>
                  ) : null}
                </section>
              </div>
            )
          )}
        </div>
      )}
      {blocked && (
        <div className="fullNotice" role="status">
          Fullscreen is unavailable here. Try opening the game in a separate browser window.
        </div>
      )}
    </main>
  )
}
