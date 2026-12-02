import {
  actions,
  attributeModifierPoints,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage, specialDamage } from './damage-conditions'
import { legacyMultihit } from './legacy-multihit'
import { activeOwnerMarks, requireMark } from './mark-queries'
import { actualSkillTarget } from './skill-queries'

const BLOOM = 'mark_shengfang'
const BRILLIANCE = 'mark_xuanlan'
const DEFENSE_PER_BLOOM = 35
const CLIMAX_DRAIN_TAG = 'skill_damage_heal_climax_drain_percent'

@effectGroup({ id: 'lumu' })
export class LumuEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const bloom = requireMark(marks, BLOOM)
    const wither = requireMark(marks, 'mark_diaoling')
    const brilliance = requireMark(marks, BRILLIANCE)
    const rain = requireMark(marks, 'mark_ganlin')
    const rootedRecovery = requireMark(marks, 'mark_zhagen')
    const bloomStacks = activeOwnerMarks(BLOOM).first().attribute('stack')
    const bloomDefense = bloomStacks.map(stack => stack * DEFENSE_PER_BLOOM)
    const ownerPet = targets.ownerPet
    const ownerBelowHalf = ownerPet.condition((_, pets) => pets.some(pet => pet.currentHp * 2 < pet.stat.maxHp))
    const brillianceMarks = activeOwnerMarks(BRILLIANCE)
    const reflectedAttack = conditions.all(
      conditions.selfBeDamaged,
      nonEffectStrikeDamage,
      specialDamage,
      contexts.damageResult.condition((_, results) => results.some(result => result.hpLoss > 0)),
    )
    const atkChance = numberParam({ default: 35, tags: ['skill_effect_probability'] })
    const climaxDrain = numberParam({ default: 25, tags: [CLIMAX_DRAIN_TAG] })
    const onHit = (apply: ReturnType<typeof ownerPet.apply>) => ({
      triggers: [EffectTrigger.OnHit] as const,
      when: conditions.selfUsesSkill,
      apply,
    })

    return defineEffects({
      effect_ability_reflect_25_percent_special_attack_damage_max_twice_max_hp: {
        triggers: [EffectTrigger.OnDamage],
        when: reflectedAttack,
        apply: ctx => {
          const damage = ctx.read(contexts.damageResult.first())
          const owner = ctx.read(ownerPet.first())
          if (!damage || !owner) return
          const enhanced = brillianceMarks.condition(checks.exists())(ctx)
          const reflected = Math.min(owner.stat.maxHp * 2, Math.floor(damage.hpLoss * (enhanced ? 0.5 : 0.25)))
          if (reflected <= 0) return
          if (enhanced) brillianceMarks.apply(ops.removeMark())(ctx)
          targets.damageOriginPet.apply(ops.dealDamage(reflected))(ctx)
        },
      },
      effect_skill_add_mark_self_zhagen_on_hit: onHit(ownerPet.apply(ops.addMark(rootedRecovery))),
      effect_skill_add_mark_self_shengfang_1_on_hit: onHit(ownerPet.apply(ops.addMark(bloom, { stack: 1 }))),
      effect_mark_add_def_35_per_stack: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: ownerPet.apply(
          ops.bindAttribute({
            key: 'defense-per-bloom-stack',
            attribute: 'def',
            operation: 'delta',
            value: targets.sourceMark
              .first()
              .capture({ key: 'source', scope: 'binding' })
              .attribute('stack')
              .follow({ key: 'stack' })
              .map(stack => attributeModifierPoints(stack * DEFENSE_PER_BLOOM)),
            stacking: 'append',
            lifetime: 'sourceMark',
            missing: 'detach',
          }),
        ),
      },
      effect_skill_deal_damage_35_per_shengfang_stack_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, activeOwnerMarks(BLOOM).condition(checks.exists())),
        apply: actualSkillTarget.apply(ops.dealDamage(bloomDefense)),
      },
      effect_skill_add_one_hit_per_shengfang_stack: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.selfUsesSkill,
        apply: contexts.skillUse.apply(legacyMultihit.addMultihitResult(bloomStacks)),
      },
      effect_skill_heal_self_13_percent_max_hp_on_hit: onHit(
        ownerPet.apply(ops.heal(ownerPet.select(pet => Math.floor(pet.stat.maxHp * 0.13)).first())),
      ),
      effect_skill_reduce_opponent_atk_and_spd_1_stage: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          actualSkillTarget.apply(ops.changeStatStage('atk', -1)),
          actualSkillTarget.apply(ops.changeStatStage('spd', -1)),
        ),
      },
      effect_skill_add_rage_self_15_on_hit: onHit(ownerPet.apply(ops.addRage(15))),
      effect_skill_raise_atk_1_stage_35_percent: {
        triggers: [EffectTrigger.BeforeHit],
        parameters: { chance: atkChance },
        when: conditions.all(conditions.selfUsesSkill, conditions.chance(atkChance)),
        apply: ownerPet.apply(ops.changeStatStage('atk', 1)),
      },
      effect_skill_heal_self_35_per_shengfang_stack: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(conditions.selfUsesSkill, activeOwnerMarks(BLOOM).condition(checks.exists())),
        apply: ownerPet.apply(ops.heal(bloomDefense)),
      },
      effect_skill_heal_by_damage_dealt_with_climax_drain_modifier: {
        triggers: [EffectTrigger.OnDamage],
        parameters: { percent: climaxDrain },
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: ownerPet.apply(
          ops.heal(
            values.combine(
              contexts.damageResult.select(result => result.hpLoss).first(),
              climaxDrain,
              (hpLoss, percent) => Math.floor((hpLoss * percent) / 100),
            ),
          ),
        ),
      },
      effect_emblem_increase_climax_drain_10_percentage_points: {
        triggers: [EffectTrigger.OnBattleStart],
        apply: ownerPet.apply(ops.addTaggedParameterModifier(CLIMAX_DRAIN_TAG, 'delta', 10)),
      },
      effect_skill_apply_diaoling_to_target_on_hit: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.selfUsesSkill,
        apply: actualSkillTarget.apply(ops.addMark(wither)),
      },
      effect_mark_deal_35_damage_at_turn_end_until_owner_below_half_hp: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: actions.sequence(
          actions.choose(conditions.not(ownerBelowHalf), ownerPet.apply(ops.dealDamage(35))),
          actions.choose(ownerBelowHalf, targets.sourceMark.apply(ops.removeMark())),
        ),
      },
      effect_mark_remove_self_when_damaged_below_half_hp: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfBeDamaged, ownerBelowHalf),
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_skill_add_mark_self_xuanlan_on_hit: onHit(ownerPet.apply(ops.addMark(brilliance))),
      effect_skill_add_mark_self_ganlin_on_hit: onHit(ownerPet.apply(ops.addMark(rain))),
      effect_mark_increase_heal_50_percent: {
        triggers: [EffectTrigger.OnBeforeHeal],
        when: conditions.selfBeHealed,
        apply: contexts.heal.apply(ops.modifyHeal({ percent: 50, delta: 0 })),
      },
    })
  }
}
