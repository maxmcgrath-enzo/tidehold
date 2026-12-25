import { ages } from '../catalog'
import { numerals } from './pageantry'
import { Crest } from './Setup'
export { numerals }
const unlocks = [
  '',
  'Town Halls, archers and cavalry unlocked',
  'Citadels, healers and siege unlocked',
  'All forces and defenses gain 30% attack',
]

export function AgeNotice({ age, house }: { age: number; house: number }) {
  return (
    <div className="ageNotice" role="status">
      <Crest house={house} />
      <div>
        <strong>Age {numerals[age]} reached</strong>
        <h2>{ages[age]} Age</h2>
        <p>{unlocks[age]}</p>
      </div>
    </div>
  )
}
