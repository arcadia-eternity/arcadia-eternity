import {
  DetermineSelectionsContext,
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
import { intent, king, kingPhase, sins, underworld } from './bossRules'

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
        config: { persistent: true, destroyable: false, keepOnSwitchOut: true, maxStacks: intent.rest },
        tags: id === king ? ['ability'] : [],
        effect: [bossEffectId],
      })),
    ],
  }
}
// The mark is the entire pending decision. It is frozen for one action window,
// so damage during execution cannot retroactively change the selected move.
export function nextIntent(state: number, phase: number, full: boolean) {
  if (state === intent.charging) return full && phase === 5 ? intent.ready : intent.rest
  if (state !== intent.idle && state !== intent.rest) return intent.rest
  if (phase === 3) return intent.first
  if (phase === 4) return intent.second
  if (phase === 5 && full) return intent.charging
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
          EffectTrigger.OnDetermineSelections,
          EffectTrigger.TurnEnd,
          EffectTrigger.BeforeRageLoss,
          EffectTrigger.BeforeRageSet,
          EffectTrigger.OnBeforeAddMark,
        ],
        apply({ source, parent, battle, trigger }) {
          if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet))
            throw Error('Invalid boss binding')
          const pet = source.owner
          if (!pet.owner || pet.currentHp <= 0) return
          const state = source.stack
          if (parent instanceof DetermineSelectionsContext) {
            if (parent.player !== pet.owner) return
            if (
              state === intent.idle &&
              pet.owner.currentRage >= 100 &&
              (source.baseId === king ? kingPhase(pet.currentHp, pet.stat.maxHp) === 5 : pet.species.id === 'pet_sadan')
            )
              source.stack = intent.charging
            if (source.stack === intent.charging && source.baseId === king) parent.disable(o => o.type === 'use-skill')
            return
          }
          if (trigger === EffectTrigger.TurnEnd) {
            const full = pet.owner.currentRage >= 100
            if (source.baseId === king) {
              source.stack = nextIntent(state, kingPhase(pet.currentHp, pet.stat.maxHp), full)
            } else {
              const next = battle.lookupSkill?.(sins[battle.currentTurn % sins.length][0])
              const slot = pet.skills[1]
              if (!slot || !next) throw Error('Missing sin skill')
              if (slot.baseId !== next.id) battle.transformationSystem.replaceSkill(slot, next, source)
              source.stack = pet.species.id === 'pet_sadan' ? nextIntent(state, 5, full) : intent.idle
            }
            return
          }
          if (source.baseId !== king || state < intent.first || state > intent.secondSpent) return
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
