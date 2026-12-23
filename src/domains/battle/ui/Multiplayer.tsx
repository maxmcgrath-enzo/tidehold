import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  ArrowLeft,
  Bot,
  Castle,
  Check,
  Copy,
  Crown,
  Globe2,
  LockKeyhole,
  Plus,
  RefreshCw,
  Swords,
  Users,
  X,
} from 'lucide-react'
import type { Lobby, Listing } from '@/domains/rooms'
import { colors, houses, levels, maxPlayers, maps, sizes, starts, type Level } from '../catalog'
import { Crest, MapView, SizeTabs, RandomMap } from './Setup'
import { exchange, forgetSeat, online, RoomError, type Session, type Seat } from './session'
import './lobby.css'

const teamLabel = (t: number) => (t ? 'Team ' + t : 'Solo')
const rule = (r: Listing | Lobby) => (r.teams ? 'Teams' : 'Free for all')
type Props = { invite: string; close: () => void; enter: (s: Session) => void }
const failure = (e: unknown) => (e instanceof RoomError ? e.message : 'Connection interrupted. Retrying…')

export function Multiplayer({ invite, close, enter }: Props) {
  const [seat, setSeat] = useState<Seat | undefined>(() => {
    const existing = sessionStorage.getItem(online)
    if (!existing) return
    const previous: Seat = JSON.parse(existing)
    if (!invite || invite === previous.code) return previous
  })
  const [code, setCode] = useState(invite)
  const [name, setName] = useState(() => localStorage.getItem('tidehold-name') ?? '')
  const [house, setHouse] = useState(0)
  const [capacity, setCapacity] = useState(8)
  const [start, setStart] = useState<(typeof starts)[number]>('Frontier')
  const [map, setMap] = useState(0)
  const [size, setSize] = useState(0)
  const [teams, setTeams] = useState(true)
  const [listed, setListed] = useState(true)
  const [creating, create] = useState(false)
  const [lobby, setLobby] = useState<Lobby>()
  const [side, setSide] = useState(0)
  const [rooms, list] = useState<Listing[]>()
  const [error, alert] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, copy] = useState(false)
  const [refresh, update] = useState(0)
  const [visitor] = useState(() => ({ code: '', token: crypto.randomUUID() }))
  const ticket = useRef(0)
  const me = lobby?.members[side]
  const host = side === 0
  function reset(left?: Seat) {
    forgetSeat(left)
    sessionStorage.removeItem(online)
    setSeat(undefined)
    setLobby(undefined)
    create(false)
    setCode('')
    alert('')
  }
  function accept(r: Awaited<ReturnType<typeof exchange>>, s: Seat) {
    setSide(r.side)
    if (r.battle) enter({ seat: s, battle: r.battle, side: r.side, sequence: r.sequence })
    else setLobby(r.lobby)
  }
  const receive = useEffectEvent(accept)
  useEffect(() => {
    if (busy || (!seat && creating)) return
    let ignore = false,
      timer: number
    const current = ticket.current
    async function poll() {
      try {
        const r = await exchange(seat ? 'sync' : 'list', seat ?? visitor)
        if (ignore || current !== ticket.current) return
        if (seat) receive(r, seat)
        else list(r.rooms ?? [])
        alert((old) => (old.startsWith('Connection interrupted') ? '' : old))
      } catch (e) {
        if (ignore || current !== ticket.current) return
        if (seat && e instanceof RoomError) reset(seat)
        alert(failure(e))
      }
      if (!ignore) timer = window.setTimeout(poll, seat ? 1150 : 4200)
    }
    void poll()
    return () => {
      ignore = true
      window.clearTimeout(timer)
    }
  }, [busy, seat, creating, visitor, refresh])
  async function send(
    action: Parameters<typeof exchange>[0],
    options: Parameters<typeof exchange>[2] = {},
    joinCode = '',
  ) {
    if (busy) return
    const s = seat ?? { code: joinCode, token: crypto.randomUUID() }
    const id = ++ticket.current
    alert('')
    setBusy(true)
    try {
      const r = await exchange(action, s, options)
      if (id !== ticket.current) return
      if (action === 'leave') {
        reset(seat)
        return
      }
      if (!seat) {
        const joined = { ...s, code: r.code }
        sessionStorage.setItem(online, JSON.stringify(joined))
        localStorage.setItem('tidehold-name', name.trim())
        setSeat(joined)
      }
      accept(r, { ...s, code: r.code })
    } catch (e) {
      if (action === 'leave' && e instanceof RoomError) reset(seat)
      else alert(failure(e))
    } finally {
      setBusy(false)
    }
  }
  function back() {
    if (busy) return
    if (seat) void send('leave')
    else if (creating) {
      create(false)
      alert('')
    } else close()
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') back()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const identity = { house, name: name.trim() || undefined }
  const join = (value: string) => send('join', identity, value)
  async function share() {
    try {
      await navigator.clipboard.writeText(location.origin + '/?room=' + seat?.code)
      copy(true)
      window.setTimeout(() => copy(false), 2000)
    } catch {
      alert('Share the room code with your friends.')
    }
  }
  const ready = lobby?.members.every((m) => m.ready)
  const opposing =
    lobby && lobby.members.length > 1 && !lobby.members.every((m) => m.team && m.team === lobby.members[0].team)
  const title = seat ? 'War Room' : creating ? 'Create Game' : 'Multiplayer'
  return (
    <div className="veil">
      <section className="dialog foyer" role="dialog" aria-label={title} aria-modal="true">
        <header>
          <div>
            <span className="eyebrow">
              {seat
                ? lobby?.listed
                  ? 'Public room'
                  : 'Invite only'
                : 'Online play · 2–' + maxPlayers + ' commanders'}
            </span>
            <h2>{title}</h2>
          </div>
          {!seat && !creating && (
            <button
              className="cta"
              onClick={() => {
                create(true)
                alert('')
              }}
            >
              <Plus /> Create game
            </button>
          )}
          {(seat || creating) && (
            <button className="return" disabled={busy} onClick={back}>
              <ArrowLeft size={17} />
              {seat ? (host ? 'Close room' : 'Leave room') : 'Lobby'}
            </button>
          )}
          {!seat && (
            <button aria-label="Close" className="close" disabled={busy} onClick={close}>
              <X />
            </button>
          )}
        </header>
        {seat ? (
          lobby && me ? (
            <div className="lobbyGrid">
              <aside>
                <MapView map={lobby.map} size={lobby.size} count={lobby.capacity} players={lobby.members} />
                <h3>{maps[lobby.map]}</h3>
                <p>
                  {sizes[lobby.size ?? 0]} map · {lobby.start} · {rule(lobby)}
                </p>
                <div className="inviteBox">
                  <span className="eyebrow">Room code</span>
                  <strong>{seat.code}</strong>
                  <button onClick={share}>
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    {copied ? 'Link copied' : 'Copy invite link'}
                  </button>
                </div>
                <p className="hint">
                  {lobby.teams
                    ? 'Choose a team number to share vision, gates and victory. Solo players fight for themselves.'
                    : 'Every commander plays independently.'}
                </p>
              </aside>
              <div className="roster">
                <div className="roomHead">
                  <h3>Commanders</h3>
                  <span>
                    {lobby.members.length} / {lobby.capacity}
                  </span>
                </div>
                {lobby.members.map((m, i) => {
                  const editable = i === side || (host && !!m.computer)
                  const label = i === side ? 'Your' : m.name
                  const member = i === side ? undefined : m.id
                  return (
                    <div className={'member ' + (i === side ? 'mine' : '')} key={m.id}>
                      <span className="swatch" style={{ background: colors[i] }} />
                      <b>
                        {m.name}
                        {i === side && <small> · You</small>}
                      </b>
                      {editable ? (
                        <select
                          aria-label={label + ' house'}
                          disabled={busy}
                          value={m.house}
                          onChange={(e) => send('configure', { member, house: +e.target.value })}
                        >
                          {houses.map((h, j) => (
                            <option key={h.name} value={j}>
                              {h.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span>{houses[m.house].name}</span>
                      )}
                      {editable && lobby.teams ? (
                        <select
                          aria-label={label + ' team'}
                          disabled={busy}
                          value={m.team}
                          onChange={(e) => send('configure', { member, team: +e.target.value })}
                        >
                          {[0, 1, 2, 3, 4].map((n) => (
                            <option value={n} key={n}>
                              {teamLabel(n)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span>{teamLabel(m.team)}</span>
                      )}
                      {m.computer && host ? (
                        <select
                          aria-label={label + ' difficulty'}
                          disabled={busy}
                          value={m.computer}
                          onChange={(e) => send('configure', { member, computer: e.target.value as Level })}
                        >
                          {levels.map((l) => (
                            <option key={l}>{l}</option>
                          ))}
                        </select>
                      ) : (
                        <em className={m.ready ? 'prepared' : ''}>
                          {i === 0 ? (
                            <>
                              <Crown size={14} /> Host
                            </>
                          ) : (
                            (m.computer ?? (m.ready ? 'Ready' : 'Waiting'))
                          )}
                        </em>
                      )}
                      {host && i > 0 && (
                        <button
                          disabled={busy}
                          aria-label={'Remove ' + m.name}
                          title="Remove player"
                          onClick={() => send('kick', { member: m.id })}
                        >
                          <X size={16} />
                        </button>
                      )}
                    </div>
                  )
                })}
                {lobby.capacity > lobby.members.length && (
                  <div className="spots">
                    <Users size={17} />
                    {lobby.capacity - lobby.members.length} open{' '}
                    {lobby.capacity - lobby.members.length === 1 ? 'seat' : 'seats'}
                    {host && (
                      <button className="plain" disabled={busy} onClick={() => send('recruit')}>
                        <Bot size={16} /> Add computer
                      </button>
                    )}
                  </div>
                )}
                <p className="hint">
                  {!opposing
                    ? 'Waiting for an opposing side'
                    : !ready
                      ? 'Guests must ready up before the host starts.'
                      : host
                        ? 'All commanders ready.'
                        : 'Waiting for the host to start.'}
                </p>
                {host ? (
                  <button className="cta" disabled={busy || !ready || !opposing} onClick={() => send('start')}>
                    <Swords />
                    Start battle
                  </button>
                ) : (
                  <button className="cta" disabled={busy} onClick={() => send('ready', { ready: !me.ready })}>
                    {me.ready ? 'Cancel ready' : 'Ready up'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p>Connecting to {seat.code}…</p>
          )
        ) : (
          <div className="lobbyGrid">
            <aside>
              <label>
                Commander name
                <input
                  maxLength={18}
                  autoComplete="off"
                  placeholder="Commander"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <h3>Your house</h3>
              {houses.map((h, i) => (
                <button key={h.name} className="housePick" aria-pressed={house === i} onClick={() => setHouse(i)}>
                  <Crest house={i} />
                  {h.name}
                  {house === i && <Check size={16} />}
                </button>
              ))}
              <p className="hint">{houses[house].bonus}</p>
              {!creating && (
                <>
                  <h3>Join by code</h3>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      void join(code)
                    }}
                  >
                    <input
                      aria-label="Room code"
                      maxLength={6}
                      placeholder="Code"
                      value={code}
                      onChange={(e) => setCode(e.target.value.toUpperCase().trim())}
                    />
                    <button className="plain" disabled={busy || code.length !== 6}>
                      Join
                    </button>
                  </form>
                </>
              )}
            </aside>
            {creating ? (
              <div className="roomSetup">
                <div className="roomHead">
                  <h3>Battlefield</h3>
                  <label>
                    Seats{' '}
                    <select
                      aria-label="Player limit"
                      value={capacity}
                      onChange={(e) => setCapacity(+e.target.value)}
                    >
                      {Array.from({ length: maxPlayers - 1 }, (_, i) => (
                        <option key={i}>{i + 2}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="tabs maps">
                  {maps.map((m, i) => (
                    <button key={m} aria-pressed={map === i} onClick={() => setMap(i)}>
                      <MapView map={i} size={size} count={capacity} />
                      {m}
                    </button>
                  ))}
                  <RandomMap setMap={setMap} />
                </div>
                <SizeTabs size={size} setSize={setSize} />
                <h3>Starting settlement</h3>
                <div className="tabs">
                  {starts.map((s) => (
                    <button key={s} aria-pressed={start === s} onClick={() => setStart(s)}>
                      {s}
                    </button>
                  ))}
                </div>
                <h3>Alliances</h3>
                <div className="tabs">
                  <button aria-pressed={teams} onClick={() => setTeams(true)}>
                    Teams
                  </button>
                  <button aria-pressed={!teams} onClick={() => setTeams(false)}>
                    Free for all
                  </button>
                </div>
                <h3>Visibility</h3>
                <div className="tabs">
                  <button aria-pressed={listed} onClick={() => setListed(true)}>
                    <Globe2 size={17} />
                    Public
                  </button>
                  <button aria-pressed={!listed} onClick={() => setListed(false)}>
                    <LockKeyhole size={17} />
                    Invite only
                  </button>
                </div>
                <button
                  className="cta"
                  disabled={busy}
                  onClick={() => send('create', { ...identity, listed, capacity, map, size, teams, start })}
                >
                  {listed ? 'Open public room' : 'Open private room'}
                </button>
              </div>
            ) : (
              <div>
                <div className="roomHead">
                  <h3>Public lobby</h3>
                  <button
                    onClick={() => {
                      update(refresh + 1)
                      list(undefined)
                    }}
                    aria-label="Refresh games"
                  >
                    <RefreshCw size={16} />
                    Refresh
                  </button>
                </div>
                {rooms?.length ? (
                  <div className="roomList">
                    {rooms.map((r) => (
                      <div key={r.code} className="listing">
                        <MapView map={r.map} size={r.size} count={r.capacity} />
                        <div>
                          <b>{r.host}</b>
                          <p>
                            {maps[r.map]} · {r.start} · {rule(r)}
                          </p>
                        </div>
                        <span>
                          <Users size={16} /> {r.count}/{r.capacity}
                        </span>
                        <button className="plain" disabled={busy} onClick={() => join(r.code)}>
                          Join
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="quiet">
                    <Castle />
                    <h3>{rooms ? 'No open games' : 'Finding games…'}</h3>
                    <p>
                      {rooms
                        ? 'Host a public room or enter a friend’s invite code.'
                        : 'Checking the valley for open seats.'}
                    </p>
                  </div>
                )}
                <p className="hint">Open games refresh automatically. Matches in progress are hidden.</p>
              </div>
            )}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  )
}
