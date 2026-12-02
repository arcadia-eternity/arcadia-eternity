import {
  actions,
  attributeModifierPoints,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  values,
  type BaseMark,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { repeatedUse } from './consecutive-uses'
import { nonEffectStrikeDamage, physicalDamage } from './damage-conditions'
import { requireMark } from './mark-queries'

const skillTarget = contexts.skillUse.flatMap(cast => (cast.actualTarget ? [cast.actualTarget] : []))
const aboveOpponent = (ctx: EffectFrame) => healthDifference(ctx) > 0
const belowOpponent = (ctx: EffectFrame) => healthDifference(ctx) < 0
const hit = { triggers: [EffectTrigger.OnHit] as const, when: conditions.selfUsesSkill }
const atTurnEnd = { triggers: [EffectTrigger.TurnEnd] as const, when: conditions.ownerIsActive }
const ownerHealth = targets.ownerPet.select(pet => pet.currentHp).first()
const opponentHealth = targets.opponentActive.select(pet => pet.currentHp).first()

function healthDifference(ctx: EffectFrame) {
  const own = ctx.read(ownerHealth)
  const opponent = ctx.read(opponentHealth)
  return own === undefined || opponent === undefined ? 0 : own - opponent
}

const huntApplies = conditions.all(
  conditions.selfUsesSkill,
  contexts.skillUse.condition((_, casts) => casts.some(cast => cast.skill.baseId !== 'skill_shoulie')),
)

function addMarkOnHit(mark: BaseMark, recipients = targets.ownerPet) {
  return { ...hit, apply: recipients.apply(ops.addMark(mark)) }
}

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
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 50, delta: 0 })),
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
      effect_skill_deal_50_fixed_damage_if_hp_above_opponent: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, aboveOpponent),
        apply: skillTarget.apply(ops.dealDamage(50)),
      },
      effect_skill_add_power_50_if_hp_below_active_opponent: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, belowOpponent),
        apply: contexts.skillUse.apply(ops.addPower(50)),
      },
      effect_skill_apply_infectious_disease_on_hit: addMarkOnHit(disease, skillTarget),
      effect_mark_deal_15_damage_to_owner_at_turn_end: {
        ...atTurnEnd,
        apply: targets.ownerPet.apply(ops.dealDamage(15)),
      },
      effect_mark_increase_incoming_physical_attack_damage_25_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, physicalDamage),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 25, delta: 0 })),
      },
      effect_skill_reduce_opponent_def_1_stage_50_percent_if_hp_above_opponent: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, aboveOpponent, conditions.chance(50)),
        apply: skillTarget.apply(ops.changeStatStage('def', -1)),
      },
      effect_skill_raise_spd_1_stage_50_percent_if_hp_below_opponent: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, belowOpponent, conditions.chance(50)),
        apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
      },
      effect_skill_heal_quarter_damage_dealt_if_target_has_disease: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, diseasedDamageTarget),
        apply: targets.ownerPet.apply(
          ops.heal(contexts.damageResult.select(result => Math.floor(result.hpLoss / 4)).first()),
        ),
      },
      effect_skill_add_mark_shoulie: addMarkOnHit(hunt),
      effect_mark_next_skill_sure_hit: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: huntApplies,
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_mark_next_strike_damage_increase_85_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(huntApplies, nonEffectStrikeDamage),
        apply: contexts.damage.apply(ops.modifyDamage({ percent: 85, delta: 0 })),
      },
      effect_mark_remove_shoulie_after_next_skill: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: huntApplies,
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_skill_apply_strong_bleed_and_drink_blood_on_hit: {
        ...hit,
        apply: actions.sequence(skillTarget.apply(ops.addMark(bleed)), targets.ownerPet.apply(ops.addMark(drinkBlood))),
      },
      effect_mark_heal_owner_25_at_turn_end: {
        ...atTurnEnd,
        apply: targets.ownerPet.apply(ops.heal(25)),
      },
      effect_skill_pay_50_hp_deal_75_fixed_damage: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, ctx => (ctx.read(ownerHealth) ?? 0) > 50),
        apply: actions.sequence(
          targets.ownerPet.property('currentHp').apply(ops.add(-50)),
          skillTarget.apply(ops.dealDamage(75)),
        ),
      },
      effect_skill_add_one_round_survival_if_not_consecutive: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, conditions.not(repeatedUse)),
        apply: targets.ownerPet.apply(ops.addMark(safeguard)),
      },
      effect_skill_raise_spd_1_stage_on_consecutive_use: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(conditions.selfUsesSkill, repeatedUse),
        apply: targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
      },
    })
  }
}
