import {
  BaseStatLevelMark,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  UseSkillContext,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { ownerHasMark, requireMark } from '../../shared/marks/mark-queries'
import { beforeSkillHit, onSkillHit } from '../../shared/skills/skill-events'
import { afterOpponentSkill } from '../../shared/skills/skill-queries'

const josephMark = 'mark_yueseyinji'
const hasJosephMark = ownerHasMark(josephMark)

@effectGroup({ id: 'joseph-mark-and-remembrance' })
export class JosephMarkEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    return defineEffects({
      effect_skill_add_mark_self_yueseyinji: onSkillHit(
        targets.ownerPet.apply(ops.addMark(requireMark(marks, josephMark))),
      ),
      effect_skill_add_power_45_if_owner_has_yueseyinji: beforeSkillHit(
        contexts.skillUse.apply(ops.addPower(45)),
        hasJosephMark,
      ),
      effect_skill_raise_spd_1_stage_if_owner_has_yueseyinji: beforeSkillHit(
        targets.ownerPet.apply(ops.changeStatStage('spd', 1)),
        hasJosephMark,
      ),
      effect_mark_block_stat_drop_below_two_stages_or_three_offensive_with_yinhen: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        when: ctx => {
          if (!conditions.ownerReceivesMark(ctx) || !conditions.statStageChange(undefined, 'down')(ctx)) return false
          const incoming = ctx.parent.baseMark
          const pet = ctx.read(targets.ownerPet.first())
          if (!(incoming instanceof BaseStatLevelMark) || !pet) return false
          const offensive = incoming.statType === 'atk' || incoming.statType === 'spa'
          const threshold = offensive && ownerHasMark('mark_emblem_yinhen')(ctx) ? 3 : 2
          const boost = pet.marks.find(mark => mark.isActive && mark.baseId === `stat_stage_${incoming.statType}_up`)
          return (boost?.stack ?? 0) < threshold
        },
        apply: contexts.addMark.apply(ops.disableContext()),
      },
      effect_ability_grant_next_ally_one_turn_damage_protection_on_defeat: {
        triggers: [EffectTrigger.OnOwnerSwitchOut],
        when: ctx => ctx.read(targets.ownerPet.first())?.isAlive === false,
        apply: contexts.switchPet
          .select(event => event.switchInPet)
          .apply(ops.addMark(requireMark(marks, 'mark_jinian'))),
      },
      effect_mark_prevent_direct_attack_damage_below_180: {
        triggers: [EffectTrigger.OnDamageReplacement],
        when: conditions.all(
          conditions.selfBeDamaged,
          nonEffectStrikeDamage,
          contexts.damage.condition((_, events) => events.some(event => event.damageResult < 180)),
        ),
        apply: contexts.damage.apply(ops.preventDamage()),
      },
      effect_skill_floor_damage_at_prior_opposing_cast_hp_loss: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage, afterOpponentSkill),
        apply: contexts.damage.apply(
          ops.setDamageThreshold({
            min: contexts.skillUse
              .select(cast => {
                const previous = cast.parent.contexts.find(
                  (action): action is UseSkillContext =>
                    action instanceof UseSkillContext &&
                    action.pet.owner !== cast.pet.owner &&
                    action.damageSummary !== undefined,
                )
                return (
                  previous?.damageSummary?.hits.reduce(
                    (total, hit) => total + (hit.targetId === cast.pet.id ? hit.hpLoss : 0),
                    0,
                  ) ?? 0
                )
              })
              .first(),
          }),
        ),
      },
      effect_skill_heal_100_percent_damage_dealt: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.heal(contexts.damageResult.select(result => result.hpLoss).first())),
      },
      effect_skill_min_damage_120: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: contexts.damage.apply(ops.setDamageThreshold({ min: 120 })),
      },
      effect_skill_add_rage_30_if_damage_over_100: {
        triggers: [EffectTrigger.OnDamage],
        when: conditions.all(
          conditions.selfUsesSkill,
          contexts.damageResult.condition((_, hits) => hits.some(hit => hit.hpLoss > 100)),
        ),
        apply: targets.ownerPet.apply(ops.addRage(30)),
      },
    })
  }
}
