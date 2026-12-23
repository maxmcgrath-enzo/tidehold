import {
  type Battle,
  type Building,
  type Product,
  type Material,
  houses,
  shrineOwner,
  isMilitary,
  population,
} from './catalog'
import { home, dist, deposits, remaining } from './world'
import { command, finished } from './orders'

export function playComputer(b: Battle) {
  const side = 1
  const veteran = b.options.difficulty === 'Veteran',
    passive = b.options.difficulty === 'Peaceful'
  const all = finished(b, side)
  const workers = all.filter((p) => p.kind === 'worker')
  const army = all.filter((p) => isMilitary(p.kind))
  const { age, stock } = b.factions[side]
  const pop = population(b, side)
  const train = (building: Building, kind: Product) => {
    const p = all.find((p) => p.kind === building && !p.queue.length)
    if (p) return command(b, side, { type: 'train', id: p.id, kind })
  }
  if (age < 3 && (age === 0 || workers.length >= 10)) train('hall', 'advance')
  if (workers.length < (veteran ? 19 : 13)) train('hall', 'worker')
  else train('hall', 'tools')
  if (age && stock.food > 190 && stock.gold > 120)
    train('depot', b.factions[side].research.includes('carts') ? 'saws' : 'carts')
  if (age && stock.wood > 190 && stock.food > 220) train('mill', 'rotation')
  const base = home(side)
  const project = b.pieces.find((p) => p.side === side && p.progress < 1)
  if (project) {
    const builder = workers.find((p) => !p.order) ?? workers[0]
    if (builder && !workers.some((p) => p.order?.type === 'target' && p.order.id === project.id))
      builder.order = { type: 'target', id: project.id }
  } else if (workers.length) {
    const has = (kind: Building) => all.some((p) => p.kind === kind)
    function priority(): Building | undefined {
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
        if (!command(b, side, { type: 'build', ids: [w.id], kind, to })) break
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
  const rival = b.pieces.filter((p) => p.side === 0)
  const landmark = rival.find((p) => p.kind === 'monument' && p.progress === 1)
  const bows = rival.filter((p) => p.kind === 'archer' || p.kind === 'bowman' || p.kind === 'rider').length
  if (age >= 2 && stock.gold > 200 && stock.food > 180) {
    const has = (k: (typeof b.factions)[1]['research'][number]) => b.factions[1].research.includes(k)
    train('barracks', has('guards') ? 'halberds' : 'guards')
    train('academy', !has('ballistics') ? 'ballistics' : age === 3 && !has('cannons') ? 'cannons' : 'estates')
    if (age === 3) train('stable', 'lancers')
  }
  if (army.length < (passive ? 6 : veteran ? 38 : Math.min(23, 10 + Math.floor(b.tick / 480) * 2))) {
    if (age && stock.gold > 190) train('forge', b.factions[1].research.includes('steel') ? 'armor' : 'steel')
    if (age > 1) {
      if (!army.some((p) => p.kind === 'medic')) train('abbey', 'medic')
      train('keep', houses[b.factions[side].house].elite)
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
  const threats = rival.filter((p) => !p.sheltered && dist(p, base) < 530)
  const targetShrine = b.mission?.chapter === 1 ? b.shrines?.[1] : undefined
  const objective = landmark ?? targetShrine ?? home(0)
  const interval =
    b.mission?.chapter === 2
      ? 450
      : b.mission?.chapter === 1
        ? b.raid
          ? 520
          : 150
        : landmark
          ? 300
          : veteran
            ? 780
            : 1320

  if (threats.length) {
    command(b, side, {
      type: 'order',
      ids: army.filter((p) => dist(p, base) < 800).map((p) => p.id),
      order: { type: 'march', to: threats[0] },
    })
  } else if (!passive && army.length >= 4 && b.shrines && b.tick % 600 === 0 && shrineOwner(b.shrines[1]) !== 1) {
    const { x, y } = b.shrines[1]
    command(b, side, { type: 'order', ids: [army[0].id], order: { type: 'march', to: { x, y } } })
  } else if (!passive && b.tick - b.raid >= interval && army.length >= 5) {
    b.raid = b.tick
    const size =
      b.mission?.chapter === 2
        ? Math.floor(b.tick / 450) * 6
        : b.mission?.chapter === 1
          ? 5
          : veteran || landmark
            ? army.length
            : 1 + Math.floor(b.tick / 1320) * 3
    const wave = army
      .slice(landmark ? 0 : 2)
      .filter((p) => dist(p, base) < 950)
      .slice(0, size)
    command(b, side, {
      type: 'order',
      ids: wave.map((p) => p.id),
      order: { type: 'march', to: { x: objective.x, y: objective.y } },
    })
  }
}
