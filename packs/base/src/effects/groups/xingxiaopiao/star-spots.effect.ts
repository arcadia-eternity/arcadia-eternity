import {
  actions,
  attributeModifierPoints,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { skillDamageBonus } from '../../shared/damage/damage-conditions'
import { activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const spotId = 'mark_xingban'
const flashId = 'mark_xingyaoshanguang'
const specialDefenseId = 'mark_xingyaolaixi'
const regenerationId = 'mark_zaishengfusu'
const owner = targets.ownerPet
const maxHp = owner.first().attribute('maxHp')

function spotsAtLeast(count: number) {
  return activeOwnerMarks(spotId).condition((_, marks) => marks.some(mark => mark.stack >= count))
}

function healFraction(denominator: number) {
  return owner.apply(ops.heal(maxHp.map(hp => Math.floor(hp / denominator))))
}

@effectGroup({ id: 'xingxiaopiao' })
export class StarSpotEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const gainSpot = owner.apply(ops.addMark(requireMark(marks, spotId), { stack: 1 }))
    return defineEffects({
      effect_skill_add_mark_self_xingban: onSkillHit(gainSpot),
      effect_mark_gain_xingban_at_turn_end_and_when_switching: {
        triggers: [EffectTrigger.TurnEnd, EffectTrigger.OnSwitchIn, EffectTrigger.OnSwitchOut],
        when: ctx => {
          if (ctx.trigger === EffectTrigger.OnSwitchIn) return conditions.ownerSwitchesIn(ctx)
          if (ctx.trigger === EffectTrigger.OnSwitchOut) return conditions.ownerSwitchesOut(ctx)
          return conditions.ownerIsActive(ctx)
        },
        apply: gainSpot,
      },
      effect_ability_heal_quarter_hp_when_xingban_reaches_7: {
        triggers: [EffectTrigger.OnStack],
        when: ctx =>
          ctx.parent.existingMark.baseId === spotId &&
          ctx.parent.existingMark.owner === ctx.read(owner.first()) &&
          ctx.parent.stacksBefore < 7 &&
          ctx.parent.stacksAfter === 7,
        apply: healFraction(4),
      },
      effect_skill_add_power_40_if_owner_has_xingban: addSkillPower(40, spotsAtLeast(1)),
      effect_skill_poison_target_at_2_xingban: onSkillHit(
        targets.skillTarget.apply(ops.addMark(requireMark(marks, 'mark_zhongdu'))),
        spotsAtLeast(2),
      ),
      effect_skill_add_mark_self_xingyaoshanguang: onSkillHit(owner.apply(ops.addMark(requireMark(marks, flashId)))),
      effect_mark_heal_twelfth_hp_or_eighth_at_3_xingban: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: actions.choose(spotsAtLeast(3), healFraction(8), healFraction(12)),
      },
      effect_skill_heal_quarter_damage_at_4_xingban: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, spotsAtLeast(4)),
        apply: owner.apply(ops.heal(contexts.damageResult.select(result => Math.floor(result.hpLoss / 4)).first())),
      },
      effect_skill_add_mark_self_xingyaolaixi_at_5_xingban: onSkillHit(
        owner.apply(ops.addMark(requireMark(marks, specialDefenseId))),
        spotsAtLeast(5),
      ),
      effect_mark_raise_special_defense_by_105: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: owner.apply(ops.addAttributeModifier('spd', 'delta', attributeModifierPoints(105))),
      },
      effect_emblem_keep_xingyaolaixi_until_battle_end: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        when: ctx => ctx.parent.target === ctx.read(owner.first()) && ctx.parent.baseMark.id === specialDefenseId,
        apply: contexts.addMark.apply(ops.setMarkDuration(-1)),
      },
      effect_mark_remove_timed_mark_on_owner_switch_out: {
        triggers: [EffectTrigger.OnSwitchOut],
        when: conditions.all(
          conditions.ownerSwitchesOut,
          targets.sourceMark.condition((_, marks) => marks.some(mark => mark.duration > 0)),
        ),
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_skill_guarantee_hit_at_6_xingban: afterSkillCheck(
        contexts.skillUse.apply(ops.setSureHit(2)),
        spotsAtLeast(6),
      ),
      effect_skill_add_quarter_owner_defense_damage_at_7_xingban: skillDamageBonus(
        ownerPetValues.statWithoutStages('def').map(def => Math.floor(def / 4)),
        spotsAtLeast(7),
      ),
      effect_skill_reduce_target_spa_1_stage_if_owner_has_xingban: beforeSkillHit(
        targets.skillTarget.apply(ops.changeStatStage('spa', -1)),
        spotsAtLeast(1),
      ),
      effect_skill_reduce_target_spd_1_stage_if_owner_has_xingban: beforeSkillHit(
        targets.skillTarget.apply(ops.changeStatStage('spd', -1)),
        spotsAtLeast(1),
      ),
      effect_skill_add_mark_self_zaishengfusu: onSkillHit(owner.apply(ops.addMark(requireMark(marks, regenerationId)))),
      effect_mark_heal_quarter_hp_and_consume_on_next_entry: {
        triggers: [EffectTrigger.OnSwitchIn],
        when: conditions.ownerSwitchesIn,
        apply: actions.sequence(healFraction(4), targets.sourceMark.apply(ops.removeMark())),
      },
    })
  }
}
