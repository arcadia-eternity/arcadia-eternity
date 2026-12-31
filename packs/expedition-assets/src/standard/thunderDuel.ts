import {
  type ContentPrototypeData,
  type TrustedEffectFactory,
  defineNativeEffect,
  EffectTrigger as At,
  MarkInstanceImpl,
  Pet,
  UseSkillContext,
} from '@arcadia-eternity/battle/engine'
import type { effectId } from '@arcadia-eternity/const'

export const thunderFlash = 'skill_leishentianmingshan'
export const thunderDuel = 'expedition/thunder-duel'
export const thunderEffectId = 'expedition/thunder-duel/flash' as effectId
export const flashReady = (turn: number, interval: number) => (turn - 1) % interval === 0

// The opening stack is the period in turns. Only this enemy instance gets a free cast.
export const thunderEffect = defineNativeEffect({
  id: thunderEffectId,
  triggers: [At.OnBattleStart, At.OnDetermineSelections, At.BeforeHit, At.OnBeforeCalculateDamage],
  apply(ctx) {
    const { source } = ctx
    if (!(source instanceof MarkInstanceImpl) || !(source.owner instanceof Pet))
      throw Error('Missing thunder duel owner')
    const pet = source.owner
    const flash = pet.skills.find(s => s.baseId === thunderFlash)
    if (!flash) return
    if (ctx.trigger === At.OnBattleStart) {
      flash.rage = 0
    } else if (ctx.trigger === At.OnDetermineSelections) {
      if (ctx.parent.pet === pet && !flashReady(ctx.battle.currentTurn + 1, source.stack))
        ctx.parent.disable(option => option.type === 'use-skill' && option.skill === flash.id)
    } else if (ctx.trigger === At.BeforeHit) {
      const cast = ctx.parent
      // Only the scripted flash bypasses natural type immunity. Damage prevention still resolves normally.
      if (cast.pet === pet && cast.skill === flash && !cast.triggered && cast.opponentEffectiveness === 0)
        cast.minimumTypeMultiplier = Math.max(1, cast.minimumTypeMultiplier ?? 0)
    } else {
      const hit = ctx.parent
      const cast = hit.parent
      if (
        cast instanceof UseSkillContext &&
        cast.pet === pet &&
        cast.skill === flash &&
        !cast.triggered &&
        hit.effectiveness > 0
      ) {
        hit.addModifiers(source.id, [{ type: 'override', value: 99999 }])
      }
    }
  },
})

export const thunderExtension = {
  effectIds: [thunderEffectId],
  extend(data: ContentPrototypeData): ContentPrototypeData {
    return {
      ...data,
      marks: [
        ...data.marks,
        {
          id: thunderDuel,
          scope: 'pet',
          config: { persistent: true, destroyable: false, keepOnSwitchOut: true, stackable: true, maxStacks: 3 },
          effect: [thunderEffectId],
        },
      ],
    }
  },
  effects(parent: TrustedEffectFactory): TrustedEffectFactory {
    return marks => {
      const inherited = parent(marks)
      if (!marks.has(thunderDuel) || inherited.effects.has(thunderEffectId)) throw Error('Invalid thunder duel catalog')
      return { ...inherited, effects: new Map(inherited.effects).set(thunderEffectId, thunderEffect) }
    }
  },
}
