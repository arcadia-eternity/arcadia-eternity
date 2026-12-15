import { sha256Hex } from './sha256'

export interface EffectMarkRelation {
  readonly markId: string
  readonly relationType: 'adds' | 'removes' | 'consumes'
}

export type EffectMarkRelations = Readonly<Record<string, readonly EffectMarkRelation[]>>

export function skillMarkRelationKey(skillId: string): string {
  const key = `ae:skill:${skillId}`
  return key.length <= 256 ? key : `ae:skill-hash:${sha256Hex(skillId)}`
}
