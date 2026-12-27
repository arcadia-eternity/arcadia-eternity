import {
  AddMarkContext,
  addMark,
  defineNativeEffect,
  EffectTrigger as At,
  MarkInstanceImpl,
  SkillInstance,
  type ContentPrototypeData,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import { Category, type effectId } from '@arcadia-eternity/const'

export const kaiyiClimax = 'skill_leimingyanpozhan'
export const thunderFireMark = 'expedition/thunder-fire'
const weather = 'expedition/switch-weather-after-electric-or-fire-hit' as effectId
const requireForm = 'expedition/require-combined-form' as effectId

// Only the expedition host receives a preassembled form. It has no recruitment family.
function extend(data: ContentPrototypeData): ContentPrototypeData {
  return {
    ...data,
    species: data.species.map(row =>
      row && typeof row === 'object' && 'id' in row && row.id === 'pet_kaiyi'
        ? {
            ...row,
            battleOnly: false,
            element: 'Electric',
            elements: ['Electric', 'Fire'],
            learnable_skills: [{ skill_id: kaiyiClimax, level: 1, hidden: false }],
          }
        : row,
    ),
    skills: data.skills.map(row =>
      row && typeof row === 'object' && 'id' in row && row.id === kaiyiClimax ? { ...row, effect: [requireForm] } : row,
    ),
    marks: [
      ...data.marks,
      {
        id: thunderFireMark,
        scope: 'pet',
        config: { persistent: true, destroyable: false, keepOnSwitchOut: true },
        effect: [weather],
      },
    ],
  }
}

function effects(parent: TrustedEffectFactory): TrustedEffectFactory {
  return marks => {
    const inherited = parent(marks)
    const effects = new Map(inherited.effects)
    if (effects.has(weather) || effects.has(requireForm)) throw Error('Duplicate expedition form effect')
    effects.set(
      requireForm,
      defineNativeEffect({
        id: requireForm,
        triggers: [At.OnDetermineSelections, At.BeforeUseSkillCheck],
        apply(ctx) {
          const skill = ctx.source
          const actor = ctx.parent.pet
          if (!(skill instanceof SkillInstance) || skill.owner !== actor) return
          if (
            actor.base === actor.originalSpecies &&
            actor.base.id === 'pet_kaiyi' &&
            actor.marks.some(m => m.baseId === thunderFireMark)
          )
            return
          if (ctx.trigger === At.OnDetermineSelections)
            ctx.parent.disable(s => s.type === 'use-skill' && s.skill === skill.id)
          else if (ctx.parent.skill === skill) ctx.parent.available = false
        },
      }),
    )
    effects.set(
      weather,
      defineNativeEffect({
        id: weather,
        triggers: [At.SkillUseEnd],
        apply(ctx) {
          const cast = ctx.parent
          if (
            !(ctx.source instanceof MarkInstanceImpl) ||
            ctx.source.owner !== cast.pet ||
            !cast.landedHitCount ||
            cast.category === Category.Status
          )
            return
          const next =
            cast.element === 'Fire'
              ? 'mark_global_leibaotian'
              : cast.element === 'Electric'
                ? 'mark_global_yanre'
                : undefined
          if (next) addMark(new AddMarkContext(ctx, ctx.battle, marks.get(next)!))
        },
      }),
    )
    return { ...inherited, effects }
  }
}

export const kaiyiExtension = { extend, effects, effectIds: [weather, requireForm] }
