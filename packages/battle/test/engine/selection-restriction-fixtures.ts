import {
  defineEffects,
  EffectTrigger,
  stringParam,
  targets,
  type Action,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { BaseMark, type baseMarkId } from '@arcadia-eternity/battle/engine'
import { engineEffect } from './scenario'

const ownerPet = targets.ownerPet.first()
const opponentPlayer = targets.opponentPlayer.first()
const ownerIsChoosing: Condition<EffectTrigger.OnDetermineSelections> = ctx =>
  ctx.parent.player.activePet === ctx.read(ownerPet)

const disableSwitch: Action<EffectTrigger.OnDetermineSelections> = ctx =>
  ctx.ops.disableSelections(option => option.type === 'switch-pet')

const skillBaseId = stringParam({ default: 'skill_paida' })
const effects = defineEffects({
  effect_mark_disable_skill_by_base_id: {
    triggers: [EffectTrigger.OnDetermineSelections],
    parameters: { skillBaseId },
    when: ownerIsChoosing,
    apply: ctx => {
      const baseId = ctx.read(skillBaseId)
      const skills = ctx.parent.player.activePet.skills.filter(skill => skill.baseId === baseId)
      ctx.ops.disableSelections(
        option => option.type === 'use-skill' && skills.some(skill => skill.id === option.skill),
      )
    },
  },
  effect_mark_disable_owner_voluntary_switch: {
    triggers: [EffectTrigger.OnDetermineSelections],
    when: ctx => ownerIsChoosing(ctx) && ctx.parent.player.activePet.isAlive,
    apply: disableSwitch,
  },
  effect_ability_disable_opponent_voluntary_switch_while_active: {
    triggers: [EffectTrigger.OnDetermineSelections],
    when: ctx => {
      const holder = ctx.read(ownerPet)
      const opponent = ctx.parent.player
      return (
        !!holder?.isAlive &&
        holder.owner?.activePet === holder &&
        opponent === ctx.read(opponentPlayer) &&
        opponent.activePet.isAlive
      )
    },
    apply: disableSwitch,
  },
})

export const binding = new BaseMark('fixture/binding' as baseMarkId, [
  engineEffect(effects.effect_mark_disable_owner_voluntary_switch),
])
export const shadowTag = new BaseMark('fixture/shadow-tag' as baseMarkId, [
  engineEffect(effects.effect_ability_disable_opponent_voluntary_switch_while_active),
])
export const blockNamedSkill = new BaseMark('fixture/block-paida' as baseMarkId, [
  engineEffect(effects.effect_mark_disable_skill_by_base_id),
])
