import {
  actions,
  attributeModifierPoints,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { above, below } from '../../shared/attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, physicalDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { repeatedUse } from '../../shared/skills/consecutive-uses'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const stageChance = numberParam({ default: 50, tags: ['skill_effect_probability'] })

const aboveOpponent = above(ownerPetValues.hp, opponentActiveValues.hp)
const belowOpponent = below(ownerPetValues.hp, opponentActiveValues.hp)
const hit = { triggers: [EffectTrigger.OnHit] as const, when: conditions.selfUsesSkill }
const atTurnEnd = { triggers: [EffectTrigger.TurnEnd] as const, when: conditions.ownerIsActive }
const ownerHealth = ownerPetValues.hp
const opponentHealth = opponentActiveValues.hp

const huntApplies = conditions.all(
  conditions.selfUsesSkill,
  contexts.skillUse.condition((_, casts) => casts.some(cast => cast.skill.baseId !== 'skill_shoulie')),
)

@effectGroup({ id: 'laika' })
export class LaikaEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const disease = requireMark(marks, 'mark_jibing')
    const hunt = requireMark(marks, 'mark_shoulie')
    const safeguard = requireMark(marks, 'mark_yongshengjidian')
    const bleed = requireMark(marks, 'mark_qiangliliuxie')
    const drinkBlood = requireMark(marks, 'mark_yinxue')
    const diseasedDamageTarget = contexts.damage.condition((_, events) =>
      events.some(event => event.target.marks.some(mark => mark.baseId === disease.id && mark.isActive)),
    )
    const speedBonus = values
      .combine(ownerHealth, opponentHealth, (own, opponent) => attributeModifierPoints(own > opponent ? 50 : 0))
      .follow({ key: 'health-comparison-speed' })
    return defineEffects({
      effect_ability_raise_speed_50_if_hp_above_active_opponent: {
        triggers: [EffectTrigger.OnBattleStart],
        apply: targets.ownerPet.apply(
          ops.bindAttribute({
            key: 'speed-if-health-above-opponent',
            attribute: 'spe',
            operation: 'delta',
            value: speedBonus,
            lifetime: 'sourceMark',
            missing: 'detach',
          }),
        ),
      },
      effect_ability_increase_attack_damage_50_percent_if_hp_below_opponent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, belowOpponent, nonEffectStrikeDamage),
        apply: changeDamagePercent(50),
      },
      effect_emblem_reduce_fennuzhixue_rage_cost_5: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: conditions.all(
          conditions.sourceOwnsEvent,
          contexts.skillUse.condition((_, casts) => casts.some(cast => cast.skill.baseId === 'skill_fennuzhixue')),
        ),
        apply: contexts.skillUse
          .property('rage')
          .apply(ops.assign(contexts.skillUse.select(cast => Math.max(0, cast.rage - 5)).first())),
      },
      effect_skill_deal_50_fixed_damage_if_hp_above_opponent: beforeSkillHit(
        targets.skillTarget.apply(ops.dealDamage(50)),
        aboveOpponent,
      ),
      effect_skill_add_power_50_if_hp_below_active_opponent: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, belowOpponent),
        apply: contexts.skillUse.apply(ops.addPower(50)),
      },
      effect_skill_apply_infectious_disease_on_hit: markOnHit(targets.skillTarget, disease),
      effect_mark_deal_15_damage_to_owner_at_turn_end: {
        ...atTurnEnd,
        apply: targets.ownerPet.apply(ops.dealDamage(15)),
      },
      effect_mark_increase_incoming_physical_attack_damage_25_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, physicalDamage),
        apply: changeDamagePercent(25),
      },
      effect_skill_reduce_opponent_def_1_stage_50_percent_if_hp_above_opponent: {
        parameters: { chance: stageChance },
        ...beforeSkillHit(
          targets.skillTarget.apply(ops.changeStatStage('def', -1)),
          aboveOpponent,
          conditions.chance(stageChance),
        ),
      },
      effect_skill_raise_spd_1_stage_50_percent_if_hp_below_opponent: {
        parameters: { chance: stageChance },
        ...beforeSkillHit(
          targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
          belowOpponent,
          conditions.chance(stageChance),
        ),
      },
      effect_skill_heal_quarter_damage_dealt_if_target_has_disease: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, diseasedDamageTarget),
        apply: targets.ownerPet.apply(
          ops.heal(contexts.damageResult.select(result => Math.floor(result.hpLoss / 4)).first()),
        ),
      },
      effect_skill_add_mark_shoulie: markOnHit(targets.ownerPet, hunt),
      effect_mark_next_skill_sure_hit: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: huntApplies,
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_mark_next_strike_damage_increase_85_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(huntApplies, nonEffectStrikeDamage),
        apply: changeDamagePercent(85),
      },
      effect_mark_remove_shoulie_after_next_skill: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: huntApplies,
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_skill_apply_strong_bleed_and_drink_blood_on_hit: {
        ...hit,
        apply: actions.sequence(
          targets.skillTarget.apply(ops.addMark(bleed)),
          targets.ownerPet.apply(ops.addMark(drinkBlood)),
        ),
      },
      effect_mark_heal_owner_25_at_turn_end: {
        ...atTurnEnd,
        apply: targets.ownerPet.apply(ops.heal(25)),
      },
      effect_skill_pay_50_hp_deal_75_fixed_damage: beforeSkillHit(
        actions.sequence(
          targets.ownerPet.property('currentHp').apply(ops.add(-50)),
          targets.skillTarget.apply(ops.dealDamage(75)),
        ),
        ctx => (ctx.read(ownerHealth) ?? 0) > 50,
      ),
      effect_skill_add_one_round_survival_if_not_consecutive: onSkillHit(
        targets.ownerPet.apply(ops.addMark(safeguard)),
        conditions.not(repeatedUse),
      ),
      effect_skill_raise_spd_1_stage_on_consecutive_use: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
        repeatedUse,
      ),
    })
  }
}
