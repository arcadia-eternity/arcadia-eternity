import { planner, plannerId, finaleEffect, finaleEffectId, finaleMarks, underworld } from './finale'
import { guardianBreak, guardianBreakCapacity, breakEffectId, breakEffect } from './guardianBreaks'
import {
  effectAuthoring as sdk,
  EffectTrigger,
  MarkInstanceImpl,
  Pet,
  RageContext,
  UseSkillContext,
  changeRage,
  defineNativeEffect,
  type ContentPrototypeData,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import type { effectId } from '@arcadia-eternity/const'
import { guardian, guardianEffect, guardianEffectId, guardianTraits } from './guardians'

export const starBleed = 'expedition/one-turn-bleed' as effectId
export const bossEffectId = 'expedition/telegraph' as effectId
export function extendBosses(data: ContentPrototypeData): ContentPrototypeData {
  return {
    ...data,
    // The 0.1.1 archive shares a three-turn bleed with the heart shadow.
    // Future packs that supply their own behavior bypass this replacement.
    skills: data.skills.map(skill =>
      skill &&
      typeof skill === 'object' &&
      'id' in skill &&
      skill.id === 'star-shadow-community:skill_xingchenpomie' &&
      'effect' in skill &&
      Array.isArray(skill.effect) &&
      skill.effect.includes('effect_skill_add_liuxie_50_opponent')
        ? { ...skill, effect: skill.effect.map(id => (id === 'effect_skill_add_liuxie_50_opponent' ? starBleed : id)) }
        : skill,
    ),
    marks: [
      ...data.marks,
      ...finaleMarks,
      {
        id: guardian,
        config: { persistent: true, destroyable: false, keepOnSwitchOut: true, maxStacks: Number.MAX_SAFE_INTEGER },
        effect: [guardianEffectId],
      },
      {
        id: guardianBreak,
        config: { persistent: true, destroyable: false, keepOnSwitchOut: true, maxStacks: guardianBreakCapacity },
        effect: [breakEffectId],
      },
      ...guardianTraits.map(id => ({
        id,
        config: { persistent: true, destroyable: false, keepOnSwitchOut: true, maxStacks: 1 },
        effect: [guardianEffectId],
      })),
      {
        id: underworld,
        config: { persistent: true, destroyable: false, keepOnSwitchOut: true, maxStacks: 1 },
        effect: [bossEffectId],
      },
    ],
  }
}
export function bossEffects(parent: TrustedEffectFactory): TrustedEffectFactory {
  return marks => {
    const original = parent(marks)
    const effects = new Map(original.effects)
    if (
      effects.has(plannerId) ||
      effects.has(finaleEffectId) ||
      effects.has(breakEffectId) ||
      effects.has(bossEffectId) ||
      effects.has(starBleed) ||
      effects.has(guardianEffectId)
    )
      throw Error('Duplicate boss effect')
    const bleed = marks.get('mark_liuxie')
    if (bleed)
      effects.set(
        starBleed,
        sdk.compileEffect({
          id: starBleed,
          triggers: [EffectTrigger.OnHit],
          when: sdk.conditions.selfUsesSkill,
          apply: sdk.targets.opponentActive.apply(sdk.ops.addMark(bleed, { stack: 50, duration: 1 })),
        }),
      )
    effects.set(plannerId, planner)
    effects.set(finaleEffectId, finaleEffect)
    effects.set(breakEffectId, breakEffect(marks))
    effects.set(guardianEffectId, guardianEffect)
    effects.set(
      bossEffectId,
      defineNativeEffect({
        id: bossEffectId,
        triggers: [EffectTrigger.OnBeforeCalculateDamage, EffectTrigger.TurnEnd],
        apply(ctx) {
          const { source } = ctx
          if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet))
            throw Error('Invalid boss binding')
          const pet = source.owner
          if (!pet.owner || pet.currentHp <= 0 || pet.species.id !== 'pet_baozousadan') return
          const owner = pet.owner
          if (ctx.trigger === EffectTrigger.TurnEnd) changeRage(new RageContext(ctx, owner, 'effect', 'add', 30))
          if (ctx.trigger === EffectTrigger.OnBeforeCalculateDamage) {
            const damage = ctx.parent
            const cast = damage.parent
            // One bonus per cast, subject to the normal shield and damage rules.
            if (
              cast instanceof UseSkillContext &&
              cast.pet === pet &&
              cast.landedHitCount === 1 &&
              damage.target.owner !== owner &&
              damage.effectiveness > 0
            ) {
              const extra = Math.floor((pet.stat.maxHp - pet.currentHp) / 20)
              if (extra > 0) damage.addModified(0, extra, source.id)
            }
          }
        },
      }),
    )
    return { ...original, effects }
  }
}
