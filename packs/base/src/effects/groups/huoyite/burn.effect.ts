import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark, targetHasMark } from '../../shared/marks/mark-queries'
import { canBeBurned } from '../../shared/marks/status-targets'
import { beforeSkillHit } from '../../shared/skills/skill-events'

const incomingCombo = conditions.all(
  conditions.selfBeDamaged,
  nonEffectStrikeDamage,
  contexts.skillUse.condition((_, casts) => casts.some(cast => cast.multihitResult > 1 && cast.landedHitCount === 1)),
)

@effectGroup({ id: 'multihit-burn' })
export class MultihitBurn {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const burn = ops.addMark(requireMark(marks, 'mark_shaoshang'))
    const burned = targetHasMark('mark_shaoshang')
    const chance = numberParam({ default: 40, tags: ['skill_effect_probability'] })
    return defineEffects({
      effect_ability_burn_attacker_on_multihit: {
        triggers: [EffectTrigger.OnDamage],
        when: incomingCombo,
        apply: targets.damageOriginPet.where(canBeBurned).apply(burn),
      },
      effect_emblem_clear_negative_stages_on_multihit: {
        triggers: [EffectTrigger.OnDamage],
        when: incomingCombo,
        apply: targets.ownerPet.apply(ops.clearStatStages({ stats: [], strategy: 'negative' })),
      },
      effect_skill_lower_def_1_if_target_is_fire: beforeSkillHit(
        targets.skillTarget.where(pet => pet.element === 'Fire').apply(ops.changeStatStage('def', -1)),
      ),
      effect_skill_add_mark_opponent_bumiezhihuo: markOnHit(
        targets.skillTarget,
        requireMark(marks, 'mark_bumiezhihuo'),
      ),
      effect_mark_burn_eligible_switch_in_on_voluntary_exit: {
        triggers: [EffectTrigger.OnOwnerSwitchOut],
        when: ctx => ctx.parent.parent.type === 'turn' && !!ctx.parent.switchOutPet?.isAlive,
        apply: contexts.switchPet
          .select(event => event.switchInPet)
          .where(pet => canBeBurned(pet) && !['Water', 'Ground', 'Desert', 'Trait'].includes(pet.element))
          .apply(burn),
      },
      effect_mark_waive_opposing_free_against_burn_skill_cost: {
        triggers: [EffectTrigger.OnMarkCreated],
        rebindOnOwnerTransfer: true,
        apply: targets.opponentPlayer
          .flatMap(player => player.team)
          .flatMap(pet => pet.skills)
          .where(skill => skill.tags.includes('free_against_burn'))
          .apply(ops.addSkillAttributeModifier('rage', 'override', 0)),
      },
      effect_skill_waive_rage_cost_if_target_burned: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, burned),
        apply: contexts.skillUse.property('rage').apply(ops.assign(0)),
      },
      effect_skill_add_1_hit_40_percent_if_target_burned: {
        triggers: [EffectTrigger.BeforeMultiHit],
        parameters: { chance },
        when: conditions.all(conditions.selfUsesSkill, burned, conditions.chance(chance)),
        apply: contexts.skillUse.apply(ops.addMultihitResult(1)),
      },
    })
  }
}
