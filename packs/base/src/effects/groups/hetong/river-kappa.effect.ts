import {
  actions,
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { applyingMark, fieldHasMark, ownerHasActiveMark, requireMark } from '../../shared/marks/mark-queries'
import { addSkillPower } from '../../shared/skills/power'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'
import { chanceToChangeStage } from '../../shared/stat-stages/chance-on-hit'

const rain = 'mark_global_yutian'
const isRaining = fieldHasMark(rain)
const storedWater = ownerHasActiveMark('mark_xushui')
const usesWater = conditions.all(conditions.selfUsesSkill, storedWater)
const chance35 = numberParam({ default: 35, tags: ['skill_effect_probability'] })
const alreadyRaining = defineEffectState({ id: 'base:rain-spirit-previously-raining', type: 'boolean', default: false })
const roundLoss = defineEffectState({ id: 'base:raincoat-damage-this-round', type: 'number', default: 0 })

@effectGroup({ id: 'river-kappa' })
export class RiverKappaEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const add = (id: string) => targets.ownerPet.apply(ops.addMark(requireMark(marks, id)))
    const addWater = add('mark_xushui')
    return defineEffects({
      effect_skill_add_mark_owner_xushui: onSkillHit(addWater),
      effect_skill_add_power_40_if_xushui: addSkillPower(40, storedWater),
      effect_skill_raise_atk_1_stage_35_percent_if_xushui: chanceToChangeStage(
        targets.ownerPet,
        'atk',
        1,
        chance35,
        usesWater,
      ),
      effect_skill_reduce_opponent_spe_1_stage_35_percent_if_xushui: chanceToChangeStage(
        targets.skillTarget,
        'spe',
        -1,
        chance35,
        usesWater,
      ),
      effect_skill_add_accuracy_25_in_rain: afterSkillCheck(contexts.skillUse.apply(ops.addAccuracy(25)), isRaining),
      effect_skill_add_mark_owner_haipa_hit_or_miss: {
        triggers: [EffectTrigger.OnHit, EffectTrigger.OnMiss],
        when: conditions.selfUsesSkill,
        apply: add('mark_haipa'),
      },
      effect_skill_add_mark_owner_kele: onSkillHit(add('mark_kele')),
      effect_skill_add_mark_owner_liejiu: onSkillHit(add('mark_liejiu')),
      effect_skill_add_mark_owner_yuyi: onSkillHit(add('mark_yuyi')),
      effect_mark_heal_owner_30_at_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        apply: targets.ownerPet.apply(ops.heal(30)),
      },
      effect_ability_heal_quarter_max_hp_when_field_changes_to_rain: {
        operations: [{ operation: 'heal', target: 'self' }],
        triggers: [EffectTrigger.OnBeforeAddMark, EffectTrigger.OnAnyMarkAdded],
        when: ctx =>
          conditions.ownerIsActive(ctx) && applyingMark(rain)(ctx) && ctx.parent.target === ctx.parent.battle,
        apply: ctx => {
          // Weather replacement removes the previous field mark before announcing the new one.
          if (ctx.trigger === EffectTrigger.OnBeforeAddMark) {
            ctx.ops.setEffectState(alreadyRaining, isRaining(ctx))
          } else if (!ctx.getEffectState(alreadyRaining)) {
            targets.ownerPet.apply(ops.heal(ownerPetValues.maxHpDividedBy(4)))(ctx)
          }
        },
      },
      effect_emblem_apply_xushui_after_rain_prayer: {
        triggers: [EffectTrigger.AfterSkillHits],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.skill.baseId === 'skill_qiuyu',
        apply: addWater,
      },
      effect_mark_heal_half_next_attack_hp_loss: {
        triggers: [EffectTrigger.SkillUseEnd],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.category !== 'Status',
        apply: actions.sequence(
          targets.ownerPet.apply(
            ops.heal(contexts.skillUse.select(cast => Math.floor((cast.damageSummary?.totalHpLoss ?? 0) / 2)).first()),
          ),
          targets.sourceMark.apply(ops.removeMark()),
        ),
      },
      effect_mark_cap_damage_120_per_round: {
        operations: ['setDamageThreshold'],
        triggers: [EffectTrigger.TurnStart, EffectTrigger.OnBeforeCalculateDamage, EffectTrigger.OnDamage],
        when: ctx =>
          ctx.trigger === EffectTrigger.TurnStart ? conditions.ownerIsActive(ctx) : conditions.selfBeDamaged(ctx),
        apply: ctx => {
          if (ctx.trigger === EffectTrigger.TurnStart) {
            ctx.ops.setEffectState(roundLoss, 0)
          } else if (ctx.trigger === EffectTrigger.OnBeforeCalculateDamage) {
            contexts.damage.apply(ops.setDamageThreshold({ max: Math.max(0, 120 - ctx.getEffectState(roundLoss)) }))(
              ctx,
            )
          } else {
            const lost = ctx.read(contexts.damageResult.select(result => result.hpLoss).first()) ?? 0
            ctx.ops.setEffectState(roundLoss, ctx.getEffectState(roundLoss) + lost)
          }
        },
      },
    })
  }
}
