import {
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { above, atLeast, below } from '../../shared/attributes/number-conditions'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { damageSkillElement, nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { requireMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'
import { skillHasTag } from '../../shared/skills/skill-queries'

const damageBonus = defineEffectState({ id: 'base:active-turn-damage-bonus', type: 'number', default: 0 })
const turnDamage = defineEffectState({ id: 'base:owner-turn-skill-damage', type: 'number', default: 0 })
const previousDamage = defineEffectState({ id: 'base:owner-last-turn-skill-damage', type: 'number', default: -1 })
const lastTurn = values.effectState(previousDamage)

@effectGroup({ id: 'active-turn-and-previous-damage' })
export class TurnDamage {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const chance = numberParam({ default: 50, tags: ['skill_effect_probability'] })
    return defineEffects({
      effect_ability_gain_5_damage_per_active_turn_up_to_25: {
        triggers: [EffectTrigger.TurnStart],
        when: conditions.ownerIsActive,
        apply: ctx => ctx.ops.setEffectState(damageBonus, Math.min(25, ctx.getEffectState(damageBonus) + 5)),
      },
      effect_ability_add_accumulated_turn_damage: skillDamageBonus(values.effectState(damageBonus)),
      effect_emblem_increase_psychic_skill_damage_5_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, damageSkillElement('Psychic')),
        apply: changeDamagePercent(5),
      },
      effect_ability_record_owner_damage_last_turn: {
        triggers: [EffectTrigger.SkillUseEnd, EffectTrigger.TurnEnd],
        when: ctx => ctx.trigger === EffectTrigger.TurnEnd || conditions.ownerUsesSkill(ctx),
        apply: ctx => {
          const total = ctx.getEffectState(turnDamage)
          if (ctx.trigger === EffectTrigger.SkillUseEnd) {
            const damage = ctx.parent.damageSummary?.hits.reduce((sum, hit) => sum + hit.dealtDamage, 0) ?? 0
            ctx.ops.setEffectState(turnDamage, total + damage)
          } else {
            ctx.ops.setEffectState(previousDamage, conditions.ownerIsActive(ctx) ? total : -1)
            ctx.ops.setEffectState(turnDamage, 0)
          }
        },
      },
      effect_ability_sure_crit_with_encouragement_below_150: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureCrit()),
        skillHasTag('crit_with_encouragement'),
        atLeast(lastTurn, 0),
        below(lastTurn, 150),
      ),
      effect_ability_increase_momentum_damage_50_percent_above_150: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          contexts.damageSkill.condition((_, skills) =>
            skills.some(skill => skill.tags.includes('damage_with_momentum')),
          ),
          above(lastTurn, 150),
        ),
        apply: changeDamagePercent(50),
      },
      effect_skill_add_mark_self_jingshenganrao_if_first: onSkillHit(
        targets.ownerPet.apply(ops.addMark(requireMark(marks, 'mark_jingshenganrao'))),
        conditions.firstSkillThisTurn,
      ),
      effect_skill_waive_rage_cost_50_percent_if_first: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        parameters: { chance },
        when: conditions.all(conditions.selfUsesSkill, conditions.firstSkillThisTurn, conditions.chance(chance)),
        apply: contexts.skillUse.property('rage').apply(ops.assign(0)),
      },
    })
  }
}
