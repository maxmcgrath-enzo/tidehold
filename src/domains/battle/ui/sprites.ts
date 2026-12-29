import { creatures, troops, buildings, promotion, isTroop, type Faction, type Kind } from '../catalog'
// House Enzo has its own sheets of six cells. Walls, fields and building sites are the same for each house.
const enzoCells: [EnzoSheet, (Kind | undefined)[]][] = [
  ['enzoCare', ['worker', 'sword', 'archer', 'knight', 'pike', 'medic']],
  ['enzoCrew', ['bowman', 'scout', 'skirmisher', 'gunner', 'cart', 'ram']],
  ['enzoWorks', ['catapult', 'trebuchet', undefined, 'gate', 'beacon', 'tower']],
  ['enzoTown', ['barracks', 'stable', 'mill', 'depot', 'market', 'forge']],
  ['enzoOffice', ['range', 'workshop', 'keep', 'abbey', 'borough', 'monument']],
  ['enzoHalls', ['academy', undefined, undefined, 'house']],
]
export const enzoSheets = [
  'enzoCare',
  'enzoCrew',
  'enzoWorks',
  'enzoTown',
  'enzoOffice',
  'enzoHalls',
  'enzoElite',
  'enzoLabor',
] as const
type EnzoSheet = (typeof enzoSheets)[number]
function enzoArt(kind: Kind, age: number, f: Pick<Faction, 'research'>, deployed: boolean) {
  const cell = (sheet: EnzoSheet, index: number) => ({ sheet, index })
  const better = promotion(f, kind)
  if (better) return isTroop(kind) ? cell('enzoElite', better.index) : cell('enzoHalls', kind === 'house' ? 4 : 5)
  if (kind === 'hall' && age >= 2) return cell('enzoHalls', age - 1)
  if (kind === 'trebuchet' && !deployed) return cell('enzoWorks', 2)
  for (const [sheet, kinds] of enzoCells) {
    const index = kinds.indexOf(kind)
    if (index >= 0) return cell(sheet, index)
  }
}
// Cells of the houses sheet. The hall belongs to house Enzo only.
const houseArt: Kind[] = ['nurse', 'sentinel', 'ranger', 'lancer', 'house', 'hall']
// Units with painted frames for the walk and the blow. The other units have one picture, moved by code.
export const motions = ['worker', 'sword', 'archer', 'knight', 'pike'] as const
export const enzoMotions = [
  'enzoWorker',
  'enzoSword',
  'enzoArcher',
  'enzoKnight',
  'enzoPike',
  'enzoMedic',
] as const
export type Motion = (typeof motions)[number] | (typeof enzoMotions)[number]
export const motionFor = ({ sheet, index }: { sheet: string; index: number }): Motion | undefined =>
  sheet === 'army' ? motions[index] : sheet === 'enzoCare' ? enzoMotions[index] : undefined
// The row and frame of a motion sheet, or nothing while the unit stands. One stride is the ground that 8 frames cover.
export function motionFrame(walk: number, pace: number, prep: number, after: number, stride = 48) {
  if (after < 4) return { row: 1, index: 4 + Math.floor(Math.max(0, after)) }
  if (prep > 0) return { row: 1, index: Math.min(3, Math.floor(prep * 4)) }
  if (pace > 0.15) return { row: 0, index: Math.floor((walk / stride) * 8) % 8 }
}
export function artFor(kind: Kind, age = 0, f?: Pick<Faction, 'house' | 'research'>, deployed = true) {
  const wild = Object.keys(creatures).indexOf(kind)
  // The last cell of the first sheet is the item chest.
  if (wild >= 5) return { sheet: 'beasts', index: wild - 5 } as const
  if (wild >= 0) return { sheet: 'creatures', index: wild } as const
  if (kind === 'hero' && f?.house !== 4)
    return { sheet: 'heroes', index: [0, 1, 2, 3, 0, 4, 5][f?.house ?? 0] } as const
  if (kind === 'hero') return { sheet: 'champion', index: 0 } as const
  const care = f?.house === 6 && enzoArt(kind, age, f, deployed)
  if (care) return care
  const own = houseArt.indexOf(kind)
  if (own >= 0 && (isTroop(kind) || f?.house === 6)) return { sheet: 'houses', index: own } as const
  if (kind === 'hall' && age === 0) return { sheet: 'ages', index: 3 } as const
  if (kind === 'house' && age >= 1 && (age === 3 || !f?.research.includes('estates')))
    return { sheet: 'ages', index: age - 1 } as const
  if (kind === 'barracks' && age >= 2) return { sheet: 'ages', index: age + 2 } as const
  const upgraded = f && promotion(f, kind)
  if (upgraded) return { sheet: isTroop(kind) ? 'veterans' : 'dominion', index: upgraded.index } as const
  if (kind === 'trebuchet' && !deployed) return { sheet: 'expedition', index: 5 } as const
  if (kind === 'hall' && age >= 2) return { sheet: 'strongholds' as const, index: age + 2 }
  const i = isTroop(kind) ? troops.indexOf(kind) : buildings.indexOf(kind)
  if (isTroop(kind) && i >= 12) return { sheet: 'expedition', index: i - 12 } as const
  if (!isTroop(kind) && i >= 16) return { sheet: 'dominion', index: i - 16 } as const
  const sheet = isTroop(kind)
    ? i >= 6
      ? 'vanguard'
      : 'army'
    : i >= 12
      ? 'strongholds'
      : i >= 6
        ? 'guilds'
        : 'village'
  return { sheet, index: i % 6 } as const
}
