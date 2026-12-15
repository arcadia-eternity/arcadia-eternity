import {
  BaseStatLevelMark,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { chanceToMarkOnHit, markOnHit } from '../../shared/marks/apply-mark'
import { requireMark } from '../../shared/marks/mark-queries'
import { repeatedUse } from '../../shared/skills/consecutive-uses'
import { afterSkillCheck, beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { chanceToChangeStage } from '../../shared/stat-stages/chance-on-hit'

const combatStats = ['atk', 'def', 'spa', 'spd', 'spe'] as const
const hitCounts = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const
const skillDimension = contexts.skillUse
  .select(use => {
    const tag = use.skill.tags.find(tag => /^dimension_[0-9]$/.test(tag))
    return tag ? Number(tag.slice(-1)) : 0
  })
  .first()

@effectGroup({ id: 'dimension-skills' })
export class DimensionEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const confusion = requireMark(marks, 'mark_hunluan')
    const baseChance = numberParam({ default: 30, markId: confusion.id, tags: ['skill_effect_probability'] })
    const rageChance = numberParam({ default: 10, tags: ['skill_effect_probability'] })
    const rageBonus = targets.ownerPet.select(pet => Math.floor(pet.currentRage / 2)).first()
    const dimensionalSkill = conditions.all(conditions.ownerUsesSkill, ctx => (ctx.read(skillDimension) ?? 0) > 0)

    return defineEffects({
      effect_ability_gain_twice_dimension_in_rage: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: dimensionalSkill,
        apply: targets.ownerPet.apply(ops.addRage(skillDimension.map(value => value * 2))),
      },
      effect_emblem_heal_four_times_dimension: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: dimensionalSkill,
        apply: targets.ownerPet.apply(ops.heal(skillDimension.map(value => value * 4))),
      },
      effect_skill_clear_two_random_positive_opponent_stages: {
        ...beforeSkillHit(ctx => {
          const target = ctx.read(targets.skillTarget.first())
          if (!target) return
          const boosted = combatStats.filter(stat =>
            target.marks.some(mark => mark.isActive && mark.baseId === `stat_stage_${stat}_up`),
          )
          while (boosted.length > 2) boosted.splice(ctx.read(values.randomInt(0, boosted.length - 1)), 1)
          if (boosted.length)
            targets.skillTarget.apply(ops.clearStatStages({ stats: boosted, strategy: 'positive' }))(ctx)
        }),
        operations: [{ operation: 'clearStatStages', target: 'skillTarget' }],
      },
      effect_skill_apply_strong_bleed: markOnHit(targets.skillTarget, requireMark(marks, 'mark_qiangliliuxie')),
      effect_skill_apply_heal_block_4_turns: markOnHit(targets.skillTarget, requireMark(marks, 'mark_siweikongjian')),
      effect_skill_confuse_30_percent_or_60_percent_on_repeat: {
        ...onSkillHit(targets.skillTarget.apply(ops.addMark(confusion)), ctx =>
          conditions.chance(ctx.read(baseChance) * (repeatedUse(ctx) ? 2 : 1))(ctx),
        ),
        parameters: { chance: baseChance },
      },
      effect_skill_set_hits_from_both_pets_absolute_stat_stages: {
        ...afterSkillCheck(ctx => {
          const use = ctx.parent
          if (!use.actualTarget) return
          const marks = [...use.pet.marks, ...use.actualTarget.marks]
          const total = marks.reduce(
            (sum, mark) => sum + (mark.isActive && mark.base instanceof BaseStatLevelMark ? mark.stack : 0),
            0,
          )
          const hits = hitCounts[Math.min(9, Math.max(1, total)) - 1]!
          contexts.skillUse.apply(ops.setMultihit(hits))(ctx)
        }),
        operations: ['setMultihit'],
      },
      effect_skill_gain_two_damage_blocks_at_30_percent: markOnHit(
        targets.ownerPet,
        requireMark(marks, 'mark_lingweidasan'),
        { stack: 2 },
      ),
      effect_mark_block_damage_at_30_percent_twice: {
        triggers: [EffectTrigger.OnDamageReplacement],
        when: conditions.all(conditions.selfBeDamaged, conditions.chance(30)),
        apply: contexts.damage.apply(ops.preventDamage({ stacks: 1 })),
      },
      effect_skill_raise_spe_1_stage_35_percent: chanceToChangeStage(
        targets.ownerPet,
        'spe',
        1,
        numberParam({ default: 35, tags: ['skill_effect_probability'] }),
      ),
      effect_skill_apply_confusion_5_percent: chanceToMarkOnHit(targets.skillTarget, confusion, 5),
      effect_skill_raise_spa_1_stage_based_on_rage: {
        ...beforeSkillHit(targets.ownerPet.apply(ops.changeStatStage('spa', 1)), ctx =>
          conditions.chance(ctx.read(rageChance) + (ctx.read(rageBonus) ?? 0))(ctx),
        ),
        parameters: { chance: rageChance },
      },
      effect_skill_raise_random_stage_spend_40_rage_for_extra_stage: {
        ...beforeSkillHit(ctx => {
          const pet = ctx.read(targets.ownerPet.first())
          if (!pet) return
          const empowered = pet.currentRage >= 40
          if (empowered) targets.ownerPet.apply(ops.reduceRage(40))(ctx)
          const stat = combatStats[ctx.read(values.randomInt(0, combatStats.length - 1))]!
          targets.ownerPet.apply(ops.changeStatStage(stat, empowered ? 2 : 1))(ctx)
        }),
        operations: [
          { operation: 'reduceRage', target: 'self' },
          { operation: 'changeStatStage', target: 'self' },
        ],
      },
    })
  }
}
