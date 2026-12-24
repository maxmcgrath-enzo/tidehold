import {
  Castle,
  Flag,
  FlagOff,
  Compass,
  Tent,
  Package,
  DoorOpen,
  Grid2X2,
  Grip,
  AlignJustify,
  Crosshair,
  Repeat,
  Hand,
  BellRing,
  BellOff,
  Coins,
  Target,
  PackageCheck,
  Sprout,
  X,
  Users,
} from 'lucide-react'
import type { Control } from './control'
import {
  allied,
  canExplore,
  isMilitary,
  heroes,
  localName,
  neutral,
  recharge,
  training,
  heroLevel,
  lodging,
  occupants,
  stances,
  type Stance,
  pieceName,
  maxHp,
  type Kind,
  type Building,
  troops,
  goods,
  formations,
  resources,
  stats,
  product,
  local,
  ages,
  advances,
  isTroop,
  damage,
  tiers,
  packs,
  items,
} from '../catalog'
import { deposits, remaining } from '../world'
import { available, shortfall, price, routeIncome, canRally } from '../orders'
import { artillery, worth } from '../combat'
import { salvage, seedCost, staffed } from '../economy'
import { Portrait, Action, Icon, Sprite, icon } from './Commands'
import { Status, Supplies } from './Status'
import { buildingArt } from './effects'
const groups = [
  { label: 'Economy', items: ['house', 'farm', 'mill', 'depot', 'market'] },
  { label: 'Military', items: ['barracks', 'range', 'stable', 'forge', 'workshop'] },
  { label: 'Defense', items: ['tower', 'wall', 'gate', 'keep', 'abbey'] },
  { label: 'Civic', items: ['beacon', 'borough', 'academy', 'monument'] },
] as const
const labels: Partial<Record<Kind, string>> = {
  borough: 'Guild Hall',
  beacon: 'Lookout',
  scout: 'Scout',
  gunner: 'Gunner',
  skirmisher: 'Javelin',
  depot: 'Store',
  range: 'Archery',
  forge: 'Smith',
  barracks: 'Barracks',
  mill: 'Mill',
  wall: 'Wall',
  gate: 'Gate',
  tower: 'Tower',
  workshop: 'Siege',
  warden: 'Warden',
  rider: 'Rider',
  breaker: 'Hurlers',
  ram: 'Ram',
  bowman: 'Crossbow',
}
const orders: Record<Stance, string> = {
  Aggressive: 'Attack and chase every enemy in sight',
  Defensive: 'Attack nearby enemies, then return to this place',
  Hold: 'Attack only enemies in reach. Pikemen brace against riders',
  Passive: 'Attack only on your order',
}
export function Selection({ c, update }: { c: Control; update: () => void }) {
  const { b, side, view: v } = c
  const list = c.selection,
    p = list[0],
    { age, house } = b.factions[side]
  const short = (k: Kind) => localName(k, house) ?? labels[k] ?? stats[k].name
  const node = deposits(b)[-v.selected[0] - 1]
  if (!p) {
    if (node && remaining(b, node)) return <Supplies c={c} node={node} />
    return (
      <div className="objective">
        <Castle />
        <div>
          <h3>Capture the valley</h3>Destroy every enemy Town Hall or defend a completed Sunspire for two minutes.
        </div>
      </div>
    )
  }
  const s = stats[p.kind]
  const mine = p.side === side
  const units = list.filter((q) => isTroop(q.kind))
  const builder = list.some((q) => q.kind === 'worker')
  const multi = list.length > 1
  const military = units.some((q) => isMilitary(q.kind))
  const special =
    units.find((q) => q.kind === 'trebuchet') ??
    units.find((q) => canExplore(q.kind)) ??
    units.find((q) => q.kind === 'cart')
  const hero = units.find((q) => q.kind === 'hero')
  const cap = maxHp(b, p)
  const a = p.caravan && b.pieces.find((q) => q.id === p.caravan!.home)
  const z = p.caravan && b.pieces.find((q) => q.id === p.caravan!.away)
  const queue = mine && p.queue[0] ? product(p.queue[0], age, house) : undefined
  const own = mine && p.progress === 1
  const guild =
    own && p.kind === 'hall' && age === 0 && !queue
      ? shortfall(b.factions[side].stock, advances[0].cost)
      : undefined
  const alarm = b.factions[side].alarm
  function build(k: Building) {
    if (stats[k].age > age) {
      c.notify('Requires the ' + ages[stats[k].age] + ' Age')
      return
    }
    c.place(k)
  }
  return (
    <>
      <div className="portrait">
        {isTroop(p.kind) ? <Portrait kind={p.kind} f={b.factions[p.side]} /> : <Sprite {...buildingArt(p, b)} />}
        <div>
          <h3>{multi ? list.length + ' selected' : pieceName(b, p)}</h3>
          {multi && !units.length ? (
            <small>
              {s.name} · {list.reduce((n, q) => n + q.queue.length, 0)} queued
            </small>
          ) : multi ? (
            <div className="counts">
              {troops.map((k) => {
                const group = units.filter((q) => q.kind === k)
                return group.length ? (
                  <button
                    key={k}
                    onClick={() => {
                      c.choose(group)
                      update()
                    }}
                  >
                    <Portrait kind={k} f={b.factions[side]} />
                    {group.length}
                  </button>
                ) : null
              })}
            </div>
          ) : (
            <>
              <div className="bar">
                <div style={{ width: (100 * p.hp) / cap + '%', background: mine ? '#7ea659' : '#c4604a' }} />
              </div>
              <small>
                {Math.ceil(p.hp)} / {cap} HP {s.power > 0 && <> · {damage(b, p)} ATK</>}
              </small>
              {!mine ? (
                <small>
                  {p.side === neutral
                    ? 'Level ' +
                      worth(p.kind) +
                      (p.camp === undefined ? '' : ' · ' + tiers[packs[b.camps![p.camp].pack].tier] + ' camp')
                    : (allied(b, p.side, side) ? 'Ally ' : 'Enemy ') + (b.options.players?.[p.side].name ?? '')}
                </small>
              ) : p.kind === 'cart' ? (
                <small>{a && z ? routeIncome(a, z) + ' gold / trip' : 'Awaiting route'}</small>
              ) : (
                <Status b={b} p={p} />
              )}
            </>
          )}
        </div>
      </div>
      {mine && p.progress < 1 && (
        <div className="commands">
          <div className="queue">
            <span>{['Foundation', 'Frame', 'Finishing'][Math.floor(p.progress * 3)]}</span>
            <progress value={p.progress} max={1} />
          </div>
          <div className="actionList">
            <Action age={age} label="Add builder" onClick={() => c.assignIdle(p)}>
              <Users />
            </Action>
            <Action age={age} label="Cancel site" onClick={() => c.send({ type: 'abandon', id: p.id })}>
              <X />
            </Action>
            <span className="structure">
              Refund
              <br />
              {Object.entries(salvage(p))
                .map(([key, n]) => n + ' ' + key)
                .join(' · ')}
            </span>
          </div>
        </div>
      )}
      {own && (
        <div className="commands">
          {guild && (
            <div className="queue ageTarget">
              <strong>{guild.length ? 'Guild Age' : 'Ready for the Guild Age'}</strong>
              {!!guild.length && ' · Gather'}
              {guild.map(({ key, amount }) => (
                <span key={key}>
                  <Sprite sheet="supplies" index={resources.indexOf(key)} />
                  {amount} {key}
                </span>
              ))}
            </div>
          )}
          {queue && (
            <div className="queue">
              <span>
                {queue.name} · {Math.ceil(queue.seconds - p.training)}s
              </span>
              <progress value={p.training} max={queue.seconds} />
              {p.queue.map((k, i) => (
                <button
                  key={i}
                  className="cancelTraining"
                  title={'Cancel ' + product(k, age, house).name + ' and refund'}
                  aria-label={'Cancel ' + product(k, age, house).name}
                  onClick={() => c.send({ type: 'cancel', id: p.id, index: i })}
                >
                  {icon(k, b.factions[side])}
                  <X />
                </button>
              ))}
            </div>
          )}
          {builder && (
            <div className="categories">
              {groups.map((g, i) => (
                <button
                  key={g.label}
                  aria-pressed={c.category === i}
                  onClick={() => {
                    c.setCategory(i)
                  }}
                >
                  {g.label}
                </button>
              ))}
            </div>
          )}
          {!builder && military && (
            <div className="categories">
              {stances.map((stance) => (
                <button
                  key={stance}
                  title={orders[stance]}
                  aria-pressed={units.every((q) => (q.stance ?? 'Aggressive') === stance)}
                  onClick={() => c.send({ type: 'stance', ids: v.selected, stance })}
                >
                  {stance}
                </button>
              ))}
            </div>
          )}
          {p.kind === 'market' && (
            <div className="exchange">
              {goods.map((key) => (
                <div key={key}>
                  <span>
                    <Sprite sheet="supplies" index={resources.indexOf(key)} />
                    100 {key}
                  </span>
                  {[true, false].map((buy) => (
                    <button
                      key={String(buy)}
                      aria-label={
                        (buy ? 'Buy' : 'Sell') + ' 100 ' + key + ' for ' + price(b, side, key, buy) + ' gold'
                      }
                      title={(buy ? 'Buy' : 'Sell') + ' 100 ' + key + ' for gold'}
                      onClick={() => c.send({ type: 'trade', key, buy })}
                    >
                      {buy ? 'Buy' : 'Sell'} · {price(b, side, key, buy)} <Coins size={13} />
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
          {p.kind === 'market' && (
            <div className="shop" aria-label="Items for your hero">
              {items.map(
                (item, i) =>
                  item.price && (
                    <button key={item.name} onClick={() => c.buy(i)} aria-label={'Buy ' + item.name}>
                      <Icon item={i} />
                      <small>{item.price}</small>
                      <span className="tip">
                        <b>{item.name}</b>
                        {item.text}. Your hero must stand near a market.
                      </span>
                    </button>
                  ),
              )}
            </div>
          )}
          <div className="actionList">
            {p.kind === 'wall' && (
              <Action age={age} label="Add gate" onClick={() => c.send({ type: 'gatehouse', id: p.id })}>
                <Portrait kind="gate" />
              </Action>
            )}
            {p.kind === 'farm' && (
              <>
                <Action
                  age={age}
                  label={p.autoSeed === false ? 'Auto off' : 'Auto on'}
                  onClick={() => c.send({ type: 'autoSeed', id: p.id })}
                >
                  <Repeat />
                </Action>
                {!staffed(b, p) && (
                  <Action age={age} label="Add farmer" onClick={() => c.assignIdle(p)}>
                    <Users />
                  </Action>
                )}
                {p.crop === 0 && !p.sowing && (
                  <Action age={age} label="Replant" onClick={() => c.send({ type: 'reseed', id: p.id })}>
                    <Sprout />
                  </Action>
                )}
                <span className="structure">
                  {p.autoSeed === false ? 'Manual' : 'Automatic'} replanting costs {seedCost} wood per crop.
                </span>
              </>
            )}
            {builder &&
              groups[c.category].items.map((k) => (
                <Action key={k} onClick={() => build(k)} label={short(k)} s={local(k, house)} age={age}>
                  <Portrait kind={k} f={b.factions[side]} />
                </Action>
              ))}
            {available(b, p).map((k) => {
              const item = product(k, age, house)
              return (
                <Action
                  key={k}
                  s={item}
                  age={age}
                  label={
                    k === 'advance'
                      ? 'Advance'
                      : k === 'steel'
                        ? 'Steel'
                        : k === 'tools'
                          ? 'Tools'
                          : k === 'armor'
                            ? 'Armor'
                            : isTroop(k)
                              ? short(k)
                              : item.name.split(' ')[0]
                  }
                  onClick={(e) => c.train(k, e.shiftKey)}
                >
                  {icon(k, b.factions[side])}
                  {p.queue.includes(k) && (
                    <b className="queuedCount">{p.queue.filter((item) => item === k).length}</b>
                  )}
                </Action>
              )
            })}
            {list.every(canRally) && (
              <>
                <button
                  className="action"
                  aria-pressed={v.mapAction === 'rally'}
                  title="Set rally point (R)"
                  onClick={() => c.aim('rally')}
                >
                  <Flag fill={p.rally ? 'currentColor' : 'none'} />
                  <span>Rally</span>
                </button>
                {list.some((q) => q.rally) && (
                  <button
                    className="action"
                    title="Clear rally point"
                    aria-label="Clear rally point"
                    onClick={() => {
                      c.cancelMode()
                      if (c.send({ type: 'order', ids: v.selected })) c.notify('Rally point cleared')
                    }}
                  >
                    <FlagOff />
                    <span>Clear</span>
                  </button>
                )}
              </>
            )}
            {p.kind === 'hall' && (
              <Action
                age={age}
                label={alarm ? 'All clear' : 'Town bell'}
                onClick={() => {
                  if (c.send({ type: 'bell' }))
                    c.notify(alarm ? 'Villagers returning to work' : 'Villagers seeking shelter')
                }}
              >
                {alarm ? <BellOff /> : <BellRing />}
              </Action>
            )}
            {!multi && !!lodging[p.kind] && occupants(b, p).length > 0 && (
              <Action age={age} label="Unload" onClick={() => c.send({ type: 'unload', id: p.id })}>
                <DoorOpen />
              </Action>
            )}
            {units.length > 0 && (
              <>
                {hero &&
                  heroes[house].skills.map((skill, i) => {
                    const { level, seconds, key } = training[i]
                    const wait = Math.ceil(((hero.rest?.[i] ?? 0) - b.tick) / 10)
                    const locked = heroLevel(b.factions[side]) < level
                    return (
                      <Action
                        key={key}
                        age={age}
                        locked={locked}
                        label={locked ? 'Level ' + level : skill.name}
                        s={{
                          name: `${skill.name} (${key})`,
                          cost: {},
                          seconds: locked ? seconds : recharge(b.factions[side], i) / 10,
                          age: 0,
                          description: skill.text + (locked ? ` Your hero learns this at level ${level}.` : ''),
                        }}
                        onClick={() => c.unleash(i)}
                      >
                        <Icon house={house} skill={i} />
                        <kbd>{key}</kbd>
                        {!locked && wait > 0 && (
                          <em
                            className="rest"
                            style={{
                              height: Math.min(1, (wait * 10) / recharge(b.factions[side], i)) * 100 + '%',
                            }}
                          >
                            {wait}
                          </em>
                        )}
                      </Action>
                    )
                  })}
                {builder && (
                  <Action age={age} label="Drop off" onClick={() => c.send({ type: 'deliver', ids: v.selected })}>
                    <PackageCheck />
                  </Action>
                )}
                {units.some((q) => artillery(q.kind)) && (
                  <Action age={age} label="Bombard" onClick={() => c.route('bombard')}>
                    <Target />
                  </Action>
                )}
                {!builder && special && (
                  <Action
                    age={age}
                    label={
                      special.kind === 'cart'
                        ? 'Trade'
                        : special.kind === 'trebuchet'
                          ? special.deployed
                            ? 'Pack'
                            : 'Deploy'
                          : 'Explore'
                    }
                    onClick={() =>
                      c.send({
                        type: 'special',
                        ids: v.selected,
                        action:
                          special.kind === 'cart'
                            ? 'tradeRoute'
                            : special.kind === 'trebuchet'
                              ? 'deploy'
                              : 'explore',
                      })
                    }
                  >
                    {special.kind === 'cart' ? (
                      <Coins />
                    ) : special.kind === 'trebuchet' ? (
                      special.deployed ? (
                        <Package />
                      ) : (
                        <Tent />
                      )
                    ) : (
                      <Compass />
                    )}
                  </Action>
                )}
                {!builder && military && (
                  <Action
                    label="Attack-move"
                    age={age}
                    onClick={() => {
                      c.route('march')
                    }}
                  >
                    <Crosshair />
                  </Action>
                )}
                {!builder && military && (
                  <Action label="Patrol" age={age} onClick={() => c.route('patrol')}>
                    <Repeat />
                  </Action>
                )}
                {!builder && military && multi && (
                  <Action
                    label={formations[c.formation]}
                    age={age}
                    onClick={() => {
                      c.changeFormation()
                    }}
                  >
                    {[<Grid2X2 key="block" />, <AlignJustify key="line" />, <Grip key="spread" />][c.formation]}
                  </Action>
                )}
                <Action label="Stop" age={age} onClick={() => c.send({ type: 'order', ids: v.selected })}>
                  <Hand />
                </Action>
              </>
            )}
            {!units.length && p.kind !== 'farm' && p.kind !== 'keep' && !s.products.length && (
              <span className="structure">{s.description}</span>
            )}
          </div>
        </div>
      )}
    </>
  )
}
