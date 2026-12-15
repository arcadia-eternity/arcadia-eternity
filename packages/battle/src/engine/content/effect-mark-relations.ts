import type { EffectMarkRelation, EffectMarkRelations } from '@arcadia-eternity/const'
import type { BaseSkill } from '../skill'
import { skillParameters } from './authoring/runtime'

export function collectEffectMarkRelations(
  skills: readonly BaseSkill[],
  manual: EffectMarkRelations = {},
): EffectMarkRelations {
  const relations = new Map<string, EffectMarkRelation[]>()
  function add(effectId: string, row: EffectMarkRelation) {
    const rows = relations.get(effectId) ?? []
    if (rows.some(entry => entry.markId === row.markId && entry.relationType === row.relationType)) return
    rows.push(row)
    relations.set(effectId, rows)
  }
  for (const [effectId, rows] of Object.entries(manual)) {
    for (const row of rows) if (row.markId !== 'unknown') add(effectId, row)
  }
  for (const skill of skills) {
    for (const { effectId, tags, markId } of skillParameters(skill)) {
      if (!markId) continue
      if (tags.includes('skill_effect_stack') || tags.includes('skill_effect_probability'))
        add(effectId, { markId, relationType: 'adds' })
      if (tags.includes('skill_effect_consume_stack')) add(effectId, { markId, relationType: 'consumes' })
    }
  }
  return Object.fromEntries(relations)
}
