import { type Building, type Effect, type Kind, type Piece, isTroop } from '../catalog'

export type Moment = 'select' | 'move' | 'attack'
export const announcements = [
  'attack',
  'ally',
  'food',
  'wood',
  'gold',
  'stone',
  'homes',
  'built',
  'research',
  'age',
  'fallen',
  'hero',
  'victory',
  'defeat',
] as const
export type Line = (typeof announcements)[number]
// The sound of a building when you select it.
export const placeSound: Record<Building, string> = {
  hall: 'hall',
  house: 'house',
  barracks: 'barracks',
  farm: 'farm',
  tower: 'tower',
  stable: 'stable',
  mill: 'mill',
  depot: 'depot',
  market: 'market',
  forge: 'forge',
  range: 'range',
  workshop: 'workshop',
  keep: 'keep',
  abbey: 'abbey',
  wall: 'keep',
  gate: 'keep',
  borough: 'hall',
  academy: 'abbey',
  beacon: 'tower',
  monument: 'hall',
}
export const effectSound = ({ harm, stun, heal, ward }: Partial<Effect>) =>
  harm ? 'harm' : stun ? 'stun' : heal ? 'mend' : ward ? 'ward' : 'inspire'
const crews: [string, Kind[]][] = [
  ['siege', ['catapult', 'ram', 'trebuchet', 'cart']],
  ['archer', ['archer', 'bowman', 'skirmisher', 'ranger', 'gunner']],
  ['rider', ['knight', 'rider', 'scout', 'lancer']],
]
// The folder in public/voice with the lines of this unit.
export function voiceOf(kind: Kind, house: number) {
  if (kind === 'hero') return 'hero' + house
  const crew = crews.find(([, kinds]) => kinds.includes(kind))?.[0]
  if (crew === 'siege') return crew
  if (house === 6)
    return kind === 'worker' ? 'caregiver' : kind === 'nurse' || kind === 'medic' ? 'nurse' : 'clinician'
  return crew ?? (kind === 'worker' ? 'villager' : kind === 'medic' ? 'healer' : 'soldier')
}
export const lines = (voice: string, moment: Moment) => (moment === 'select' && !voice.startsWith('hero') ? 3 : 2)
// A hero speaks for the group, then a fighter, then a villager.
export function speaker(units: Piece[]) {
  const troops = units.filter((p) => isTroop(p.kind))
  return (
    troops.find((p) => p.kind === 'hero') ??
    troops.find((p) => p.kind !== 'worker') ??
    (troops[0] as Piece | undefined)
  )
}
