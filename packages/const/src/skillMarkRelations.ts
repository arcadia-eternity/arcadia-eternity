import { sha256Hex } from './sha256'

export const markRelationTypes = {
  add: 'adds',
  remove: 'removes',
  consume: 'consumes',
  modify: 'modifies',
  transfer: 'transfers',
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

export interface MarkFilter {
  readonly tag?: string | readonly string[]
  readonly isShield?: boolean
  readonly idPrefix?: string
}

export function normalizeMarkSelection(filter: MarkFilter): MarkFilter {
  const valid = (value: unknown) => typeof value === 'string' && !!value.trim()
  if (!filter || typeof filter !== 'object' || Array.isArray(filter)) throw new Error('Invalid mark filter')
  const { tag, isShield, idPrefix } = filter
  if (
    Object.keys(filter).some(key => !['tag', 'isShield', 'idPrefix'].includes(key)) ||
    (tag === undefined && isShield === undefined && idPrefix === undefined) ||
    (tag !== undefined && !(Array.isArray(tag) ? tag.length && tag.every(valid) : valid(tag))) ||
    (isShield !== undefined && typeof isShield !== 'boolean') ||
    (idPrefix !== undefined && !valid(idPrefix))
  )
    throw new Error('Invalid mark filter')
  return Object.freeze({ tag: Array.isArray(tag) ? Object.freeze([...tag]) : tag, isShield, idPrefix })
}

interface MarkTraits {
  readonly tags?: readonly string[]
  readonly config?: { readonly isShield?: boolean }
}

export function matchesMarkFilter(id: string, mark: MarkTraits, filter: MarkFilter): boolean {
  const { tag, isShield, idPrefix } = filter
  return (
    (idPrefix === undefined || id.startsWith(idPrefix)) &&
    (isShield === undefined || (mark.config?.isShield ?? false) === isShield) &&
    (tag === undefined ||
      (typeof tag === 'string' ? !!mark.tags?.includes(tag) : tag.some(item => mark.tags?.includes(item))))
  )
}

export interface MarkRelationFilter {
  readonly operation?: MarkOperation
  readonly markId?: string
  readonly from?: MarkTarget
  readonly target?: MarkTarget
  readonly mark?: MarkFilter
}

export function matchesMarkRelation(row: MarkRelationFilter, filter: MarkRelationFilter, mark?: MarkTraits) {
  return (
    (filter.operation === undefined || row.operation === filter.operation) &&
    (filter.markId === undefined || row.markId === filter.markId) &&
    (filter.from === undefined || row.from === filter.from) &&
    (filter.target === undefined || row.target === filter.target) &&
    (filter.mark === undefined || (!!mark && !!row.markId && matchesMarkFilter(row.markId, mark, filter.mark)))
  )
}

export interface EffectMarkRelation {
  readonly markId: string
  readonly isShield?: boolean
  /** Possible initial stack values at author defaults. Omitted for computed or unknown amounts. */
  readonly stackAmounts?: readonly (number | 'default')[]
  readonly relationType: (typeof markRelationTypes)[MarkOperation]
  readonly from?: MarkTarget
  readonly target?: MarkTarget
}

export type EffectMarkRelations = Readonly<Record<string, readonly EffectMarkRelation[]>>

export function skillMarkRelationKey(skillId: string): string {
  const key = `ae:skill:${skillId}`
  return key.length <= 256 ? key : `ae:skill-hash:${sha256Hex(skillId)}`
}
