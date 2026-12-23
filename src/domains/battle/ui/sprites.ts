import { troops, buildings, promotion, isTroop, type Faction, type Kind } from '../catalog'
export function artFor(kind: Kind, age = 0, f?: Faction, deployed = true) {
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
