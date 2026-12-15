import { sha256Hex } from './sha256'

export const markRelationTypes = {
  add: 'adds',
  remove: 'removes',
  consume: 'consumes',
  modify: 'modifies',
  check: 'checks',
} as const

export type MarkOperation = keyof typeof markRelationTypes
export const markTargets = [
  'self',
  'opponent',
  'ally',
  'field',
  'selfPlayer',
  'opponentPlayer',
  'skillTarget',
  'hitTarget',
] as const
export type MarkTarget = (typeof markTargets)[number]

export interface MarkRelationFilter {
  readonly operation?: MarkOperation
  readonly markId?: string
  readonly target?: MarkTarget
}

export function matchesMarkRelation(row: MarkRelationFilter, filter: MarkRelationFilter) {
  return (
    (filter.operation === undefined || row.operation === filter.operation) &&
    (filter.markId === undefined || row.markId === filter.markId) &&
    (filter.target === undefined || row.target === filter.target)
  )
}

export interface EffectMarkRelation {
  readonly markId: string
  readonly relationType: (typeof markRelationTypes)[MarkOperation]
  readonly target?: MarkTarget
}

export type EffectMarkRelations = Readonly<Record<string, readonly EffectMarkRelation[]>>

export function skillMarkRelationKey(skillId: string): string {
  const key = `ae:skill:${skillId}`
  return key.length <= 256 ? key : `ae:skill-hash:${sha256Hex(skillId)}`
}
