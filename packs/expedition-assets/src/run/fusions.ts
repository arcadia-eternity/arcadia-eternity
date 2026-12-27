import {
  defineNativeEffect,
  EffectTrigger as At,
  SkillInstance,
  type Effect,
  type BaseMark,
  type ContentPrototypeData,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import type { effectId } from '@arcadia-eternity/const'

export interface FusionRule {
  readonly species: string
  readonly partners: readonly [string, string]
  readonly name: string
  readonly climax: string
  readonly climaxDescription: string
  readonly openingMark: string
  readonly trait: { name: string; description: string }
  readonly unlockNotice: string
}

export interface FusionBattleRule extends FusionRule {
  readonly elements: readonly [string, string]
  readonly effectId: effectId
  readonly effect: (marks: ReadonlyMap<string, BaseMark>) => Effect<At>
}

const requireForm = 'expedition/require-combined-form' as effectId

// Only the expedition host can deploy a preassembled form. It has no recruitment family.
export function fusionExtension(rules: readonly FusionBattleRule[]) {
  const species = new Map(rules.map(rule => [rule.species, rule]))
  const skills = new Set(rules.map(rule => rule.climax))
  const markIds = rules.map(rule => rule.openingMark)
  const effectIds = [requireForm, ...rules.map(rule => rule.effectId)]
  if (
    species.size !== rules.length ||
    new Set(markIds).size !== rules.length ||
    new Set(effectIds).size !== effectIds.length
  )
    throw Error('Duplicate expedition fusion')
  function extend(data: ContentPrototypeData): ContentPrototypeData {
    return {
      ...data,
      species: data.species.map(row => {
        if (!row || typeof row !== 'object' || !('id' in row) || typeof row.id !== 'string') return row
        const rule = species.get(row.id)
        if (!rule) return row
        return {
          ...row,
          battleOnly: false,
          element: rule.elements[0],
          elements: [...rule.elements],
          learnable_skills: [{ skill_id: rule.climax, level: 1, hidden: false }],
        }
      }),
      skills: data.skills.map(row =>
        row && typeof row === 'object' && 'id' in row && typeof row.id === 'string' && skills.has(row.id)
          ? { ...row, effect: [requireForm] }
          : row,
      ),
      marks: [
        ...data.marks,
        ...rules.map(rule => ({
          id: rule.openingMark,
          scope: 'pet',
          config: { persistent: true, destroyable: false, keepOnSwitchOut: true },
          effect: [rule.effectId],
        })),
      ],
    }
  }
  function effects(parent: TrustedEffectFactory): TrustedEffectFactory {
    return marks => {
      const inherited = parent(marks)
      const effects = new Map(inherited.effects)
      if (effectIds.some(key => effects.has(key))) throw Error('Duplicate expedition form effect')
      effects.set(
        requireForm,
        defineNativeEffect({
          id: requireForm,
          triggers: [At.OnDetermineSelections, At.BeforeUseSkillCheck],
          apply(ctx) {
            const skill = ctx.source
            const actor = ctx.parent.pet
            if (!(skill instanceof SkillInstance) || skill.owner !== actor) return
            const rule = species.get(actor.base.id)
            if (
              rule &&
              actor.base === actor.originalSpecies &&
              rule.climax === skill.baseId &&
              actor.marks.some(m => m.baseId === rule.openingMark)
            )
              return
            if (ctx.trigger === At.OnDetermineSelections)
              ctx.parent.disable(s => s.type === 'use-skill' && s.skill === skill.id)
            else if (ctx.parent.skill === skill) ctx.parent.available = false
          },
        }),
      )
      for (const rule of rules) effects.set(rule.effectId, rule.effect(marks))
      return { ...inherited, effects }
    }
  }
  return { extend, effects, effectIds, markIds }
}
