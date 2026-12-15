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
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { above, atMost, below, equalTo } from '../../shared/attributes/number-conditions'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import {
  nonEffectStrikeDamage,
  physicalDamage,
  skillDamageBonus,
  specialDamage,
} from '../../shared/damage/damage-conditions'
import { damageHpLoss } from '../../shared/damage/damage-result'
import { activeOwnerMarks, requireMark, sourceMarkOnNextRound } from '../../shared/marks/mark-queries'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'

const blindChance = numberParam({ default: 65, tags: ['skill_effect_probability'] })

const strawId = 'mark_daocao'
const straw = activeOwnerMarks(strawId)
const stacks = targets.ownerPet
  .select(pet => pet.marks.find(mark => mark.isActive && mark.baseId === strawId)?.stack ?? 0)
  .first()
const empty = equalTo(stacks, 0)
const belowFive = below(stacks, 5)
const aboveFive = above(stacks, 5)
const missing = stacks.map(count => 10 - count)

@effectGroup({ id: 'balusi' })
export class StrawEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const strawMark = requireMark(marks, strawId)
    const guard = requireMark(marks, 'mark_hushendaocao')
    const bleeding = requireMark(marks, 'mark_liuxie')
    const blindness = requireMark(marks, 'mark_shiming')
    const gain = (stack: number) => targets.ownerPet.apply(ops.addMark(strawMark, { stack }))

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
      effect_skill_gain_10_straw: onSkillHit(gain(10)),
      effect_skill_add_10_fixed_damage_per_straw: skillDamageBonus(stacks.map(count => count * 10)),
      effect_skill_gain_1_straw: onSkillHit(gain(1)),
      effect_skill_add_5_power_per_missing_straw: addSkillPower(missing.map(count => count * 5)),
      effect_skill_sure_crit_if_no_straw: afterSkillCheck(contexts.skillUse.apply(ops.setSureCrit()), empty),
      effect_skill_gain_6_straw_if_empty: onSkillHit(gain(6), empty),
      effect_skill_inflict_50_bleeding_if_straw_above_5: onSkillHit(
        targets.skillTarget.apply(ops.addMark(bleeding, { stack: 50 })),
        aboveFive,
      ),
      effect_skill_sure_hit_if_straw_below_5: afterSkillCheck(contexts.skillUse.apply(ops.setSureHit()), belowFive),
      effect_skill_inflict_blindness_65_percent_if_straw_below_3: {
        parameters: { chance: blindChance },
        ...onSkillHit(
          targets.skillTarget.apply(ops.addMark(blindness)),
          below(stacks, 3),
          conditions.chance(blindChance),
        ),
      },
      effect_skill_add_50_crit_rate_if_no_straw: afterSkillCheck(contexts.skillUse.apply(ops.addCritRate(50)), empty),
      effect_skill_gain_10_straw_on_critical_hit: onSkillHit(
        gain(10),
        contexts.skillUse.condition((_, uses) => uses.some(use => use.crit)),
      ),
      effect_skill_consume_1_straw: onSkillHit(straw.apply(ops.consumeStacks(1))),
      effect_skill_add_1_hit_per_3_straw: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.selfUsesSkill,
        apply: contexts.skillUse.apply(
          ops.addMultihitResult(stacks.map(count => ([0, 1, 2, 3] as const)[Math.floor(count / 3)] ?? 0)),
        ),
      },
      effect_skill_gain_3_straw_and_next_round_guard_if_straw_at_most_7: onSkillHit(
        actions.sequence(gain(3), targets.ownerPet.apply(ops.addMark(guard))),
        atMost(stacks, 7),
      ),
      effect_skill_heal_10_percent_damage_per_missing_straw: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: targets.ownerPet.apply(
          ops.heal(values.combine(damageHpLoss, missing, (hpLoss, count) => Math.floor((hpLoss * count) / 10))),
        ),
      },
    })
  }
}
