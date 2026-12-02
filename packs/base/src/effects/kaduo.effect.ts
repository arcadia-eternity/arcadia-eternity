import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { consecutiveUses, evenUse, repeatedUse } from './consecutive-uses'
import { physicalOrSpecialDamage } from './damage-conditions'
import { activeOwnerMarks, requireMark, ruleConsumedSourceMark } from './mark-queries'

const FORECAST = 'mark_yuzhiweilai_lianji'
const forecastOnOwner = activeOwnerMarks(FORECAST)
const hasForecast = forecastOnOwner.condition(checks.exists())
const boostedHits = defineEffectState({
  id: 'base:first-four-attack-damage-hits',
  type: 'number',
  default: 0,
})

const ownerAttacks = conditions.all(
  conditions.ownerUsesSkill,
  contexts.skillUse.condition((_, casts) => casts.some(cast => cast.category !== 'Status')),
)
const repeatStage = (stat: 'atk' | 'def' | 'spa' | 'spe') => ({
  triggers: [EffectTrigger.BeforeHit] as const,
  when: conditions.all(conditions.selfUsesSkill, evenUse),
  apply: targets.opponentActive.apply(ops.changeStatStage(stat, -1)),
})
const shouldPenalize = (isRepeat: (ctx: EffectFrame) => boolean) =>
  conditions.all(isRepeat, conditions.not(hasForecast))
const repeatedWithPenalty = shouldPenalize(repeatedUse)
const previouslyUsedWithPenalty = shouldPenalize(ctx => ctx.getEffectState(consecutiveUses) > 0)

const skillDamage = conditions.all(conditions.selfUsesSkill, physicalOrSpecialDamage)
const boostedHitEligible = conditions.all(skillDamage, ctx => ctx.getEffectState(boostedHits) < 4)

@effectGroup({ id: 'kaduo' })
export class KaduoEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const forecast = requireMark(marks, FORECAST)
    const recovery = targets.ownerPet.select(pet => Math.max(0, Math.floor(pet.stat.maxHp / 4) - pet.currentHp)).first()
    const extraFlatDamage = contexts.damage.apply(ops.modifyDamage({ delta: 40, percent: 0 }))
    const reducedFlatDamage = contexts.damage.apply(ops.modifyDamage({ delta: -80, percent: 0 }))
    const extraPercentDamage = contexts.damage.apply(ops.modifyDamage({ delta: 0, percent: 50 }))
    const reducedPercentDamage = contexts.damage.apply(ops.modifyDamage({ delta: 0, percent: -50 }))
    const extraPower = contexts.skillUse.apply(ops.addPower(50))
    const reducedPower = contexts.skillUse.apply(ops.addPower(-75))

    return defineEffects({
      effect_skill_reduce_opponent_spe_1_stage_consecutive_2_times: repeatStage('spe'),
      effect_skill_reduce_opponent_def_1_stage_consecutive_2_times: repeatStage('def'),
      effect_skill_reduce_opponent_atk_1_stage_consecutive_2_times: repeatStage('atk'),
      effect_skill_reduce_opponent_spa_1_stage_consecutive_2_times: repeatStage('spa'),
      effect_skill_reduce_priority_3_on_consecutive_use_unless_yuzhiweilai: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, previouslyUsedWithPenalty),
        apply: contexts.skillUse.property('priority').apply(ops.add(-3)),
      },
      effect_skill_add_damage_40_or_reduce_damage_80_on_consecutive_use_unless_yuzhiweilai: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: skillDamage,
        apply: actions.choose(repeatedWithPenalty, reducedFlatDamage, extraFlatDamage),
      },
      effect_skill_reduce_multihit_1_on_consecutive_use_unless_yuzhiweilai: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.all(conditions.selfUsesSkill, repeatedWithPenalty),
        apply: contexts.skillUse.apply(ops.addMultihitResult(-1)),
      },
      effect_skill_add_damage_50_percent_or_reduce_50_percent_on_consecutive_use_unless_yuzhiweilai: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: skillDamage,
        apply: actions.choose(repeatedWithPenalty, reducedPercentDamage, extraPercentDamage),
      },
      effect_skill_add_power_50_or_reduce_power_75_on_consecutive_use_unless_yuzhiweilai: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.selfUsesSkill,
        apply: actions.choose(repeatedWithPenalty, reducedPower, extraPower),
      },
      effect_skill_add_mark_self_yuzhiweilai: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addMark(forecast)),
      },
      effect_mark_make_attack_skill_sure_hit_in_counting_round: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(ownerAttacks, conditions.markInCountingRound),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_mark_repeat_attack_skill_without_rage_in_counting_round: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: conditions.all(ownerAttacks, conditions.markInCountingRound),
        apply: contexts.skillUse.apply(
          ops.castSkill(contexts.skillUse.select(use => use.skill).first(), { target: 'same', rageCost: 'free' }),
        ),
      },
      effect_ability_survive_lethal_damage_once_if_has_yuzhiweilai: {
        triggers: [EffectTrigger.OnDamageReplacement],
        when: conditions.all(conditions.selfBeDamaged, hasForecast),
        apply: contexts.damage.apply(ops.surviveDamage(1, 1)),
      },
      effect_ability_restore_owner_to_quarter_max_hp_and_extend_yuzhiweilai_on_survival: {
        triggers: [EffectTrigger.OnConsumeStack],
        when: ruleConsumedSourceMark,
        apply: actions.sequence(
          targets.ownerPet.apply(ops.heal(recovery)),
          forecastOnOwner.apply(ops.addMarkDuration(1)),
        ),
      },
      effect_emblem_increase_first_4_attack_damage_hits_20_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: boostedHitEligible,
        apply: contexts.damage.apply(ops.modifyDamage({ delta: 0, percent: 20 })),
      },
      effect_emblem_count_first_4_attack_damage_hits_dealt: {
        triggers: [EffectTrigger.OnDamage],
        when: boostedHitEligible,
        apply: ctx => ctx.ops.setEffectState(boostedHits, ctx.getEffectState(boostedHits) + 1),
      },
    })
  }
}
