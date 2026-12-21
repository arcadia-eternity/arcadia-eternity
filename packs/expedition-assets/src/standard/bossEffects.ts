import {
  AddMarkContext,
  EffectTrigger,
  MarkInstanceImpl,
  Pet,
  RageContext,
  defineNativeEffect,
  type ContentPrototypeData,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import type { effectId } from '@arcadia-eternity/const'
import { guardian, guardianEffect, guardianEffectId } from './guardians'
import { intent, king, kingPhase, underworld } from './bossRules'

export const bossEffectId = 'expedition/telegraph' as effectId
export function extendBosses(data: ContentPrototypeData): ContentPrototypeData {
  return {
    ...data,
    marks: [
      ...data.marks,
      {
        id: guardian,
        config: { persistent: true, destroyable: false, keepOnSwitchOut: true, maxStacks: Number.MAX_SAFE_INTEGER },
        effect: [guardianEffectId],
      },
      ...[king, underworld].map(id => ({
        id,
        config: { persistent: true, destroyable: false, keepOnSwitchOut: true, maxStacks: intent.bloodSpent },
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
  if (phase === 4) return intent.second
  return intent.idle
}
export function bossEffects(parent: TrustedEffectFactory): TrustedEffectFactory {
  return marks => {
    const original = parent(marks)
    const effects = new Map(original.effects)
    if (effects.has(bossEffectId) || effects.has(guardianEffectId)) throw Error('Duplicate boss effect')
    effects.set(guardianEffectId, guardianEffect)
    effects.set(
      bossEffectId,
      defineNativeEffect({
        id: bossEffectId,
        triggers: [
          EffectTrigger.TurnEnd,
          EffectTrigger.BeforeRageLoss,
          EffectTrigger.BeforeRageSet,
          EffectTrigger.OnBeforeAddMark,
        ],
        apply({ source, parent, trigger }) {
          if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet))
            throw Error('Invalid boss binding')
          const pet = source.owner
          if (!pet.owner || pet.currentHp <= 0) return
          const state = source.stack
          if (source.baseId !== king) return
          if (trigger === EffectTrigger.TurnEnd) {
            source.stack = nextIntent(state, kingPhase(pet.currentHp, pet.stat.maxHp))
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
