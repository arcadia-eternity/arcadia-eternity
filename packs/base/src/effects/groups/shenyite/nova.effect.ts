import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { above } from '../../shared/attributes/number-conditions'
import { opponentActiveValues, ownerPetValues } from '../../shared/attributes/pet-values'
import { damageSkillElement, nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { damageHpLoss } from '../../shared/damage/damage-result'
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOpponentMarks, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { stackCost } from '../../shared/marks/spend-stacks'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

@effectGroup({ id: 'transferable-nova' })
export class NovaEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const novaMark = requireMark(marks, 'mark_shenzhixinxing')
    const nova = activeOpponentMarks(novaMark.id)
    const cost = stackCost(1, novaMark.id)
    const hasNova = nova.condition(checks.exists())
    const inArea = targets.ownerMarks
      .byMark({ tag: 'area' })
      .where(mark => mark.isActive)
      .condition(checks.exists())
    const chance = numberParam({ default: 50, tags: ['skill_effect_probability'] })
    const owner = targets.ownerPet
    const attack = conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage)
    const sanctuary = ownerHasActiveMark('mark_shenjinglingyu')
    return defineEffects({
      effect_ability_gain_10_crit_rate_if_hp_higher: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(10)),
        above(ownerPetValues.hp, opponentActiveValues.hp),
      ),
      effect_emblem_heal_10_percent_mystery_damage: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(attack, damageSkillElement('Mystery')),
        apply: owner.apply(ops.heal(damageHpLoss.map(loss => Math.floor(loss / 10)))),
      },
      effect_mark_heal_opponent_80_on_faint: {
        triggers: [EffectTrigger.OnDefeat],
        when: conditions.ownerIsDefeated,
        apply: actions.sequence(targets.opponentActive.apply(ops.heal(80)), targets.sourceMark.apply(ops.removeMark())),
      },
      effect_skill_heal_8_percent_doubled_in_area: onSkillHit(
        actions.choose(
          inArea,
          owner.apply(ops.heal(ownerPetValues.maxHpTimes(0.16))),
          owner.apply(ops.heal(ownerPetValues.maxHpTimes(0.08))),
        ),
      ),
      effect_skill_add_transferable_nova: markOnHit(targets.skillTarget, novaMark),
      effect_skill_spend_nova_for_80_damage: {
        parameters: { cost },
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: attack,
        apply: nova.apply(ops.payDamageStacks(cost, undefined, { percent: 0, delta: 80 })),
      },
      effect_skill_add_30_power_if_nova: addSkillPower(30, hasNova),
      effect_skill_lower_atk_if_nova: beforeSkillHit(
        targets.skillTarget.apply(ops.changeStatStage('atk', -1)),
        hasNova,
      ),
      effect_skill_add_40_damage_if_nova: skillDamageBonus(40, hasNova),
      effect_skill_gain_50_crit_in_mystery_area: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(50)),
        conditions.any(ownerHasActiveMark('mark_shenzhilingyu'), sanctuary),
      ),
      effect_skill_drain_quarter_in_sanctuary: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(attack, sanctuary),
        apply: owner.apply(ops.heal(damageHpLoss.map(loss => Math.floor(loss / 4)))),
      },
      effect_skill_heal_20_percent_gain_20_rage_50_percent: {
        ...onSkillHit(
          actions.sequence(
            owner.apply(ops.heal(ownerPetValues.maxHpTimes(0.2))),
            actions.choose(conditions.chance(chance), owner.apply(ops.addRage(20))),
          ),
        ),
        parameters: { chance },
      },
    })
  }
}
