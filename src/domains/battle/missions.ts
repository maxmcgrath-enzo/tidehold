import { type Battle, shrineOwner, monumentTicks } from './catalog'
import { createBattle, spawn, home } from './world'

export const chapters = [
  {
    title: 'The Empty Granary',
    map: 1,
    house: 0,
    start: 'Stronghold',
    art: 'cart',
    target: 240,
    story:
      'A poor harvest has left the villages of Amber Vale short of grain. The coast can send supplies if you raise enough gold before the raiders reach the valley.',
    goal: 'Earn 240 gold from caravans',
    hint: 'Build a second market well away from the first, then train caravans at either market. Keep the road safe.',
  },
  {
    title: 'Oaths at the Ford',
    map: 0,
    house: 2,
    start: 'Stronghold',
    art: 'rider',
    target: 300,
    story:
      'The northern guard will open the pass for a banner flown at both river shrines. Ironcliff patrols the far bank and will contest your claim.',
    goal: 'Hold both shrines for 30 seconds',
    hint: 'Take the two gold diamonds on the minimap. Leave a guard at each. A contested shrine resets the timer.',
  },
  {
    title: 'The Last Light',
    map: 2,
    house: 1,
    start: 'Imperial',
    art: 'monument',
    target: monumentTicks,
    story:
      'The valley has united behind you. Raise the Sunspire above the pines to signal the fleet. The enemy has one last chance to silence it.',
    goal: 'Defend the Sunspire for two minutes',
    hint: 'Select villagers, then Civic and Sunspire. Build together and cover all three bridges. The first assault comes after 45 seconds.',
  },
] as const
export function campaign(chapter: number) {
  const { map, house, start } = chapters[chapter]
  const b = createBattle({ map, house, start, difficulty: 'Standard' }, false)
  b.mission = { chapter, progress: 0 }
  const a = home(0)
  if (chapter === 0) {
    spawn(b, 0, 'scout', { x: a.x + 350, y: a.y + 95 })
  } else if (chapter === 1) {
    for (let i = 0; i < 4; i++) spawn(b, 0, 'rider', { x: a.x + 400 + i * 39, y: a.y + 113 })
  }
  return b
}
export function checkMission(b: Battle) {
  const m = b.mission
  if (!m || b.winner !== undefined) return
  if (m.chapter === 1)
    m.progress = b.shrines?.every((s) => shrineOwner(s) === 0 && !s.contested) ? m.progress + 1 : 0
  if (m.chapter === 2) m.progress = b.pieces.find((p) => p.side === 0 && p.kind === 'monument')?.triumph ?? 0
  if (m.progress >= chapters[m.chapter].target) {
    b.winner = 0
    b.victory = 'mission'
  }
}
export function missionSummary(b: Battle) {
  const m = b.mission!
  const details = chapters[m.chapter]
  const value = m.chapter === 0 ? Math.floor(m.progress) : Math.floor(m.progress / 10)
  const total = m.chapter === 0 ? details.target : details.target / 10
  return {
    ...details,
    status: Math.min(value, total) + ' / ' + total + (m.chapter === 0 ? ' gold' : 's'),
    fraction: Math.min(1, m.progress / details.target),
  }
}
