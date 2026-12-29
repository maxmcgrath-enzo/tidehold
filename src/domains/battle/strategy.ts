import {
  sunspireReady,
  progress,
  levelOf,
  type Battle,
  type Building,
  type Product,
  type Material,
  heroes,
  heroLevel,
  maxItems,
  items,
  neutral,
  houses,
  shrineOwner,
  isMilitary,
  isTroop,
  isHealer,
  isBow,
  allied,
  type Side,
  type Level,
  type Research,
  population,
  maxHp,
  type Point,
} from './catalog'
import { worth } from './combat'
import { worldWidth, home, dist, deposits, remaining } from './world'
import { align } from './layout'
import { command, finished } from './orders'

export function playComputers(b: Battle) {
  b.factions.forEach((f, side) => {
    const level = levelOf(b, side)
    if (level && !f.defeated) playComputer(b, side, level)
  })
}
function playComputer(b: Battle, side: Side, level: Level) {
  const f = b.factions[side]
  const veteran = level === 'Veteran',
    passive = level === 'Peaceful'
  // In a planned match, computers get half of an army, raid half as often and advance at the pace of a person.
  const planned = b.options.seed !== undefined,
    strength = planned ? 0.5 : 1
  const all = finished(b, side)
  const workers = all.filter((p) => p.kind === 'worker')
  const army = all.filter((p) => isMilitary(p.kind))
  const { age, stock } = b.factions[side]
  const pop = population(b, side)
  const train = (building: Building, kind: Product) => {
    if (isTroop(kind) && pop.used + pop.queued >= pop.limit) return
    const p = all.find((p) => p.kind === building && !p.queue.length)
    if (!p || command(b, side, { type: 'train', id: p.id, kind })) return
    if (isTroop(kind)) pop.queued++
  }
  if (age && workers.length > 7) train('hall', 'hero')
  if (
    age < 3 &&
    (age === 0 || workers.length >= (planned ? 8 : 10)) &&
    (!planned || progress(b) >= [0.1, 0.3, 0.55][age])
  )
    train('hall', 'advance')
  if (workers.length < (planned ? (veteran ? 13 : 9) : veteran ? 19 : 13)) train('hall', 'worker')
  else train('hall', f.research.includes('tools') ? 'scribe' : 'tools')
  if (age && stock.food > 190 && stock.gold > 120)
    train('depot', b.factions[side].research.includes('carts') ? 'saws' : 'carts')
  if (age && stock.wood > 190 && stock.food > 220) train('mill', 'rotation')
  const base = home(side, b)
  const project = b.pieces.find((p) => p.side === side && p.progress < 1)
  if (project) {
    const builder = workers.find((p) => !p.order) ?? workers[0]
    if (builder && !workers.some((p) => p.order?.type === 'target' && p.order.id === project.id))
      builder.order = { type: 'target', id: project.id }
  } else if (workers.length) {
    const has = (kind: Building) => all.some((p) => p.kind === kind)
    function priority(): Building | undefined {
      // Computers stay at 80 places, so that people can have the larger army.
      if (pop.limit < 80 && pop.used + pop.queued >= pop.limit - 3) return 'house'
      if (!has('barracks')) return 'barracks'
      if (age && !has('stable')) return 'stable'
      if (all.filter((p) => p.kind === 'farm').length < (veteran ? 5 : 3)) return 'farm'
      if (age) {
        for (const k of ['tower', 'range', 'forge'] as const) if (!has(k)) return k
      }
      if (age >= 2) {
        for (const k of ['workshop', 'abbey', 'keep', 'academy'] as const) if (!has(k)) return k
      }
      if (!has('depot')) return 'depot'
      if (!has('mill')) return 'mill'
      if (
        age === 3 &&
        !passive &&
        b.tick > 3400 &&
        sunspireReady(b) &&
        !has('monument') &&
        stock.stone >= 550 &&
        stock.gold >= 600 &&
        stock.wood >= 650
      )
        return 'monument'
    }
    const kind = priority()
    if (kind) {
      const w = workers.find((p) => !p.order) ?? workers[0]
      for (let i = 0; i < 60; i++) {
        const a = 2.4 * i,
          r = 203 + Math.floor(i / 8) * 90
        const to = { x: base.x + Math.cos(a) * r, y: base.y + Math.sin(a) * r }
        if (!command(b, side, { type: 'build', ids: [w.id], kind, to: align(base, kind, to) })) break
      }
    }
  }
  const needs: Material[] = ['food', 'wood', 'gold', 'wood', 'food', 'gold', 'stone']
  workers.forEach((p, i) => {
    if (p.order) return
    const resource = needs[i % needs.length]
    const node = deposits(b)
      .filter((d) => d.key === resource && remaining(b, d))
      .sort((a, c) => dist(a, p) - dist(c, p))[0]
    if (node) p.order = { type: 'target', id: node.id }
  })
  const foes = b.pieces.filter((p) => !allied(b, p.side, side))
  const rival = foes.filter((p) => p.side !== neutral)
  const landmark = rival.find((p) => p.kind === 'monument' && p.progress === 1)
  const bows = rival.filter((p) => isBow(p.kind)).length
  if (age >= 2 && stock.gold > 200 && stock.food > 180) {
    const has = (k: Research) => f.research.includes(k)
    train('barracks', has('guards') ? 'halberds' : 'guards')
    train('academy', !has('ballistics') ? 'ballistics' : age === 3 && !has('cannons') ? 'cannons' : 'estates')
    if (age === 3) train('stable', 'lancers')
    train('abbey', 'telehealth')
  }
  if (army.length < strength * (passive ? 6 : veteran ? 38 : Math.min(23, 10 + Math.floor(b.tick / 480) * 2))) {
    if (age && stock.gold > 190) train('forge', f.research.includes('steel') ? 'armor' : 'steel')
    if (age > 1) {
      if (!army.some((p) => p.kind === 'medic')) train('abbey', 'medic')
      const guard = houses[f.house].elite
      if (!isHealer(guard) || army.filter((p) => p.kind === guard).length < 3) train('keep', guard)
      train(
        'workshop',
        age === 3 && !army.some((p) => p.kind === 'trebuchet')
          ? 'trebuchet'
          : army.some((p) => p.kind === 'catapult')
            ? 'ram'
            : 'catapult',
      )
      if (age === 3) train('academy', 'gunner')
    }
    if (age) train('range', bows >= 3 && b.tick % 60 === 0 ? 'skirmisher' : age > 1 ? 'bowman' : 'archer')
    train('barracks', b.tick % 60 === 0 ? 'pike' : 'sword')
    if (age) train('stable', 'knight')
  }
  const hero = army.find((p) => p.kind === 'hero' && !p.sheltered)
  // Use the strongest skill that is ready.
  if (hero)
    for (const skill of [2, 1, 0]) {
      const { radius, heal, harm, ward, inspire } = heroes[f.house].skills[skill]
      if (foes.filter((p) => !p.sheltered && dist(p, hero) < radius).length < 3) continue
      // Do not waste a skill that heals before the army is hurt.
      const hurt = army.filter((p) => dist(p, hero) < radius && p.hp < maxHp(b, p) * 0.8)
      if (heal && !harm && !ward && !inspire && hurt.length < 3) continue
      if (!command(b, side, { type: 'power', id: hero.id, skill })) break
    }
  // Drink a potion before the hero falls. Use the other items when a fight starts.
  if (hero && b.tick % 10 === 0) {
    const crowd = foes.filter((p) => !p.sheltered && dist(p, hero) < 200).length
    const slot = (f.items ?? []).findIndex((i) => {
      const { heal, home, radius } = items[i]
      return heal ? hero.hp < maxHp(b, hero) * 0.4 : radius !== undefined && !home && crowd > 3
    })
    if (slot >= 0) command(b, side, { type: 'item', id: hero.id, slot, action: 'use' })
  }
  const threats = rival.filter((p) => !p.sheltered && dist(p, base) < 530)
  const targetShrine = b.mission?.chapter === 1 ? b.shrines?.[1] : undefined
  const interval =
    b.mission?.chapter === 2
      ? 450
      : b.mission?.chapter === 1
        ? f.raid
          ? 520
          : 150
        : landmark
          ? 300
          : veteran
            ? planned
              ? 1560
              : 900
            : planned
              ? 2640
              : 1650
  // Rotate between enemy towns so one commander doesn't receive every raid.
  const halls = rival.filter((p) => p.kind === 'hall' && p.progress === 1)
  const objective = landmark ?? targetShrine ?? halls[(side + Math.floor(b.tick / interval)) % halls.length]
  const bank = +(base.x > worldWidth(b) / 2)
  const owner = b.shrines && shrineOwner(b.shrines[bank])

  if (threats.length) {
    command(b, side, {
      type: 'order',
      ids: army.filter((p) => dist(p, base) < 800).map((p) => p.id),
      order: { type: 'march', to: threats[0] },
    })
  } else if (
    !passive &&
    army.length >= 4 &&
    b.shrines &&
    b.tick % 600 === 0 &&
    (owner === undefined || !allied(b, owner, side))
  ) {
    const { x, y } = b.shrines[bank]
    command(b, side, { type: 'order', ids: [army[0].id], order: { type: 'march', to: { x, y } } })
  } else if (
    !passive &&
    objective &&
    b.tick - (f.raid ?? 0) >= interval &&
    army.length >= 5 &&
    progress(b) >= (veteran ? 0.2 : 0.3)
  ) {
    f.raid = b.tick
    const size =
      b.mission?.chapter === 2
        ? Math.floor(b.tick / 450) * 6
        : b.mission?.chapter === 1
          ? 5
          : landmark || (veteran && !planned)
            ? army.length
            : !planned
              ? 1 + Math.floor(b.tick / interval) * 2
              : // Raids grow with the planned length, so that one early battle does not decide the match.
                Math.ceil(army.length * Math.min(1, 0.15 + progress(b) * 0.35))
    const wave = army
      .slice(landmark ? 0 : 2)
      .filter((p) => dist(p, base) < 950)
      .slice(0, size)
    command(b, side, {
      type: 'order',
      ids: wave.map((p) => p.id),
      order: { type: 'march', to: { x: objective.x, y: objective.y } },
    })
  } else if (hero && !hero.order) {
    const near = <T extends Point>(list: T[] = []) =>
      list.filter((p) => dist(p, base) < 1000).sort((a, z) => dist(a, hero) - dist(z, hero))[0]
    const loot = (f.items?.length ?? 0) < maxItems ? near(b.items) : undefined
    const prey = near(foes.filter((p) => p.item !== undefined && worth(p.kind) <= 3 * heroLevel(f)))
    const party = army.filter((p) => p === hero || (!p.order && dist(p, base) < 950))
    if (loot)
      command(b, side, { type: 'order', ids: [hero.id], order: { type: 'move', to: { x: loot.x, y: loot.y } } })
    else if (prey && b.tick % 300 === 0 && party.length > 4 && hero.hp > maxHp(b, hero) * 0.6)
      command(b, side, {
        type: 'order',
        ids: party.map((p) => p.id),
        order: { type: 'march', to: { x: prey.x, y: prey.y } },
      })
  }
}
