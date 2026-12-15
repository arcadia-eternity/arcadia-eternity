import {
  actions,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  targets,
  values,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import {
  nonEffectStrikeDamage,
  physicalDamage,
  skillDamageBonus,
  specialDamage,
} from '../../shared/damage/damage-conditions'
import { stackAmount } from '../../shared/marks/apply-mark'
import { activeOwnerMarks, requireMark, sourceMarkOnNextRound } from '../../shared/marks/mark-queries'
import { stackCost } from '../../shared/marks/spend-stacks'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'

const strawId = 'mark_daocao'
const straw = activeOwnerMarks(strawId)
const stacks = straw.all().map(marks => marks[0]?.stack ?? 0)
const countMatches = (test: (count: number) => boolean) => straw.condition((_, marks) => test(marks[0]?.stack ?? 0))
const empty = countMatches(count => count === 0)
const belowFive = countMatches(count => count < 5)
const aboveFive = countMatches(count => count > 5)
const missing = stacks.map(count => 10 - count)
const drainPerStraw = numberParam({ default: 10, role: 'lifestealPercent' })

@effectGroup({ id: 'balusi' })
export class StrawEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const strawMark = requireMark(marks, strawId)
    const guard = requireMark(marks, 'mark_hushendaocao')
    const bleeding = requireMark(marks, 'mark_liuxie')
    const blindness = requireMark(marks, 'mark_shiming')
    const blindChance = numberParam({ default: 65, markId: blindness.id, tags: ['skill_effect_probability'] })
    const cost = stackCost(1, strawId)
    const gain = (amount: number, ...requirements: Condition<EffectTrigger.OnHit>[]) => {
      const stack = stackAmount(amount, strawId)
      const apply = targets.ownerPet.apply(ops.addMark(strawMark, { stack }))
      return { parameters: { stack }, ...onSkillHit(apply, ...requirements) }
    }
    const guardStack = stackAmount(3, strawId)

    return defineEffects({
      effect_mark_consume_1_stack_at_active_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: targets.sourceMark.apply(ops.consumeStacks(1)),
      },
      effect_mark_reduce_incoming_attack_damage_30_percent_next_round: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, sourceMarkOnNextRound),
        apply: changeDamagePercent(-30),
      },
      effect_ability_reduce_incoming_physical_damage_20_percent_if_straw_above_5: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, physicalDamage, aboveFive),
        apply: changeDamagePercent(-20),
      },
      effect_emblem_reduce_incoming_special_damage_20_percent_if_straw_below_5: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, specialDamage, belowFive),
        apply: changeDamagePercent(-20),
      },
      effect_skill_gain_10_straw: gain(10),
      effect_skill_add_10_fixed_damage_per_straw: skillDamageBonus(stacks.map(count => count * 10)),
      effect_skill_gain_1_straw: gain(1),
      effect_skill_add_5_power_per_missing_straw: addSkillPower(missing.map(count => count * 5)),
      effect_skill_sure_crit_if_no_straw: afterSkillCheck(contexts.skillUse.apply(ops.setSureCrit()), empty),
      effect_skill_gain_6_straw_if_empty: gain(6, empty),
      effect_skill_inflict_50_bleeding_if_straw_above_5: onSkillHit(
        targets.skillTarget.apply(ops.addMark(bleeding, { stack: 50 })),
        aboveFive,
      ),
      effect_skill_sure_hit_if_straw_below_5: afterSkillCheck(contexts.skillUse.apply(ops.setSureHit()), belowFive),
      effect_skill_inflict_blindness_65_percent_if_straw_below_3: {
        parameters: { chance: blindChance },
        ...onSkillHit(
          targets.skillTarget.apply(ops.addMark(blindness)),
          countMatches(count => count < 3),
          conditions.chance(blindChance),
        ),
      },
      effect_skill_add_50_crit_rate_if_no_straw: afterSkillCheck(contexts.skillUse.apply(ops.addCritRate(50)), empty),
      effect_skill_gain_10_straw_on_critical_hit: gain(
        10,
        contexts.skillUse.condition((_, uses) => uses.some(use => use.crit)),
      ),
      effect_skill_consume_1_straw: { parameters: { cost }, ...onSkillHit(straw.apply(ops.consumeStacks(cost))) },
      effect_skill_add_1_hit_per_3_straw: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.selfUsesSkill,
        apply: contexts.skillUse.apply(
          ops.addMultihitResult(stacks.map(count => ([0, 1, 2, 3] as const)[Math.floor(count / 3)] ?? 0)),
        ),
      },
      effect_skill_gain_3_straw_and_next_round_guard_if_straw_at_most_7: {
        parameters: { stack: guardStack },
        ...onSkillHit(
          actions.sequence(
            targets.ownerPet.apply(ops.addMark(strawMark, { stack: guardStack })),
            targets.ownerPet.apply(ops.addMark(guard)),
          ),
          countMatches(count => count <= 7),
        ),
      },
      effect_skill_heal_10_percent_damage_per_missing_straw: {
        parameters: { drainPerStraw },
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: targets.ownerPet.apply(
          ops.lifesteal(values.combine(drainPerStraw, missing, (percent, count) => percent * Math.max(0, count))),
        ),
      },
    })
  }
}
