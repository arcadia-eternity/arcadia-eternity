import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { damageSkillElement, nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { markOnHit, stackAmount } from '../../shared/marks/apply-mark'
import { activeOwnerMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { spendStacksThen, stackCost } from '../../shared/marks/spend-stacks'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

@effectGroup({ id: 'water-orb-payments' })
export class WaterOrbs {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const red = requireMark(marks, 'mark_hongseshuiqiu')
    const blue = requireMark(marks, 'mark_lanseshuiqiu')
    const redOrbs = activeOwnerMarks(red.id)
    const blueOrbs = activeOwnerMarks(blue.id)
    const blueStack = stackAmount(2, blue.id)
    const redStack = stackAmount(1, red.id)
    const oneBlue = stackCost(1, blue.id)
    const twoBlue = stackCost(2, blue.id)
    const oneRed = stackCost(1, red.id)
    const strike = conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage)
    return defineEffects({
      effect_ability_boost_water_damage_20_with_only_red_orbs: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          strike,
          damageSkillElement('Water'),
          ownerHasActiveMark(red.id),
          conditions.not(ownerHasActiveMark(blue.id)),
        ),
        apply: changeDamagePercent(20),
      },
      effect_emblem_gain_10_rage_per_blue_orb_spent: {
        triggers: [EffectTrigger.OnConsumeStack],
        when: ctx => ctx.parent.mark.baseId === blue.id && ctx.parent.mark.owner === ctx.read(targets.ownerPet.first()),
        apply: targets.ownerPet.apply(
          ops.addRage(contexts.consumeStack.select(event => event.actualAmount * 10).first()),
        ),
      },
      effect_skill_gain_two_blue_orbs_and_one_red: {
        parameters: { blueStack, redStack },
        ...onSkillHit(
          actions.sequence(
            targets.ownerPet.apply(ops.addMark(blue, { stack: blueStack })),
            targets.ownerPet.apply(ops.addMark(red, { stack: redStack })),
          ),
        ),
      },
      effect_skill_spend_blue_orb_for_40_power: {
        parameters: { cost: oneBlue },
        ...beforeSkillHit(spendStacksThen(blueOrbs, oneBlue, contexts.skillUse.apply(ops.addPower(40)))),
      },
      effect_skill_spend_two_blue_orbs_for_40_damage: {
        parameters: { cost: twoBlue },
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: strike,
        apply: blueOrbs.apply(ops.payDamageStacks(twoBlue, undefined, { percent: 0, delta: 40 })),
      },
      effect_skill_spend_red_orb_for_80_damage: {
        parameters: { cost: oneRed },
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: strike,
        apply: redOrbs.apply(ops.payDamageStacks(oneRed, undefined, { percent: 0, delta: 80 })),
      },
      effect_skill_spend_red_orb_for_double_power: {
        parameters: { cost: oneRed },
        ...beforeSkillHit(spendStacksThen(redOrbs, oneRed, contexts.skillUse.apply(ops.amplifyPower(2)))),
      },
      effect_skill_spend_red_orb_for_priority: {
        parameters: { cost: oneRed },
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.selfUsesSkill,
        apply: spendStacksThen(redOrbs, oneRed, contexts.skillUse.property('priority').apply(ops.add(1))),
      },
      effect_skill_spend_blue_orb_to_heal_16_percent: {
        parameters: { cost: oneBlue },
        ...onSkillHit(
          spendStacksThen(blueOrbs, oneBlue, targets.ownerPet.apply(ops.heal(ownerPetValues.maxHpTimes(0.16)))),
        ),
      },
      effect_skill_add_mark_self_lianyidun: markOnHit(targets.ownerPet, requireMark(marks, 'mark_lianyidun')),
      effect_mark_halve_incoming_water_damage: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage, damageSkillElement('Water')),
        apply: changeDamagePercent(-50),
      },
    })
  }
}
