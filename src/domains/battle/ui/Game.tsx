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
  Copy,
  Check,
  Play,
  Castle,
  Music2,
} from 'lucide-react'
import { Campaign } from './Campaign'
import { Setup } from './Setup'
import { Tree } from './Tree'
import './realm.css'
import { type Options } from '../catalog'
import { createBattle } from '../world'
import { Seal } from './Seal'
import { Guide } from './Guide'
import { AudioBus, exchange, online, RoomError, saved, type Seat, type Session } from './session'
import { Match } from './Match'

type Panel = 'campaign' | 'tree' | 'solo' | 'multiplayer' | 'guide' | 'settings'
const levels = ['Peaceful', 'Standard', 'Veteran'] as const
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
  const [room, wait] = useState<Seat>()
  const [code, setCode] = useState('')
  const [house, choose] = useState(0)
  const [start, setStart] = useState<Options['start']>('Town')
  const [map, setMap] = useState(0)
  const [difficulty, level] = useState<Options['difficulty']>('Standard')
  const [busy, setBusy] = useState(false)
  const [error, alert] = useState('')
  const [copy, copied] = useState(false)
  const [resume, setResume] = useState(false)
  const [sound] = useState(() => new AudioBus())
  const [full, setFull] = useState(false)
  const [, refresh] = useState(0)
  function update() {
    sound.update()
    refresh((x) => x + 1)
  }
  function toggleSound() {
    sound.toggleMute()
    update()
  }
  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.().catch(() => {})
  }
  useEffect(() => {
    const onFull = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFull)
    const init = requestAnimationFrame(() => {
      Object.assign(sound, JSON.parse(localStorage.getItem('tidehold-audio') || '{}'))
      refresh((x) => x + 1)
      const invite = new URLSearchParams(location.search).get('room')
      setResume(!!localStorage.getItem(saved))
      const previous = sessionStorage.getItem(online)
      if (invite) {
        setCode(invite.slice(0, 6).toUpperCase())
        open('multiplayer')
        history.replaceState({}, '', location.pathname)
      } else if (previous) {
        wait(JSON.parse(previous))
        open('multiplayer')
      }
    })
    return () => {
      cancelAnimationFrame(init)
      sound.track?.pause()
      document.removeEventListener('fullscreenchange', onFull)
    }
  }, [sound])
  useEffect(() => {
    if (!room) return
    let ended = false,
      timer: number
    async function poll(seat: Seat) {
      try {
        const reply = await exchange('sync', seat)
        if (ended) return
        alert('')
        if (reply.battle) {
          play({ ...reply, seat })
          wait(undefined)
          open(undefined)
          return
        }
      } catch (err) {
        if (ended) return
        if (err instanceof RoomError) {
          sessionStorage.removeItem(online)
          wait(undefined)
          alert(err.message)
          return
        }
        alert('Reconnecting…')
      }
      timer = window.setTimeout(() => poll(seat), 950)
    }
    void poll(room)
    return () => {
      ended = true
      window.clearTimeout(timer)
    }
  }, [room])
  async function connect(create: boolean) {
    setBusy(true)
    alert('')
    const seat = { token: crypto.randomUUID(), code: create ? '' : code.trim() }
    try {
      const reply = await exchange(create ? 'create' : 'join', seat, { map, house, start })
      seat.code = reply.code
      sessionStorage.setItem(online, JSON.stringify(seat))
      if (reply.battle) {
        open(undefined)
        play({ ...reply, seat })
      } else wait(seat)
    } catch (e) {
      alert(e instanceof RoomError ? e.message : 'Unable to connect. Try again.')
    } finally {
      setBusy(false)
    }
  }
  function close() {
    if (busy) return
    if (room) {
      void exchange('leave', room).catch(() => {})
      wait(undefined)
      sessionStorage.removeItem(online)
    }
    alert('')
    open(undefined)
  }
  useEffect(() => {
    if (!panel) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  async function invite() {
    if (!room) return
    try {
      await navigator.clipboard.writeText(location.origin + '/?room=' + room.code)
      copied(true)
      window.setTimeout(() => copied(false), 2200)
    } catch {
      alert('Share the game address and the room code above.')
    }
  }
  const mapOptions = <Setup solo={panel === 'solo'} {...{ house, choose, map, setMap, start, setStart }} />
  return (
    <main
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
            <span>v4.0</span>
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
          {panel && (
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
                      : panel === 'solo' || (panel === 'multiplayer' && !room)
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
                    {(['music', 'effects'] as const).map((k) => (
                      <label className="volume" key={k}>
                        {k === 'music' ? 'Music' : 'Sound effects'} <output>{sound[k]}%</output>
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
                        ? 'A rival lord who builds up and launches raids.'
                        : difficulty === 'Peaceful'
                          ? 'Practice freely. The enemy only defends its town.'
                          : 'An aggressive rival with a larger army and earlier raids.'}
                    </p>
                    <button
                      className="cta"
                      onClick={() => {
                        play({ battle: createBattle({ map, house, start, difficulty }), side: 0 })
                        open(undefined)
                      }}
                    >
                      <Swords />
                      Start skirmish
                    </button>
                    {resume && <p className="hint">Starting a new battle replaces your saved skirmish.</p>}
                  </>
                ) : room ? (
                  <>
                    <h2>War Room</h2>
                    <Castle className="iconLarge" />
                    <p>Waiting for a second player</p>
                    <h3>Room code</h3>
                    <strong className="code">{room.code}</strong>
                    <button className="cta" onClick={invite}>
                      {copy ? <Check /> : <Copy />}
                      {copy ? 'Link copied' : 'Copy invite link'}
                    </button>
                    <p className="hint">The match starts when your opponent joins.</p>
                  </>
                ) : (
                  <>
                    <h2>Multiplayer</h2>
                    {mapOptions}
                    <button className="cta" disabled={busy} onClick={() => connect(true)}>
                      <Users />
                      Create room
                    </button>
                    <h3>Join a friend</h3>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        void connect(false)
                      }}
                    >
                      <input
                        aria-label="Room code"
                        placeholder="Room code"
                        value={code}
                        autoComplete="off"
                        maxLength={6}
                        onChange={(e) => setCode(e.target.value.toUpperCase().trim())}
                      />
                      <button className="cta" disabled={busy || code.length !== 6}>
                        Join room
                      </button>
                    </form>
                  </>
                )}
                {error && <p role="alert">{error}</p>}
              </section>
            </div>
          )}
        </div>
      )}
    </main>
  )
}
