import {
  markRelationTypes,
  skillMarkRelationKey,
  type EffectMarkRelation,
  type EffectMarkRelations,
} from '@arcadia-eternity/const'
import type { BaseSkill } from '../skill'
import { skillMarkRelations } from './authoring/runtime'
import { matchesRelation } from './authoring/mark-relations'

export function collectEffectMarkRelations(skills: readonly BaseSkill[]): EffectMarkRelations {
  const relations = new Map<string, EffectMarkRelation[]>()
  function add(effectId: string, row: EffectMarkRelation) {
    const rows = relations.get(effectId) ?? []
    if (
      rows.some(
        entry =>
          entry.markId === row.markId &&
          entry.relationType === row.relationType &&
          entry.from === row.from &&
          entry.target === row.target,
      )
    )
      return
    rows.push(row)
    relations.set(effectId, rows)
  }
  for (const skill of skills) {
    for (const row of skillMarkRelations(skill)) {
      const { effectId, operation, markId, from, target } = row
      const isShield = matchesRelation(skill, row, { mark: { isShield: true } })
      const key = effectId.startsWith('ae:behavior:') ? skillMarkRelationKey(skill.id) : effectId
      add(key, {
        markId,
        relationType: markRelationTypes[operation],
        ...(from && { from }),
        ...(target && { target }),
        ...(isShield && { isShield }),
      })
    }
  }
  return Object.fromEntries(relations)
}
