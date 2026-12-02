import {
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { criticalDamage, nonEffectStrikeDamage, physicalOrSpecialDamage } from '../../shared/damage/damage-conditions'
import { activeOpponentMarks, requireMark } from '../../shared/marks/mark-queries'
import { canBeBurned } from '../../shared/marks/status-targets'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'

const BURN = 'mark_shaoshang'
const CONFUSION = 'mark_hunmi'
const DAMAGE_UP = 'mark_shanghaizengjia'
const SPARK_MARK = 'mark_huohuayinji'
const FLAME_BODY = 'mark_huohuaquti'

const opponentBurned = activeOpponentMarks(BURN).condition(checks.exists())

@effectGroup({ id: 'huohuali' })
export class HuohualiEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const burn = requireMark(marks, BURN)
    const confusion = requireMark(marks, CONFUSION)
    const damageUp = requireMark(marks, DAMAGE_UP)
    const sparkMark = requireMark(marks, SPARK_MARK)
    const flameBody = requireMark(marks, FLAME_BODY)

    const burnOpponent = targets.opponentActive.where(canBeBurned).apply(ops.addMark(burn))
    const confuseOpponent = targets.opponentActive.apply(ops.addMark(confusion))

    return defineEffects({
      effect_ability_increase_crit_damage_10_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, physicalOrSpecialDamage, criticalDamage),
        apply: changeDamagePercent(10),
      },
      effect_emblem_add_crit_rate_5_percent_for_huohuakeyin_and_chirekeyin: afterSkillCheck(
        contexts.skillUse.apply(ops.addCritRate(5)),
        contexts.skillUse.condition((_, events) =>
          events.some(event => ['skill_huohuakeyin', 'skill_chirekeyin'].includes(event.skill.baseId)),
        ),
      ),
      effect_skill_add_mark_opponent_shaoshang_on_crit: {
        triggers: [EffectTrigger.OnHit],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.parent.crit,
        apply: burnOpponent,
      },
      effect_skill_consume_opponent_shaoshang_to_add_damage_100: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: activeOpponentMarks(BURN).apply(ops.payDamageStacks('all', undefined, { percent: 0, delta: 100 })),
      },
      effect_skill_add_mark_opponent_hunmi_if_opponent_has_mark_shaoshang: onSkillHit(confuseOpponent, opponentBurned),
      effect_skill_add_mark_self_shanghaizengjia_90_after_check: afterSkillCheck(
        targets.ownerPet.apply(ops.addMark(damageUp, { stack: 90 })),
      ),
      effect_skill_add_mark_opponent_huohuayinji_after_check: afterSkillCheck(
        targets.opponentActive.apply(ops.addMark(sparkMark)),
      ),
      effect_skill_add_mark_self_huohuaquti_after_check: afterSkillCheck(
        targets.ownerPet.apply(ops.addMark(flameBody)),
      ),
      effect_skill_power_2x_if_opponent_has_mark_shaoshang_before_check: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentBurned),
        apply: contexts.skillUse.apply(ops.amplifyPower(2)),
      },
      effect_skill_sure_hit_if_opponent_has_mark_shaoshang_before_check: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentBurned),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_mark_incoming_non_status_skill_sure_crit: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 0,
        when: conditions.all(
          conditions.ownerIsSkillTarget,
          contexts.skillUse.condition((_, events) => events.some(event => event.skill.category !== 'Status')),
        ),
        apply: contexts.skillUse.apply(ops.setSureCrit()),
      },
      effect_mark_add_mark_attacker_shaoshang_30_percent_on_damage: {
        triggers: [EffectTrigger.OnDamage],
        priority: 0,
        when: conditions.all(conditions.ownerIsActive, conditions.selfBeDamaged, conditions.chance(30)),
        apply: targets.damageOriginPet.where(canBeBurned).apply(ops.addMark(burn)),
      },
    })
  }
}
