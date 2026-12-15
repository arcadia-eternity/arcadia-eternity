import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  numberParam,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { physicalDamage, physicalOrSpecialDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOpponentMarks, requireMark } from '../../shared/marks/mark-queries'
import { skillHasTag } from '../../shared/skills/skill-queries'

const attackBoostChance = numberParam({ default: 35, tags: ['skill_effect_probability'] })
const speedBoostChance = numberParam({ default: 30, tags: ['skill_effect_probability'] })

const nightmareOnOpponent = activeOpponentMarks('mark_emeng')
const opponentHasNightmare = nightmareOnOpponent.condition(checks.exists())
const againstNightmare = conditions.all(conditions.selfUsesSkill, opponentHasNightmare)

@effectGroup({ id: 'kalaer' })
export class KalaerEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const nightmare = requireMark(marks, 'mark_emeng')
    const circus = requireMark(marks, 'mark_emengmaxi')

    function applyGameMark(id: string) {
      const mark = requireMark(marks, id)
      return {
        triggers: [EffectTrigger.OnHit] as const,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          targets.ownerPet.apply(ops.addMark(mark)),
          targets.opponentActive.apply(ops.addMark(mark)),
        ),
      }
    }

    return defineEffects({
      effect_ability_add_accuracy_10_if_opponent_has_emeng: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: againstNightmare,
        apply: contexts.skillUse.apply(ops.addAccuracy(10)),
      },
      effect_emblem_add_priority_1_for_game_skills: {
        triggers: [EffectTrigger.BeforeSort],
        when: conditions.all(conditions.ownerUsesSkill, skillHasTag('game_rule')),
        apply: contexts.skillUse.property('priority').apply(ops.add(1)),
      },
      effect_skill_add_mark_opponent_emeng: markOnHit(targets.opponentActive, nightmare),
      effect_skill_reduce_opponent_spd_1_stage_if_emeng: {
        triggers: [EffectTrigger.BeforeHit],
        when: againstNightmare,
        apply: targets.opponentActive.apply(ops.changeStatStage('spd', -1)),
      },
      effect_skill_reduce_opponent_spa_1_stage_if_emeng: {
        triggers: [EffectTrigger.BeforeHit],
        when: againstNightmare,
        apply: targets.opponentActive.apply(ops.changeStatStage('spa', -1)),
      },
      effect_skill_raise_self_atk_1_stage_35_percent_if_opponent_has_emeng: {
        parameters: { chance: attackBoostChance },
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(againstNightmare, conditions.chance(attackBoostChance)),
        apply: targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
      },
      effect_skill_raise_self_spe_1_stage_30_percent_if_opponent_has_emeng: {
        parameters: { chance: speedBoostChance },
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(againstNightmare, conditions.chance(speedBoostChance)),
        apply: targets.ownerPet.apply(ops.changeStatStage('spe', 1)),
      },
      effect_skill_add_multihit_1_if_opponent_has_emeng: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: againstNightmare,
        apply: contexts.skillUse.apply(ops.addMultihitResult(1)),
      },
      effect_skill_increase_attack_damage_50_percent_if_opponent_has_emeng: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(againstNightmare, physicalOrSpecialDamage),
        apply: changeDamagePercent(50),
      },
      effect_skill_remove_opponent_emeng_and_restore_self_30_rage: {
        triggers: [EffectTrigger.OnHit],
        when: againstNightmare,
        apply: actions.sequence(nightmareOnOpponent.apply(ops.removeMark()), targets.ownerPet.apply(ops.addRage(30))),
      },
      effect_skill_add_mark_self_emengmaxi: markOnHit(targets.ownerPet, circus),
      effect_mark_increase_outgoing_physical_damage_35_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, physicalDamage),
        apply: changeDamagePercent(35),
      },
      effect_skill_add_mark_chenmoyouxi_to_both_actives: applyGameMark('mark_chenmoyouxi'),
      effect_skill_add_mark_nizhuanyouxi_to_both_actives: applyGameMark('mark_nizhuanyouxi'),
      effect_skill_add_mark_jinnuyouxi_to_both_actives: applyGameMark('mark_jinnuyouxi'),
      effect_skill_add_mark_jixianyouxi_to_both_actives: applyGameMark('mark_jixianyouxi'),
      effect_mark_deal_100_damage_to_owner_using_status_skill: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        when: conditions.all(
          conditions.ownerUsesSkill,
          contexts.skillUse.condition((_, casts) => casts.some(cast => cast.category === 'Status')),
        ),
        apply: targets.ownerPet.apply(ops.dealDamage(100)),
      },
      effect_mark_heal_owner_100_at_turn_end_if_has_status_or_exceptional_mark: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(
          conditions.ownerIsActive,
          targets.ownerMarks
            .where(mark => mark.isActive && (mark.tags.includes('status') || mark.tags.includes('exceptional')))
            .condition(checks.exists()),
        ),
        apply: targets.ownerPet.apply(ops.heal(100)),
      },
      effect_mark_prevent_owner_turn_rage_gain: {
        triggers: [EffectTrigger.BeforeRageGain],
        when: conditions.all(
          conditions.ownerIsActive,
          conditions.ownerReceivesRage,
          contexts.rage.condition((_, events) => events.some(event => event.reason === 'turn')),
        ),
        apply: contexts.rage.apply(ops.limitRageGain(0)),
      },
      effect_mark_force_owner_skill_miss_if_power_above_100: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: -100,
        when: conditions.all(
          conditions.ownerUsesSkill,
          contexts.skillUse.condition((_, casts) => casts.some(cast => cast.power > 100)),
        ),
        apply: contexts.skillUse.apply(ops.setSureMiss(100)),
      },
    })
  }
}
