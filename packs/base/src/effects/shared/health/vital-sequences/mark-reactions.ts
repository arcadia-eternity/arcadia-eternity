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
import { atLeast } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { damageHpLoss } from '../../damage/damage-result'
import { specialDamage } from '../../damage/damage-conditions'
import { opponentHasMark } from '../../marks/mark-queries'

export function buildMarkReactions() {
  return defineEffects({
    effect_mark_absorb_damage_to_heal: {
      triggers: [EffectTrigger.OnDamageReplacement],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: contexts.damage.apply(
        ops.replaceDamageWithHeal(values.choose(opponentHasMark('mark_kuihuazhongzi'), 0.5, 0.25), 1),
      ),
    },
    effect_mark_absorb_hp_to_opponent: {
      triggers: [EffectTrigger.TurnEnd, EffectTrigger.OnDamage],
      priority: 0,
      when: ctx =>
        ctx.trigger === EffectTrigger.TurnEnd ? conditions.ownerIsActive(ctx) : conditions.thisEffectCausedDamage(ctx),
      apply: actions.choose<EffectTrigger.TurnEnd | EffectTrigger.OnDamage>(
        ctx => ctx.trigger === EffectTrigger.TurnEnd,
        targets.ownerPet.apply(ops.dealDamage(targets.ownerPet.select(pet => Math.floor(pet.currentHp / 8)).first())),
        targets.opponentActive.apply(ops.heal(damageHpLoss)),
      ),
    },
    effect_mark_explode_on_stack_over_100: (() => {
      const parameters = {
        action0_value: numberParam({
          default: 100,
          tags: [],
          legacyAliases: ['effect_mark_explode_on_stack_over_100.yinbo_damage_value'],
        }),
        action1_value: numberParam({
          default: 100,
          tags: [],
          legacyAliases: ['effect_mark_explode_on_stack_over_100.yinbo_consume_stacks_value'],
        }),
      }
      return {
        triggers: [EffectTrigger.OnStack] as const,
        priority: 0,
        parameters,
        when: conditions.all(
          conditions.sourceOwnsEvent,
          atLeast(contexts.stack.select(event => event.stacksAfter).first(), 100),
        ),
        apply: actions.sequence(
          targets.ownerPet.apply(ops.dealDamage(parameters.action0_value)),
          targets.sourceMark.apply(ops.consumeStacks(parameters.action1_value)),
        ),
      }
    })(),
    effect_mark_heal_self_1_16_turnEnd: {
      triggers: [EffectTrigger.TurnEnd],
      priority: 0,
      when: conditions.ownerIsActive,
      apply: actions.sequence(targets.ownerPet.apply(ops.heal(ownerPetValues.maxHpDividedBy(16)))),
    },
    effect_mark_heal_self_1_6_turnEnd: {
      triggers: [EffectTrigger.TurnEnd],
      priority: 0,
      when: conditions.ownerIsActive,
      apply: actions.sequence(targets.ownerPet.apply(ops.heal(ownerPetValues.maxHpDividedBy(6)))),
    },
    effect_mark_heal_self_1_8_turnEnd: {
      triggers: [EffectTrigger.TurnEnd],
      priority: 0,
      when: conditions.ownerIsActive,
      apply: actions.sequence(targets.ownerPet.apply(ops.heal(ownerPetValues.maxHpDividedBy(8)))),
    },
    effect_mark_mihuo_damage_self: {
      triggers: [EffectTrigger.PostDamage],
      priority: 0,
      consumesStacks: 1,
      when: conditions.selfUsesSkill,
      apply: actions.sequence(targets.ownerPet.apply(ops.dealDamage(damageHpLoss))),
    },
    effect_mark_reflect_damage: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      consumesStacks: 1,
      when: conditions.selfBeDamaged,
      apply: actions.sequence(
        targets.damageOriginPet.apply(ops.dealDamage(damageHpLoss.map(n => Math.floor(n * 1.5)))),
      ),
    },
    effect_mark_reflect_damage_1_4: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.selfBeDamaged,
      apply: actions.sequence(targets.damageOriginPet.apply(ops.dealDamage(damageHpLoss.map(n => Math.floor(n / 4))))),
    },
    effect_mark_reflect_quarter_hp_loss_capped_at_145: {
      triggers: [EffectTrigger.OnDamage],
      when: conditions.selfBeDamaged,
      apply: targets.damageOriginPet.apply(
        ops.dealDamage(damageHpLoss.map(loss => Math.min(145, Math.floor(loss / 4)))),
      ),
    },
    effect_mark_reflect_special_damage_50_percent: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(conditions.selfBeDamaged, specialDamage),
      apply: actions.sequence(
        targets.damageOriginPet.apply(ops.dealDamage(damageHpLoss.map(n => Math.floor(n * 0.5)))),
      ),
    },
    effect_mark_self_damage_50_percent_once: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        contexts.damageSkill.condition((_ctx, events) => events.some(event => event.category !== 'Status')),
        (ctx: EffectFrame) =>
          ctx.read(contexts.damage.select(event => event.source).first()) !== ctx.read(targets.sourceMark.first()),
      ),
      apply: actions.sequence(
        targets.ownerPet.apply(ops.dealDamage(damageHpLoss.map(n => Math.floor(n * 0.5)))),
        targets.sourceMark.apply(ops.removeMark()),
      ),
    },
    effect_mark_self_damage_50_percent_once_when_special: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        contexts.damageSkill.condition((_ctx, events) => events[0]?.category === 'Special'),
        (ctx: EffectFrame) =>
          ctx.read(contexts.damage.select(event => event.source).first()) !== ctx.read(targets.sourceMark.first()),
      ),
      apply: actions.sequence(
        targets.ownerPet.apply(ops.dealDamage(damageHpLoss.map(n => Math.floor(n * 0.5)))),
        targets.sourceMark.apply(ops.removeMark()),
      ),
    },
  })
}
