import {
  actions,
  conditions,
  contexts,
  damagePoints,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  scalarParameterSchema,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { chanceToChangeStage } from '../../shared/stat-stages/chance-on-hit'

const energyId = 'mark_yuanqi'
const specialSkill = contexts.skillUse.condition((_, uses) => uses.some(use => use.category === 'Special'))
const physicalSkill = contexts.skillUse.condition((_, uses) => uses.some(use => use.category === 'Physical'))
const thirtyPercent = numberParam({
  default: 30,
  tags: ['skill_effect_probability'],
})

@effectGroup({ id: 'xiongji' })
export class XiongjiEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const selfUsesSkill = conditions.selfUsesSkill
    const energy = requireMark(marks, energyId)
    const shield = requireMark(marks, 'mark_yuanqidun')
    const reflection = requireMark(marks, 'mark_yihuajiemu')
    const physicalCrit = requireMark(marks, 'mark_wugongzhiming')
    const specialCrit = requireMark(marks, 'mark_tegongzhiming')
    const energyMarks = activeOwnerMarks(energyId)
    const energyStacks = energyMarks.first().attribute('stack')
    const consumeEnergy = energyMarks.apply(ops.consumeStacks('all'))
    const threshold = scalarParameterSchema({ kind: 'number', integer: true, minimum: 1 })
    const requiredStacks = numberParam({ default: 3, schema: threshold })
    const hpThreshold = numberParam({ default: 125, schema: threshold })
    const addEnergy = (stack: number) => targets.ownerPet.apply(ops.addMark(energy, { stack }))
    const addSelfMark = (mark: typeof energy) => ({
      triggers: [EffectTrigger.OnHit] as const,
      when: selfUsesSkill,
      apply: targets.ownerPet.apply(ops.addMark(mark)),
    })
    const forceCrit = (skillCategory: typeof physicalSkill) => ({
      triggers: [EffectTrigger.AfterUseSkillCheck] as const,
      when: conditions.all(selfUsesSkill, skillCategory),
      apply: actions.sequence(contexts.skillUse.apply(ops.setSureCrit()), targets.sourceMark.apply(ops.removeMark())),
    })

    return defineEffects({
      effect_ability_add_1_yuanqi_per_special_skill_or_2_on_crit: {
        triggers: [EffectTrigger.AfterSkillHits],
        when: conditions.all(selfUsesSkill, specialSkill),
        apply: actions.choose(
          contexts.skillUse.condition((_, uses) => uses.some(use => use.hitResult && use.crit)),
          addEnergy(2),
          addEnergy(1),
        ),
      },
      effect_emblem_prevent_yuanqi_consumption_on_physical_crit: {
        triggers: [EffectTrigger.OnBeforeConsumeStack],
        when: conditions.all(
          conditions.sourceOwnsEvent,
          contexts.consumeStack.condition(
            (ctx, events) =>
              events.some(event => event.mark.baseId === energyId) &&
              !!contexts.nearestSkillUse(ctx)?.crit &&
              contexts.nearestSkillUse(ctx)?.category === 'Physical',
          ),
        ),
        apply: contexts.consumeStack.apply(ops.disableContext()),
      },
      effect_mark_increase_attack_damage_5_percent_per_yuanqi_stack: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(selfUsesSkill, nonEffectStrikeDamage),
        apply: changeDamagePercent(energyStacks.map(stack => stack * 5)),
      },
      effect_skill_raise_atk_1_stage_30_percent: chanceToChangeStage(targets.ownerPet, 'atk', 1, thirtyPercent),
      effect_skill_reduce_opponent_spa_1_stage_30_percent: {
        triggers: [EffectTrigger.BeforeHit],
        parameters: { chance: thirtyPercent },
        when: conditions.all(selfUsesSkill, conditions.chance(thirtyPercent)),
        apply: targets.skillTarget.apply(ops.changeStatStage('spa', -1)),
      },
      effect_skill_add_damage_30_percent_per_yuanqi_stack: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(selfUsesSkill, nonEffectStrikeDamage),
        apply: changeDamagePercent(energyStacks.map(stack => stack * 30)),
      },
      effect_skill_add_hits_equal_to_yuanqi_stacks: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: selfUsesSkill,
        apply: contexts.skillUse.apply(
          ops.addMultihitResult(energyStacks.map(stack => ([0, 1, 2, 3] as const)[stack] ?? 0)),
        ),
      },
      effect_skill_add_30_fixed_damage_per_yuanqi_stack: {
        triggers: [EffectTrigger.OnHit],
        when: selfUsesSkill,
        apply: targets.skillTarget.apply(ops.dealDamage(energyStacks.map(stack => stack * 30))),
      },
      effect_skill_add_power_40_per_yuanqi_stack: {
        triggers: [EffectTrigger.BeforeHit],
        when: selfUsesSkill,
        apply: contexts.skillUse.apply(ops.addPower(energyStacks.map(stack => stack * 40))),
      },
      effect_skill_consume_all_yuanqi_after_landing_hits: {
        triggers: [EffectTrigger.AfterSkillHits],
        when: conditions.all(
          selfUsesSkill,
          contexts.skillUse.condition((_, uses) => uses.some(use => use.hitResult && use.currentHitCount > 1)),
        ),
        apply: consumeEnergy,
      },
      effect_skill_consume_3_yuanqi_to_execute_opponent_below_125_hp: {
        parameters: { requiredStacks, hpThreshold },
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(
          selfUsesSkill,
          energyMarks.condition((ctx, present) => present.some(mark => mark.stack === ctx.read(requiredStacks))),
          targets.skillTarget.condition((ctx, pets) => pets.some(pet => pet.currentHp < ctx.read(hpThreshold))),
        ),
        apply: actions.sequence(consumeEnergy, targets.skillTarget.apply(ops.executeKill())),
      },
      effect_skill_add_self_yuanqi_shield_100_or_150_if_has_yuanqi: {
        triggers: [EffectTrigger.OnHit],
        when: selfUsesSkill,
        apply: targets.ownerPet.apply(
          ops.addMark(shield, {
            stack: values.choose(
              energyMarks.condition((_, marks) => (marks[0]?.stack ?? 0) > 0),
              150,
              100,
            ),
          }),
        ),
      },
      effect_skill_add_mark_self_wugongzhiming: addSelfMark(physicalCrit),
      effect_skill_add_mark_self_tegongzhiming: addSelfMark(specialCrit),
      effect_mark_next_physical_skill_sure_crit_and_consume: forceCrit(physicalSkill),
      effect_mark_next_special_skill_sure_crit_and_consume: forceCrit(specialSkill),
      effect_skill_add_mark_self_yihuajiemu: addSelfMark(reflection),
      effect_mark_prevent_half_next_attack_damage_max_300_consume_1_stack: {
        triggers: [EffectTrigger.Shield],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: contexts.damage.apply(
          ops.preventDamagePoints(
            contexts.damage.first().map(event => damagePoints(Math.min(300, Math.floor(event.damageResult / 2)))),
            1,
          ),
        ),
      },
    })
  }
}
