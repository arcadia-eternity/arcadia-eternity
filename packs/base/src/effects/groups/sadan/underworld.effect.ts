import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { requireMark } from '../../shared/marks/mark-queries'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const owner = targets.ownerPet
const awakened = 'pet_baozousadan'
const incoming = contexts.switchPet.select(event => event.switchInPet)

@effectGroup({ id: 'underworld-transformation-and-defeat' })
export class UnderworldEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const summon = requireMark(marks, 'mark_siwangzhaohuan')
    const judgment = requireMark(marks, 'mark_xuanpan')
    const judge = requireMark(marks, 'mark_xuanpanzhe')
    const awakening = requireMark(marks, 'mark_mingwangjuexing')

    return defineEffects({
      effect_ability_share_atk_effort_with_spa: {
        triggers: [EffectTrigger.OnBattleStart],
        apply: owner.apply(ops.shareEffort('atk', 'spa')),
      },
      effect_skill_transform_into_baozousadan_and_restore_liuyimotianshan: onSkillHit(
        actions.sequence(
          owner.apply(ops.transformPet(awakened)),
          actions.choose(
            owner.condition((_, pets) => pets[0]?.base.id === awakened),
            actions.sequence(
              owner.apply(ops.addMark(awakening)),
              targets.sourceSkill.apply(ops.replaceSkill('skill_liuyimotianshan')),
            ),
          ),
        ),
        owner.condition((_, pets) => pets.some(pet => pet.isAlive && pet.base.id === 'pet_sadan')),
      ),
      effect_mark_add_evasion_10_crit_rate_10_speed_300: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: actions.sequence(
          owner.apply(ops.addAttributeModifier('evasion', 'delta', 10)),
          owner.apply(ops.addAttributeModifier('critRate', 'delta', 10)),
          owner.apply(ops.addAttributeModifier('spe', 'delta', 300)),
        ),
      },
      effect_emblem_heal_30_percent_max_hp_after_transform_into_baozousadan: {
        triggers: [EffectTrigger.AfterTransform],
        when: ctx => {
          const pet = ctx.read(owner.first())
          return pet?.base.id === awakened && ctx.parent.target === pet
        },
        apply: owner.apply(ops.heal(owner.select(pet => Math.floor((pet.stat.maxHp * 30) / 100)).first())),
      },
      effect_skill_add_mark_self_siwangzhaohuan_before_hit: beforeSkillHit(owner.apply(ops.addMark(summon))),
      effect_mark_heal_defeated_opponent_hp_before_first_hit: {
        operations: [{ operation: 'heal', target: 'self' }],
        triggers: [EffectTrigger.SkillUseEnd],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.defeated,
        apply: ctx => {
          const opponent = ctx.read(targets.opponentActive.first())
          const firstHit = ctx.parent.damageSummary?.hits.find(hit => hit.targetId === opponent?.id)
          if (firstHit && !opponent?.isAlive) owner.apply(ops.heal(firstHit.hpBefore))(ctx)
        },
      },
      effect_skill_add_mark_target_xuanpan_before_hit: beforeSkillHit(targets.skillTarget.apply(ops.addMark(judgment))),
      effect_mark_grant_xuanpanzhe_to_defeating_sadan: {
        triggers: [EffectTrigger.OnDefeat],
        when: ctx => {
          if (!conditions.ownerIsDefeated(ctx)) return false
          const killer = ctx.parent.killer
          return (
            killer !== undefined &&
            killer.owner !== ctx.parent.target.owner &&
            (killer.base.id === 'pet_sadan' || killer.base.id === awakened)
          )
        },
        apply: targets.damageOriginPet.apply(ops.addMark(judge)),
      },
      effect_mark_damage_next_opponent_on_entry_one_sixth_max_hp_then_remove: {
        triggers: [EffectTrigger.OnSwitchIn],
        when: ctx => ctx.parent.origin === ctx.read(targets.opponentPlayer.first()),
        apply: actions.sequence(
          incoming.apply(ops.dealDamage(incoming.select(pet => Math.floor(pet.stat.maxHp / 6)).first())),
          targets.sourceMark.apply(ops.removeMark()),
        ),
      },
    })
  }
}
