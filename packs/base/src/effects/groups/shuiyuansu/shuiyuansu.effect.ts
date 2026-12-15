import {
  actions,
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
import { skillDamageBonus } from '../../shared/damage/damage-conditions'
import { damageHpLoss } from '../../shared/damage/damage-result'
import { markFactor, markOnHit } from '../../shared/marks/apply-mark'
import { fieldHasMark, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { canBeDrowned } from '../../shared/marks/status-targets'
import { addSkillPower } from '../../shared/skills/power'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'

@effectGroup({ id: 'shuiyuansu' })
export class ShuiyuansuEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const moisture = requireMark(marks, 'mark_jiqushuifen')
    const shield = requireMark(marks, 'mark_shuiyuanhudun')
    const drowning = requireMark(marks, 'mark_nishui')
    const hasMoisture = ownerHasActiveMark(moisture.id)
    const rain = fieldHasMark('mark_global_yutian')
    const drowningChance = numberParam({ default: 30, markId: drowning.id, tags: ['skill_effect_probability'] })
    const probabilityMultiplier = markFactor(2.5, drowning.id)
    const chanceByWeather = values.choose(
      rain,
      values.combine(drowningChance, probabilityMultiplier, (chance, factor) => chance * factor),
      drowningChance,
    )

    return defineEffects({
      effect_skill_add_mark_self_jiqushuifen: markOnHit(targets.ownerPet, moisture),
      effect_mark_drain_5_opponent_hp_at_turn_end: {
        triggers: [EffectTrigger.TurnEnd, EffectTrigger.OnDamage],
        when: ctx =>
          ctx.trigger === EffectTrigger.TurnEnd
            ? conditions.ownerIsActive(ctx)
            : conditions.thisEffectCausedDamage(ctx),
        apply: actions.choose<EffectTrigger.TurnEnd | EffectTrigger.OnDamage>(
          ctx => ctx.trigger === EffectTrigger.TurnEnd,
          targets.opponentActive.apply(ops.dealDamage(5)),
          targets.ownerPet.apply(ops.heal(damageHpLoss)),
        ),
      },
      effect_skill_add_fixed_damage_50_if_jiqushuifen: skillDamageBonus(50, hasMoisture),
      effect_skill_add_power_40_if_jiqushuifen: addSkillPower(40, hasMoisture),
      effect_skill_raise_atk_1_stage_if_jiqushuifen: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
        hasMoisture,
      ),
      effect_skill_add_one_hit_per_55_missing_hp_max_4_if_jiqushuifen: {
        operations: ['addMultihitResult'],
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.all(conditions.selfUsesSkill, hasMoisture),
        apply: ctx => {
          const pet = ctx.read(targets.ownerPet.first())
          if (!pet) return
          const extraHits = Math.min(4, Math.floor((pet.stat.maxHp - pet.currentHp) / 55))
          for (let hit = 0; hit < extraHits; hit++) contexts.skillUse.apply(ops.addMultihitResult(1))(ctx)
        },
      },
      effect_skill_drown_target_30_percent_times_2_5_in_rain: {
        ...onSkillHit(
          targets.skillTarget.where(canBeDrowned).apply(ops.addMark(drowning)),
          conditions.chance(chanceByWeather),
        ),
        parameters: { drowningChance, probabilityMultiplier },
        markRelations: [{ operation: 'add', markId: drowning.id, parameters: { probabilityMultiplier } }],
      },
      effect_skill_add_self_shuiyuanhudun_200: markOnHit(targets.ownerPet, shield, { stack: 200 }),
      effect_ability_heal_30_at_turn_end_in_rain: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.all(conditions.ownerIsActive, rain),
        apply: targets.ownerPet.apply(ops.heal(30)),
      },
      effect_emblem_drown_opponent_on_owner_defeat: {
        triggers: [EffectTrigger.OnDefeat],
        when: conditions.ownerIsDefeated,
        apply: targets.opponentActive.where(canBeDrowned).apply(ops.addMark(drowning)),
      },
    })
  }
}
