import type { Companion } from '../run/companions'

export const standardCompanions: readonly Companion[] = [
  { ability: 'mark_ability_caibao', incomePercent: 20 },
  { ability: 'mark_ability_rumeng', dream: true },
  { ability: 'mark_ability_sucheng', gain: (base, wins) => base + Math.floor((base + (wins % 2)) / 2) },
]
