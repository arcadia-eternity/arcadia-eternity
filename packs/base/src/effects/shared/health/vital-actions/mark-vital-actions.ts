import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
import { below } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { damageHpLoss } from '../../damage/damage-result'
import { physicalDamage } from '../../damage/damage-conditions'
import { ownerHasMark, ownerMarksById, sourceMarkStacks } from '../../marks/mark-queries'
import { onSkillHit } from '../../skills/skill-events'
import { nonStatusSkillUse } from '../../skills/skill-queries'

export function buildMarkVitalActions() {
  const damageChance = numberParam({ default: 30, tags: ['mark_effect_probability'] })
  return defineEffects({
    effect_mark_deal_60_fixed_damage_30_percent_per_attack_hit: {
      ...onSkillHit(targets.skillTarget.apply(ops.dealDamage(60)), nonStatusSkillUse, conditions.chance(damageChance)),
      parameters: { chance: damageChance },
    },
    effect_heal_1_16_max_hp_per_stack_if_has_niliu: onSkillHit(
      actions.sequence(
        targets.ownerPet.apply(
          ops.heal(
            values.combine(
              ownerPetValues.maxHpDividedBy(16),
              ownerMarksById('mark_niliu')
                .select(mark => mark.stack)
                .all(),
              (n, factors) => Math.floor(n * (factors[0] ?? 0)),
            ),
          ),
        ),
      ),
      ownerHasMark('mark_niliu'),
    ),
    effect_mark_damage_with_stack: {
      triggers: [EffectTrigger.TurnEnd],
      priority: 0,
      when: conditions.ownerIsActive,
      apply: actions.sequence(targets.ownerPet.apply(ops.dealDamage(sourceMarkStacks, { credit: 'markApplier' }))),
    },
    effect_mark_damage_with_stack_mutilipy_10: {
      triggers: [EffectTrigger.TurnEnd],
      priority: 0,
      when: conditions.ownerIsActive,
      apply: actions.sequence(
        targets.ownerPet.apply(
          ops.dealDamage(
            sourceMarkStacks.map(n => Math.floor(n * 10)),
            { credit: 'markApplier' },
          ),
        ),
      ),
    },
    effect_mark_dingshizhadan_on_duration_end_deal_damage_50: {
      triggers: [EffectTrigger.OnMarkDurationEnd],
      priority: 0,
      when: conditions.ownerIsActive,
      apply: actions.sequence(targets.ownerPet.apply(ops.dealDamage(50, { credit: 'markApplier' }))),
    },
    effect_mark_fantan_reflect_damage_1_3: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: actions.sequence(targets.damageOriginPet.apply(ops.reflectDamage(33))),
    },
    effect_mark_heal_all_hp_on_expire: {
      triggers: [EffectTrigger.OnMarkDurationEnd],
      priority: 0,
      when: () => true,
      apply: actions.sequence(targets.ownerPet.apply(ops.healByMaxHp(100))),
    },
    effect_mark_reduce_opponent_rage_15_if_damage_below_75: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, below(damageHpLoss, 75)),
      apply: actions.sequence(targets.damageOriginPet.apply(ops.reduceRage(15))),
    },
    effect_mark_reflect_physical_damage_30: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, physicalDamage),
      apply: actions.sequence(targets.damageOriginPet.apply(ops.dealDamage(30))),
    },
    effect_mark_reflect_special_damage_max_with_stack: {
      triggers: [EffectTrigger.OnConsumeStack],
      priority: 0,
      when: ctx => {
        const payment = ctx.parent
        return (
          payment.reason === 'shield' &&
          payment.mark === ctx.read(targets.sourceMark.first()) &&
          payment.parent.type === 'damage' &&
          payment.parent.damageType === 'Special'
        )
      },
      apply: targets.damageOriginPet.apply(
        ops.dealDamage(contexts.consumeStack.select(event => event.actualAmount).first()),
      ),
    },
    effect_mark_self_damage_25_percent: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        contexts.damageSkill.condition((_ctx, events) => events.some(event => event.category !== 'Status')),
        (ctx: EffectFrame) =>
          ctx.read(contexts.damage.select(event => event.source).first()) !== ctx.read(targets.sourceMark.first()),
      ),
      apply: actions.sequence(targets.ownerPet.apply(ops.dealDamage(damageHpLoss.map(n => Math.floor(n * 0.25))))),
    },
    effect_mark_self_damage_on_expire: {
      triggers: [EffectTrigger.OnMarkDurationEnd],
      priority: 0,
      when: () => true,
      apply: actions.sequence(targets.ownerPet.apply(ops.dealDamage(300, { credit: 'markApplier' }))),
    },
    effect_mark_shijianzhadan_on_duration_end_deal_damage_50: {
      triggers: [EffectTrigger.OnMarkDurationEnd],
      priority: 0,
      when: conditions.ownerIsActive,
      apply: actions.sequence(targets.ownerPet.apply(ops.dealDamage(100, { credit: 'markApplier' }))),
    },
    effect_mark_lose_13_percent_max_hp_at_turn_end: {
      triggers: [EffectTrigger.TurnEnd],
      when: conditions.ownerIsActive,
      apply: targets.ownerPet.apply(ops.dealDamage(ownerPetValues.maxHpTimes(0.13), { credit: 'markApplier' })),
    },
    effect_mark_turn_damage: {
      triggers: [EffectTrigger.TurnEnd],
      priority: 0,
      when: conditions.ownerIsActive,
      apply: actions.sequence(
        targets.ownerPet.apply(ops.dealDamage(ownerPetValues.maxHpDividedBy(8), { credit: 'markApplier' })),
      ),
    },
  })
}
