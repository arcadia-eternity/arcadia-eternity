import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  selectFrom,
  stageDelta,
  targets,
  type Action,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamageAmount, changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { markCount } from '../../shared/marks/apply-mark'
import { modifySkills } from '../../shared/skills/skill-modifiers'
import { nonStatusSkillUse } from '../../shared/skills/skill-queries'
import { combatStats as stageStats, stageOperations } from '../../shared/stat-stages/stage-operations'

const PIGMENT = 'mark_ranliao'
const copiedStacks = markCount(1)
const INSPIRATION = 'mark_linggan'
const CLIMAX = 'skill_dazhanhongtu'

function copyRandomPositiveStages(count: 1 | 2): Action {
  const candidates = targets.skillTarget
    .flatMap(pet => pet.marks)
    .flatMap(mark => {
      if (
        !mark.isActive ||
        !('statType' in mark) ||
        !('level' in mark) ||
        typeof mark.level !== 'number' ||
        mark.level <= 0
      )
        return []
      const stat = stageStats.find(candidate => candidate === mark.statType)
      return stat ? [{ stat, level: mark.level }] : []
    })
    .shuffled()
    .all()

  return ctx => {
    for (const { stat, level } of ctx.read(candidates).slice(0, count)) {
      targets.ownerPet.apply(ops.changeStatStage(stat, stageDelta(level)))(ctx)
    }
  }
}

@effectGroup({ id: 'shenbimaliang' })
export class ShenbimaliangEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const pigment = requireMark(marks, PIGMENT)
    const inspiration = requireMark(marks, INSPIRATION)
    const evasionClone = requireMark(marks, 'mark_fenshen_shanbi')
    const strongClone = requireMark(marks, 'mark_qianglifenshen')
    const shield = requireMark(marks, 'mark_xunihudun')
    const strongBleed = requireMark(marks, 'mark_qiangliliuxie')
    const specialDefense = requireMark(marks, 'mark_tefangtisheng_35')
    const { ownerPet, ownerMarks, sourceMark } = targets
    const hasPigment = ownerHasActiveMark(PIGMENT)
    const hasInspiration = ownerHasActiveMark(INSPIRATION)
    const hasBoth = conditions.all(hasPigment, hasInspiration)
    const selfHit = conditions.selfUsesSkill
    const onHit = (condition?: Condition) => (condition ? conditions.all(selfHit, condition) : selfHit)
    const applyPigment = ownerPet.apply(ops.addMark(pigment))
    const applyInspiration = ownerPet.apply(ops.addMark(inspiration))
    const opponentIsTarget = targets.skillTarget.condition((ctx, pets) =>
      pets.some(pet => pet.id !== ctx.read(ownerPet.first())?.id),
    )
    const ownerStatuses = ownerMarks
      .byMark({ tag: ['status', 'exceptional'] })
      .where(mark => mark.isActive)
      .all()

    return defineEffects({
      effect_ability_increase_attack_damage_10_percent_if_power_below_100: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          nonEffectStrikeDamage,
          contexts.skillUse.condition((ctx, uses) =>
            uses.some(use => use.pet === ctx.read(ownerPet.first()) && use.power < 100),
          ),
        ),
        apply: changeDamagePercent(10),
      },
      effect_emblem_add_power_10_to_dazhanhongtu: modifySkills({ baseId: CLIMAX }, 'power', 'delta', 10),
      effect_skill_add_mark_self_ranliao: {
        triggers: [EffectTrigger.OnHit],
        when: selfHit,
        apply: applyPigment,
      },
      effect_skill_add_mark_self_linggan: {
        triggers: [EffectTrigger.OnHit],
        when: selfHit,
        apply: applyInspiration,
      },
      effect_skill_add_mark_self_ranliao_and_linggan: {
        triggers: [EffectTrigger.OnHit],
        when: selfHit,
        apply: actions.sequence(applyPigment, applyInspiration),
      },
      effect_skill_copy_owner_statuses_to_target_one_stack_if_ranliao: {
        operations: [{ operation: 'addMark', target: 'skillTarget', parameters: { stack: copiedStacks } }],
        parameters: { stack: copiedStacks },
        markRelations: [
          { operation: 'check', target: 'self', mark: { tag: ['status', 'exceptional'] } },
          {
            operation: 'add',
            target: 'skillTarget',
            mark: { tag: ['status', 'exceptional'] },
            parameters: { stack: copiedStacks },
          },
        ],
        triggers: [EffectTrigger.OnHit],
        when: onHit(hasPigment),
        apply: ctx => {
          for (const mark of ctx.read(ownerStatuses)) {
            targets.skillTarget.apply(
              ops.addMark(selectFrom([mark.base]).first(), {
                stack: copiedStacks,
                duration: mark.duration,
              }),
            )(ctx)
          }
        },
      },
      effect_skill_add_50_strike_damage_if_ranliao: skillDamageBonus(50, hasPigment),
      effect_skill_copy_1_random_positive_stat_stage_from_target_if_ranliao: {
        operations: stageOperations('self', 'up'),
        triggers: [EffectTrigger.BeforeHit],
        when: onHit(conditions.all(hasPigment, opponentIsTarget)),
        apply: copyRandomPositiveStages(1),
      },
      effect_skill_copy_2_random_positive_stat_stages_from_target_if_ranliao_and_linggan: {
        operations: stageOperations('self', 'up'),
        triggers: [EffectTrigger.BeforeHit],
        when: onHit(conditions.all(hasBoth, opponentIsTarget)),
        apply: copyRandomPositiveStages(2),
      },
      effect_skill_add_mark_self_next_round_evasion_30_if_linggan: {
        triggers: [EffectTrigger.OnHit],
        when: onHit(hasInspiration),
        apply: ownerPet.apply(ops.addMark(evasionClone)),
      },
      effect_skill_reduce_target_def_1_stage_if_linggan: {
        triggers: [EffectTrigger.BeforeHit],
        when: onHit(hasInspiration),
        apply: targets.skillTarget.apply(ops.changeStatStage('def', -1)),
      },
      effect_skill_add_mark_self_xunihudun_if_linggan: {
        triggers: [EffectTrigger.OnHit],
        when: onHit(hasInspiration),
        apply: ownerPet.apply(ops.addMark(shield)),
      },
      effect_skill_add_mark_target_qiangliliuxue_if_linggan: {
        triggers: [EffectTrigger.OnHit],
        when: onHit(hasInspiration),
        apply: targets.skillTarget.apply(ops.addMark(strongBleed)),
      },
      effect_skill_add_mark_self_qianglifenshen_if_ranliao_and_linggan: {
        triggers: [EffectTrigger.OnHit],
        when: onHit(hasBoth),
        apply: ownerPet.apply(ops.addMark(strongClone)),
      },
      effect_skill_add_mark_self_spd_increase_35_if_ranliao_and_linggan: {
        triggers: [EffectTrigger.OnHit],
        when: onHit(hasBoth),
        apply: ownerPet.apply(ops.addMark(specialDefense)),
      },
      effect_mark_reduce_incoming_attack_damage_25_points: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: changeDamageAmount(-25),
      },
      effect_mark_raise_owner_spd_35: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: ownerPet.apply(ops.addAttributeModifier('spd', 'delta', 35)),
      },
      effect_mark_evade_one_attack_during_counting_round: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(
          conditions.markInCountingRound,
          conditions.ownerIsHitTarget,
          conditions.not(conditions.ownerUsesSkill),
          nonStatusSkillUse,
        ),
        apply: actions.sequence(contexts.skillUse.apply(ops.setSureMiss(1)), sourceMark.apply(ops.removeMark())),
      },
    })
  }
}
