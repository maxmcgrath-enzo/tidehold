import { type Kind, type Piece, isTroop } from '../catalog'

export type Moment = 'select' | 'move' | 'attack'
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
