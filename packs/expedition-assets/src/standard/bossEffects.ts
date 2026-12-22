import { planner, plannerId, finaleEffect, finaleEffectId, finaleMarks } from './finale'
import { guardianBreak, guardianBreakCapacity, breakEffectId, breakEffect } from './guardianBreaks'
import {
  AddMarkContext,
  EffectTrigger,
  MarkInstanceImpl,
  Pet,
  RageContext,
  RemoveMarkContext,
  UseSkillContext,
  changeRage,
  removeMark,
  defineNativeEffect,
  type ContentPrototypeData,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import { Category, CleanStageStrategy, type effectId } from '@arcadia-eternity/const'
import { guardian, guardianEffect, guardianEffectId, guardianTraits } from './guardians'
import { intent, king, kingPhase, underworld } from './bossRules'

export const bossEffectId = 'expedition/telegraph' as effectId
export function extendBosses(data: ContentPrototypeData): ContentPrototypeData {
  return {
    ...data,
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
      ...[king, underworld].map(id => ({
        id,
        config: {
          persistent: true,
          destroyable: false,
          keepOnSwitchOut: true,
          defaultStacks: intent.idle,
          maxStacks: intent.liberated,
        },
        tags: id === king ? ['ability'] : [],
        effect: [bossEffectId],
      })),
    ],
  }
}
// Legacy charging and ready stacks expire like any other spent state.
export function nextIntent(state: number, phase: number) {
  // One decision window, even if the king stays in phase two after using his ultimate.
  if (phase === 2)
    return state === intent.bloodWindow || state === intent.bloodSpent ? intent.bloodSpent : intent.bloodWindow
  if (state === intent.bloodWindow || state === intent.bloodSpent) state = intent.idle
  if (state !== intent.idle && state !== intent.rest) return intent.rest
  if (phase === 3) return intent.first
  return intent.idle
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
      effects.has(guardianEffectId)
    )
      throw Error('Duplicate boss effect')
    effects.set(plannerId, planner)
    effects.set(finaleEffectId, finaleEffect)
    effects.set(breakEffectId, breakEffect(marks))
    effects.set(guardianEffectId, guardianEffect)
    effects.set(
      bossEffectId,
      defineNativeEffect({
        id: bossEffectId,
        triggers: [
          EffectTrigger.OnDamage,
          EffectTrigger.BeforeSort,
          EffectTrigger.OnBeforeCalculateDamage,
          EffectTrigger.TurnEnd,
          EffectTrigger.BeforeRageLoss,
          EffectTrigger.BeforeRageSet,
          EffectTrigger.OnBeforeAddMark,
        ],
        apply(ctx) {
          const { source, parent, trigger } = ctx
          if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet))
            throw Error('Invalid boss binding')
          const pet = source.owner
          if (!pet.owner || pet.currentHp <= 0) return
          const state = source.stack
          const owner = pet.owner
          if (source.baseId === underworld) {
            if (pet.species.id !== 'pet_baozousadan') return
            if (trigger === EffectTrigger.TurnEnd) changeRage(new RageContext(ctx, owner, 'effect', 'add', 30))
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
            return
          }
          if (source.baseId !== king) return
          const phase = kingPhase(pet.currentHp, pet.stat.maxHp)
          if (ctx.trigger === EffectTrigger.OnDamage && ctx.parent.target !== pet) return
          if (
            (trigger === EffectTrigger.OnDamage || trigger === EffectTrigger.TurnEnd) &&
            phase === 4 &&
            state !== intent.liberated
          ) {
            // Persist the transition before firing nested rage or mark events.
            source.stack = intent.liberated
            const down = pet.getClearableStatStageMarks(CleanStageStrategy.negative)
            const ailments = pet.marks.filter(m => m.tags.some(t => t === 'status' || t === 'exceptional'))
            for (const mark of new Set([...down, ...ailments])) removeMark(new RemoveMarkContext(ctx, mark))
            changeRage(new RageContext(ctx, owner, 'effect', 'add', 100))
            return
          }
          if (state === intent.liberated) {
            if (trigger === EffectTrigger.TurnEnd) changeRage(new RageContext(ctx, owner, 'effect', 'add', 50))
            if (
              ctx.trigger === EffectTrigger.BeforeSort &&
              ctx.parent.pet === pet &&
              ctx.parent.category !== Category.Status
            )
              ctx.parent.priority += 1
            return
          }
          if (trigger === EffectTrigger.TurnEnd) {
            source.stack = nextIntent(state, phase)
            return
          }
          if (state < intent.first || state > intent.secondSpent) return
          if (parent instanceof RageContext && parent.target === pet.owner)
            parent.minimumBalance = Math.max(30, parent.minimumBalance)
          if (
            parent instanceof AddMarkContext &&
            parent.available &&
            parent.target === pet &&
            (state === intent.first || state === intent.second) &&
            parent.appliedBy?.playerId !== pet.owner.id &&
            parent.baseMark.tags.some(t => t === 'status' || t === 'exceptional')
          ) {
            parent.available = false
            source.stack = state + 1
          }
        },
      }),
    )
    return { ...original, effects }
  }
}
