import {
  actions,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { skillDamageBonus } from './damage-conditions'
import { requireMark } from './mark-queries'

const preparationSkill = 'skill_yumou'
const trapSkillIds = new Set(['skill_dingzixianjing', 'skill_miwuxianjing'])

@effectGroup({ id: 'minuotaoer' })
export class MinuotaoerEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const firstUseSpent = defineEffectState({
      id: 'base:skill-first-use-spent',
      type: 'boolean',
      default: false,
    })
    const usedSinceEntry = defineEffectState({
      id: 'base:ability-used-skill-since-entry',
      type: 'boolean',
      default: false,
    })

    const firstUse = conditions.all(conditions.selfUsesSkill, ctx => !ctx.getEffectState(firstUseSpent))

    const physicalTrap = requireMark(marks, 'mark_dingzixianjing')
    const specialTrap = requireMark(marks, 'mark_miwuxianjing')
    const poison = requireMark(marks, 'mark_zhongdu')
    const poisonProbability = numberParam({ default: 50, tags: ['skill_effect_probability'] })

    const afterMatchingAttack = (category: 'Physical' | 'Special') => ({
      triggers: [EffectTrigger.AfterSkillHits] as const,
      when: conditions.all(
        conditions.selfUsesSkill,
        contexts.skillUse.condition((_, casts) => casts.some(cast => cast.category === category)),
      ),
      apply: targets.ownerPet.apply(ops.dealDamage(65)),
    })

    return defineEffects({
      effect_skill_record_first_use_until_preparation: {
        triggers: [EffectTrigger.AfterSkillHits],
        when: ctx => {
          if (!conditions.ownerUsesSkill(ctx)) return false
          const spent = ctx.getEffectState(firstUseSpent)
          return conditions.selfUsesSkill(ctx)
            ? !spent
            : spent && ctx.parent.skill.baseId === preparationSkill && ctx.parent.hitResult
        },
        apply: ctx => ctx.ops.setEffectState(firstUseSpent, conditions.selfUsesSkill(ctx)),
      },
      effect_skill_double_power_on_first_use_until_reset: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: firstUse,
        apply: contexts.skillUse.apply(ops.amplifyPower(2)),
      },
      effect_skill_reduce_opponent_spe_1_stage_on_first_use_until_reset: {
        triggers: [EffectTrigger.BeforeHit],
        when: firstUse,
        apply: targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
      },
      effect_skill_raise_atk_1_stage_on_first_use_until_reset: {
        triggers: [EffectTrigger.BeforeHit],
        when: firstUse,
        apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
      },
      effect_skill_add_damage_80_on_first_use_until_reset: skillDamageBonus(80, firstUse),
      effect_skill_raise_priority_1_on_first_use_until_reset: {
        triggers: [EffectTrigger.BeforeSort],
        when: firstUse,
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_set_sure_hit_on_first_use_until_reset: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: firstUse,
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_clear_both_rage_on_first_use_until_reset: {
        triggers: [EffectTrigger.BeforeHit],
        when: firstUse,
        apply: actions.sequence(targets.selfPlayer.apply(ops.setRage(0)), targets.opponentActive.apply(ops.setRage(0))),
      },
      effect_skill_add_mark_opponent_dingzixianjing: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.opponentActive.apply(ops.addMark(physicalTrap)),
      },
      effect_skill_add_mark_opponent_miwuxianjing: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.opponentActive.apply(ops.addMark(specialTrap)),
      },
      effect_mark_deal_owner_65_damage_after_physical_skill: afterMatchingAttack('Physical'),
      effect_mark_deal_owner_65_damage_after_special_skill: afterMatchingAttack('Special'),
      effect_skill_add_mark_opponent_zhongdu_50_percent: {
        triggers: [EffectTrigger.OnHit],
        parameters: { probability: poisonProbability },
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(poisonProbability)),
        apply: targets.opponentActive.apply(ops.addMark(poison)),
      },
      effect_ability_reset_first_skill_sure_hit_on_switch_in: {
        triggers: [EffectTrigger.OnOwnerSwitchIn],
        apply: ctx => ctx.ops.setEffectState(usedSinceEntry, false),
      },
      effect_ability_set_first_skill_sure_hit_after_entry: {
        triggers: [EffectTrigger.BeforeUseSkillCheck, EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, ctx => !ctx.getEffectState(usedSinceEntry)),
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.BeforeUseSkillCheck) {
            contexts.skillUse.apply(ops.setSureHit())(ctx)
          } else {
            ctx.ops.setEffectState(usedSinceEntry, true)
          }
        },
      },
      effect_emblem_add_self_15_rage_on_trap_skill_use: {
        triggers: [EffectTrigger.AfterSkillHits],
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.skillUse.condition((_, casts) => casts.some(cast => trapSkillIds.has(cast.skill.baseId))),
        ),
        apply: targets.ownerPet.apply(ops.addRage(15)),
      },
    })
  }
}
