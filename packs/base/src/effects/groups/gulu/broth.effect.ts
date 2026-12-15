import {
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  selectFrom,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage, skillDamageBonus, specialDamage } from '../../shared/damage/damage-conditions'
import { ownerHasActiveMark, requireMark, targetMarksById } from '../../shared/marks/mark-queries'
import { onSkillHit } from '../../shared/skills/skill-events'
import { skillHasTag } from '../../shared/skills/skill-queries'

const owner = targets.ownerPet
const clear = ownerHasActiveMark('mark_qingtang')
const spicy = ownerHasActiveMark('mark_mala')
const defeatAmount = values.choose(ownerHasActiveMark('mark_dahuandan'), 110, 55)
const targetHas = (id: string) => targetMarksById(id).condition((_, marks) => marks.some(mark => mark.isActive))

@effectGroup({ id: 'gulu-broth' })
export class BrothEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const addToOwner = (id: string) => owner.apply(ops.addMark(requireMark(marks, id)))
    const addToTarget = (id: string) => targets.skillTarget.apply(ops.addMark(requireMark(marks, id)))
    return defineEffects({
      effect_skill_add_mark_self_qingtang: onSkillHit(addToOwner('mark_qingtang')),
      effect_mark_replace_qingtang_with_mala_after_spicy_skill: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: conditions.all(conditions.ownerUsesSkill, skillHasTag('spicy')),
        apply: addToOwner('mark_mala'),
      },
      effect_skill_add_mark_self_dahuandan: onSkillHit(addToOwner('mark_dahuandan')),
      effect_skill_add_mark_tangshang_if_owner_has_qingtang: onSkillHit(addToTarget('mark_tangshang'), clear),
      effect_skill_restore_20_rage_if_owner_has_qingtang: onSkillHit(owner.apply(ops.addRage(20)), clear),
      effect_skill_add_mark_shaoshang_if_owner_has_mala: onSkillHit(addToTarget('mark_shaoshang'), spicy),
      effect_skill_add_35_damage_if_target_has_tangshang: skillDamageBonus(35, targetHas('mark_tangshang')),
      effect_skill_add_40_damage_if_owner_has_qingtang: skillDamageBonus(40, clear),
      effect_skill_add_45_power_if_target_has_shaoshang: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, targetHas('mark_shaoshang')),
        apply: contexts.skillUse.apply(ops.addPower(45)),
      },
      effect_skill_raise_priority_1_if_owner_has_mala: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.selfUsesSkill, spicy),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_mark_lose_13_percent_max_hp_after_special_attack: {
        triggers: [EffectTrigger.PostDamage],
        when: conditions.all(conditions.selfBeDamaged, specialDamage, nonEffectStrikeDamage),
        apply: owner.apply(ops.dealDamage(owner.select(pet => Math.floor((pet.stat.maxHp * 13) / 100)).first())),
      },
      effect_ability_heal_55_on_defeat_with_mala_doubled_by_dahuandan: {
        triggers: [EffectTrigger.OnDefeat],
        when: ctx => {
          const killer = ctx.parent.killer
          return (
            !!killer && killer === ctx.read(owner.first()) && killer.owner !== ctx.parent.target.owner && spicy(ctx)
          )
        },
        apply: owner.apply(ops.heal(defeatAmount)),
      },
      effect_emblem_damage_killer_55_with_qingtang_doubled_by_dahuandan: {
        operations: [{ operation: 'dealDamage', target: 'opponent' }],
        triggers: [EffectTrigger.OnDefeat],
        when: conditions.all(conditions.ownerIsDefeated, clear),
        apply: ctx => {
          const killer = ctx.parent.killer
          if (killer && killer.owner !== ctx.parent.target.owner)
            selectFrom([killer]).apply(ops.dealDamage(defeatAmount))(ctx)
        },
      },
    })
  }
}
