import { troops, buildings, promotion, isTroop, type Faction, type Kind } from '../catalog'
// Cells of the houses sheet. The two buildings belong to house Enzo only.
const houseArt: Kind[] = ['nurse', 'sentinel', 'ranger', 'lancer', 'house', 'hall']
export function artFor(kind: Kind, age = 0, f?: Pick<Faction, 'house' | 'research'>, deployed = true) {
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
