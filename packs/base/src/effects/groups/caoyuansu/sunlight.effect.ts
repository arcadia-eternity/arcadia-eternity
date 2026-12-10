import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { below } from '../../shared/attributes/number-conditions'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { nonEffectStrikeDamage, skillDamageBonus } from '../../shared/damage/damage-conditions'
import { damageHpLoss } from '../../shared/damage/damage-result'
import { requireMark } from '../../shared/marks/mark-queries'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const sunny = contexts.battle.condition((_, battles) =>
  battles.some(battle =>
    battle.marks.some(mark => mark.baseId === 'mark_global_qingtian' && mark.isActive && !mark.isSuppressed),
  ),
)
const ownRage = targets.selfPlayer.select(player => player.currentRage).first()
const opposingRage = targets.opponentPlayer.select(player => player.currentRage).first()

@effectGroup({ id: 'sunlight-attacks' })
export class SunlightAttackEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const poison = requireMark(marks, 'mark_zhongdu')
    const chlorophyll = requireMark(marks, 'mark_yelvsu')
    const blessing = requireMark(marks, 'mark_yuansuzhufu')
    const chance = numberParam({ default: 35, tags: ['skill_effect_probability'] })

    return defineEffects({
      effect_skill_heal_quarter_damage_dealt_in_sunlight: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, sunny),
        apply: targets.ownerPet.apply(ops.heal(damageHpLoss.map(hp => Math.floor(hp / 4)))),
      },
      effect_skill_poison_target_in_sunlight: onSkillHit(targets.skillTarget.apply(ops.addMark(poison)), sunny),
      effect_skill_add_fixed_damage_30_in_sunlight: skillDamageBonus(30, sunny),
      effect_skill_add_one_multihit_in_sunlight: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.all(conditions.selfUsesSkill, sunny),
        apply: contexts.skillUse.apply(ops.addMultihitResult(1)),
      },
      effect_skill_match_opponent_rage_if_lower: onSkillHit(
        targets.ownerPet.apply(ops.setRage(opposingRage)),
        below(ownRage, opposingRage),
      ),
      effect_skill_clear_target_def_spd_boosts_in_sunlight: beforeSkillHit(
        targets.skillTarget.apply(ops.clearStatStages({ stats: ['def', 'spd'], strategy: 'positive' })),
        sunny,
      ),
      effect_skill_add_chlorophyll_to_self: onSkillHit(targets.ownerPet.apply(ops.addMark(chlorophyll))),
      effect_skill_raise_atk_1_stage_or_2_at_35_percent_in_sunlight: {
        ...beforeSkillHit(
          actions.choose(
            conditions.all(sunny, conditions.chance(chance)),
            targets.ownerPet.apply(ops.changeStatStage('atk', 2)),
            targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
          ),
        ),
        parameters: { chance },
      },
      effect_skill_apply_elemental_blessing_100_to_target: onSkillHit(
        targets.skillTarget.apply(ops.addMark(blessing, { stack: 100 })),
      ),
      effect_ability_increase_resisted_attack_damage_10_percent_in_sunlight: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          nonEffectStrikeDamage,
          sunny,
          contexts.damage.condition((_, hits) => hits.some(hit => hit.effectiveness < 1)),
        ),
        apply: changeDamagePercent(10),
      },
      effect_emblem_add_fixed_damage_25_in_sunlight: skillDamageBonus(25, sunny),
    })
  }
}
