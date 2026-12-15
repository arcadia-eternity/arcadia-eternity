import type { MarkTarget, OperationDeclaration } from '@arcadia-eternity/battle/authoring'

export const combatStats = ['atk', 'def', 'spa', 'spd', 'spe'] as const

export function stageOperations(
  target: MarkTarget | undefined,
  direction: 'up' | 'down',
  stats: readonly (typeof combatStats)[number][] = combatStats,
): OperationDeclaration[] {
  return stats.map(stat => ({ operation: 'changeStatStage', target, stat, direction }))
}
