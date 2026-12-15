import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { addSkillPower } from '../../shared/skills/power'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { afterOpponentSkill, nonStatusSkillUse, skillCategory } from '../../shared/skills/skill-queries'

const spentAttack = defineEffectState({ id: 'base:separation-attack-spent', type: 'boolean', default: false })
const spentDefense = defineEffectState({ id: 'base:separation-defense-spent', type: 'boolean', default: false })

@effectGroup({ id: 'hatred-and-separation' })
export class HatredEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const mark = (id: string) => requireMark(marks, id)
    const owner = targets.ownerPet
    const hasHatred = ownerHasActiveMark('mark_hendezhinian')
    const gainHatred = owner.apply(ops.addMark(mark('mark_hendezhinian')))
    const incoming = conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage)
    const outgoing = conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage)
    const remove = targets.sourceMark.apply(ops.removeMark())
    return defineEffects({
      effect_ability_reduce_damage_10_with_hatred: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(incoming, hasHatred),
        apply: changeDamagePercent(-10),
      },
      effect_emblem_gain_hatred_on_entry: {
        triggers: [EffectTrigger.OnBattleStart, EffectTrigger.OnSwitchIn],
        when: ctx =>
          ctx.trigger === EffectTrigger.OnBattleStart ? conditions.ownerIsActive(ctx) : conditions.ownerSwitchesIn(ctx),
        apply: gainHatred,
      },
      effect_skill_gain_hatred: onSkillHit(gainHatred),
      effect_mark_gain_5_rage_on_attack_hit: onSkillHit(owner.apply(ops.addRage(5)), nonStatusSkillUse),
      effect_skill_raise_spd_with_hatred: beforeSkillHit(owner.apply(ops.changeStatStage('spd', 1)), hasHatred),
      effect_skill_add_50_power_with_hatred: addSkillPower(50, hasHatred),
      effect_skill_punish_next_status_skill: markOnHit(targets.skillTarget, mark('mark_weibeishiyue')),
      effect_skill_heal_50_with_hatred: onSkillHit(owner.apply(ops.heal(50)), hasHatred),
      effect_mark_lose_100_hp_on_next_status_skill: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, skillCategory('Status')),
        apply: actions.sequence(owner.apply(ops.dealDamage(100)), remove),
      },
      effect_skill_gain_125_damage_cap_with_hatred: onSkillHit(
        owner.apply(ops.addMark(mark('mark_anyuezhishi'))),
        hasHatred,
      ),
      effect_mark_cap_next_attack_damage_at_125: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: incoming,
        consumesStacks: 1,
        apply: contexts.damage.apply(ops.setDamageThreshold({ max: 125 })),
      },
      effect_skill_block_healing_4_turns: markOnHit(targets.skillTarget, mark('mark_anzhiguhuo')),
      effect_skill_gain_priority_with_hatred: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, hasHatred),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_add_12_percent_max_hp_damage_capped_at_115: skillDamageBonus(
        ownerPetValues.maxHpTimes(0.12).map(value => Math.min(115, value)),
      ),
      effect_skill_halve_target_next_attack: markOnHit(targets.skillTarget, mark('mark_bomushike')),
      effect_mark_halve_next_outgoing_attack: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: outgoing,
        consumesStacks: 1,
        apply: changeDamagePercent(-50),
      },
      effect_skill_gain_attack_and_defense_if_last: onSkillHit(
        owner.apply(ops.addMark(mark('mark_xinlingfenli'))),
        afterOpponentSkill,
      ),
      effect_mark_boost_next_attack_50_and_halve_next_hit: {
        operations: ['modifyDamage', 'removeMark'],
        triggers: [EffectTrigger.OnBeforeCalculateDamage, EffectTrigger.OnDamage],
        when: conditions.any(incoming, outgoing),
        apply: ctx => {
          const defending = incoming(ctx)
          const spent = defending ? spentDefense : spentAttack
          if (ctx.getEffectState(spent)) return
          if (ctx.trigger === EffectTrigger.OnBeforeCalculateDamage) {
            changeDamagePercent(defending ? -50 : 50)(ctx)
            return
          }
          ctx.ops.setEffectState(spent, true)
          if (ctx.getEffectState(defending ? spentAttack : spentDefense)) remove(ctx)
        },
      },
      effect_skill_gain_conditional_healing_for_8_turns: markOnHit(owner, mark('mark_xinlingsanman')),
      effect_mark_heal_quarter_if_status_at_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(
          conditions.ownerIsActive,
          targets.ownerMarks
            .where(entry => entry.isActive && entry.tags.includes('exceptional'))
            .condition(checks.exists()),
        ),
        apply: owner.apply(ops.heal(ownerPetValues.maxHpDividedBy(4))),
      },
      effect_skill_gain_negative_mark_reflection: markOnHit(owner, mark('mark_xinlingfanshe')),
    })
  }
}
