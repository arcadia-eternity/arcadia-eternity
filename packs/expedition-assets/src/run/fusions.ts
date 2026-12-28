import {
  defineNativeEffect,
  EffectTrigger as At,
  SkillInstance,
  type Effect,
  type BaseMark,
  type ContentPrototypeData,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import { AttackTargetOpinion, Category, type effectId } from '@arcadia-eternity/const'

export interface FusionRule {
  readonly species: string
  readonly partners: readonly [string, string]
  readonly name: string
  readonly climax: string
  readonly climaxName: string
  readonly climaxDescription: string
  readonly mainline?: { readonly species: string; readonly climax: string; readonly mark?: string }
  readonly openingMark: string
  readonly emblemBonus?: { readonly required: readonly [string, string]; readonly mark: string }
  readonly trait: { name: string; description: string }
  readonly unlockNotice: string
}

export interface FusionBattleRule extends FusionRule {
  readonly elements: readonly [string, string]
  readonly num: number
  readonly baseStats: Record<'hp' | 'atk' | 'def' | 'spa' | 'spd' | 'spe', number>
  readonly heightRange: readonly [number, number]
  readonly weightRange: readonly [number, number]
  readonly attack: { element: string; power: number; rage: number; accuracy: number; sureHit: boolean }
  readonly effectId: effectId
  readonly inheritedAbility?: string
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
    skills.size !== rules.length ||
    new Set(markIds).size !== rules.length ||
    new Set(effectIds).size !== effectIds.length
  )
    throw Error('Duplicate expedition fusion')
  // Mainline fusion triggers would bypass the expedition's pair challenge.
  const triggers = new Map<string, Set<string>>()
  for (const rule of rules) {
    if (!rule.mainline) continue
    for (const partner of rule.partners) {
      const moves = triggers.get(partner) ?? new Set<string>()
      moves.add(rule.mainline.climax)
      triggers.set(partner, moves)
    }
  }
  function partnerLearnset(row: unknown) {
    if (!row || typeof row !== 'object' || !('id' in row) || typeof row.id !== 'string') return row
    const omitted = triggers.get(row.id)
    if (!omitted || !('learnable_skills' in row) || !Array.isArray(row.learnable_skills)) return row
    return { ...row, learnable_skills: row.learnable_skills.filter(move => !omitted.has(move.skill_id)) }
  }
  function extend(data: ContentPrototypeData): ContentPrototypeData {
    // A partial content pack may omit the partner and its ability.
    function inheritedEffects(id?: string) {
      if (!id) return []
      for (const mark of data.marks) {
        if (
          mark &&
          typeof mark === 'object' &&
          'id' in mark &&
          mark.id === id &&
          'effect' in mark &&
          Array.isArray(mark.effect)
        )
          return mark.effect
      }
      return []
    }
    return {
      ...data,
      species: [
        ...data.species.map(partnerLearnset),
        ...rules.map(rule => ({
          id: rule.species,
          num: rule.num,
          element: rule.elements[0],
          elements: [...rule.elements],
          baseStats: { ...rule.baseStats },
          genderRatio: 'Fusion',
          heightRange: [...rule.heightRange],
          weightRange: [...rule.weightRange],
          ability: [],
          emblem: [],
          learnable_skills: [{ skill_id: rule.climax, level: 1, hidden: false }],
        })),
      ],
      skills: [
        ...data.skills,
        ...rules.map(rule => ({
          id: rule.climax,
          category: Category.Climax,
          target: AttackTargetOpinion.opponent,
          ...rule.attack,
          effect: [requireForm],
        })),
      ],
      marks: [
        ...data.marks,
        ...rules.map(rule => ({
          id: rule.openingMark,
          scope: 'pet',
          config: { persistent: true, destroyable: false, keepOnSwitchOut: true },
          effect: [rule.effectId, ...inheritedEffects(rule.inheritedAbility)],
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
