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
import { nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { ownerHasActiveMark, requireMark, targetHasMark } from '../../shared/marks/mark-queries'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

const fearChance = numberParam({ default: 40, markId: 'mark_haipa', tags: ['skill_effect_probability'] })
const attackSkill = contexts.skillUse.condition((_, uses) => uses.some(use => use.category !== 'Status'))

@effectGroup({ id: 'xiushi' })
export class LionDanceEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const addSelfMark = (id: string) => targets.ownerPet.apply(ops.addMark(requireMark(marks, id)))
    const twoOrThreeHitsWith = (id: string) =>
      afterSkillCheck(
        actions.choose(
          conditions.chance(50),
          contexts.skillUse.apply(ops.setMultihit(2)),
          contexts.skillUse.apply(ops.setMultihit(3)),
        ),
        ownerHasActiveMark(id),
      )
    const countingRoundPriority = (priority: number) => ({
      triggers: [EffectTrigger.BeforeSort] as const,
      when: conditions.all(conditions.selfUsesSkill, conditions.markInCountingRound),
      apply: contexts.skillUse.property('priority').apply(ops.add(priority)),
    })

    return defineEffects({
      effect_ability_reduce_one_random_opponent_defense_stage_10_percent_on_attack_hit: beforeSkillHit(
        actions.choose(
          conditions.chance(50),
          targets.skillTarget.apply(ops.changeStatStage('def', -1)),
          targets.skillTarget.apply(ops.changeStatStage('spd', -1)),
        ),
        attackSkill,
        conditions.chance(10),
      ),
      effect_skill_add_mark_opponent_haipa_40_percent: {
        ...onSkillHit(
          targets.skillTarget.apply(ops.addMark(requireMark(marks, 'mark_haipa'))),
          conditions.chance(fearChance),
        ),
        parameters: { chance: fearChance },
      },
      effect_emblem_increase_weiyan_fear_chance_10_percentage_points: {
        triggers: [EffectTrigger.OnBattleStart],
        apply: targets.ownerPet.apply(
          ops.addSkillParameterModifier(
            { baseId: 'skill_weiyan', markRelation: { operation: 'add', markId: 'mark_haipa' }, role: 'probability' },
            'delta',
            10,
          ),
        ),
      },
      effect_skill_add_self_xingshi_3449_on_hit: onSkillHit(addSelfMark('mark_xingshi_3449')),
      effect_skill_add_self_shuishi_on_hit: onSkillHit(addSelfMark('mark_shuishi')),
      effect_skill_add_self_houzhi_on_hit: onSkillHit(addSelfMark('mark_houzhi')),
      effect_skill_add_power_50_if_target_has_haipa: beforeSkillHit(
        contexts.skillUse.apply(ops.addPower(50)),
        targetHasMark('mark_haipa'),
      ),
      effect_skill_set_2_to_3_hits_if_owner_has_xingshi_3449: twoOrThreeHitsWith('mark_xingshi_3449'),
      effect_skill_set_2_to_3_hits_if_owner_has_shuishi: twoOrThreeHitsWith('mark_shuishi'),
      effect_mark_reflect_quarter_attack_damage_capped_at_owner_max_hp: {
        operations: ['dealDamage'],
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(conditions.selfBeDamaged, nonEffectStrikeDamage),
        apply: ctx => {
          const owner = ctx.read(targets.ownerPet.first())
          const result = ctx.read(contexts.damageResult.first())
          if (!owner || !result) return
          const reflected = Math.min(owner.stat.maxHp, Math.floor(result.dealtDamage / 4))
          if (reflected > 0) targets.damageOriginPet.apply(ops.dealDamage(reflected))(ctx)
        },
      },
      effect_mark_reduce_priority_1_during_counting_round: countingRoundPriority(-1),
      effect_mark_add_priority_1_during_counting_round: countingRoundPriority(1),
      effect_mark_add_self_xianzhi_on_duration_end: {
        triggers: [EffectTrigger.OnMarkDurationEnd],
        apply: addSelfMark('mark_xianzhi'),
      },
    })
  }
}
