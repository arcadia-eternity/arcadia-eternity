import {
  actions,
  checks,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { physicalOrSpecialDamage } from '../../shared/damage/damage-conditions'
import { markOnHit } from '../../shared/marks/apply-mark'
import { activeOpponentMarks, requireMark, sourceMarkOnNextRound } from '../../shared/marks/mark-queries'
import { chanceAcrossHits, onSkillHit } from '../../shared/skills/skill-events'
import { afterOpponentSkill } from '../../shared/skills/skill-queries'

const TERROR = 'mark_kongju'
const SILENCE = 'mark_chenmo'
const fearChance = numberParam({ default: 10, markId: TERROR, tags: ['skill_effect_probability'] })
const DAMAGE_DOWN = 'mark_shoudaoshanghaijianshao'
const EVASION_UP = 'mark_shanbitisheng'
const RAGE_REFILL = 'mark_manhuinuqi'
const MAD_STRAW = 'mark_fengkuangdaocao'
const CARNIVAL = 'mark_kuanghuanqu'
const ZUOGU = 'mark_zuogu'
const YOUPAN = 'mark_youpan'
const ZHANQIAN = 'mark_zhanqian'
const YANGHOU = 'mark_yanghou'

const opponentHasTerror = activeOpponentMarks(TERROR).condition(checks.exists())

function ownerUsesSkillOnNextRound(skillId: string) {
  return conditions.all(
    conditions.ownerUsesSkill,
    sourceMarkOnNextRound,
    ctx => contexts.nearestSkillUse(ctx)?.skill.baseId === skillId,
  )
}

@effectGroup({ id: 'feide' })
export class FeideEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const terror = requireMark(marks, TERROR)
    const silence = requireMark(marks, SILENCE)
    const damageDown = requireMark(marks, DAMAGE_DOWN)
    const evasionUp = requireMark(marks, EVASION_UP)
    const rageRefill = requireMark(marks, RAGE_REFILL)
    const madStraw = requireMark(marks, MAD_STRAW)
    const carnival = requireMark(marks, CARNIVAL)
    const zuogu = requireMark(marks, ZUOGU)
    const youpan = requireMark(marks, YOUPAN)
    const zhanqian = requireMark(marks, ZHANQIAN)
    const yanghou = requireMark(marks, YANGHOU)

    const opponentActive = targets.opponentActive
    const ownerPet = targets.ownerPet

    const applySilence = opponentActive.apply(ops.addMark(silence))
    const applyMadStraw = ownerPet.apply(ops.addMark(madStraw, { stack: 1 }))
    const applyCarnival = opponentActive.apply(ops.addMark(carnival, { stack: 1 }))
    const applyEvasionUp = ownerPet.apply(ops.addMark(evasionUp, { stack: 1 }))
    const applyRageRefill = ownerPet.apply(ops.addMark(rageRefill, { stack: 1 }))
    const applyZuogu = ownerPet.apply(ops.addMark(zuogu, { stack: 1 }))
    const applyYoupan = ownerPet.apply(ops.addMark(youpan, { stack: 1 }))
    const applyZhanqian = ownerPet.apply(ops.addMark(zhanqian, { stack: 1 }))
    const applyYanghou = ownerPet.apply(ops.addMark(yanghou, { stack: 1 }))

    const rollFear = conditions.chance(fearChance)
    const silenceChance = numberParam({ default: 10, markId: SILENCE, tags: ['skill_effect_probability'] })

    const healFromDamage = ownerPet.apply(
      ops.heal(contexts.damageResult.select(result => Math.floor(result.hpLoss * 0.5)).first()),
    )

    return defineEffects({
      effect_ability_increase_attack_damage_5_percent: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, physicalOrSpecialDamage),
        apply: changeDamagePercent(5),
      },
      effect_ability_reduce_rage_gain_5: {
        triggers: [EffectTrigger.BeforeRageGain],
        priority: 0,
        when: conditions.all(conditions.ownerIsActive, conditions.ownerReceivesRage),
        apply: contexts.rage.apply(ops.modifyRage({ percent: 0, delta: -5 })),
      },
      effect_emblem_sure_hit_if_opponent_has_kongju: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentHasTerror),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_add_mark_self_zuogu: onSkillHit(applyZuogu),
      effect_skill_add_mark_self_youpan: onSkillHit(applyYoupan),
      effect_skill_add_mark_self_zhanqian: onSkillHit(applyZhanqian),
      effect_skill_add_mark_self_yanghou: onSkillHit(applyYanghou),
      effect_skill_add_mark_opponent_kongju_10_percent: {
        parameters: { chance: fearChance },
        ...onSkillHit(opponentActive.apply(ops.addMark(terror)), rollFear),
      },
      effect_skill_add_mark_opponent_kongju: markOnHit(opponentActive, terror),
      effect_skill_heal_50_percent_damage_dealt: {
        triggers: [EffectTrigger.OnDamage],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: healFromDamage,
      },
      effect_skill_add_mark_opponent_chenmo_10_percent: {
        ...onSkillHit(applySilence, chanceAcrossHits(silenceChance)),
        parameters: { chance: silenceChance },
      },
      effect_skill_sure_crit_if_acting_after_first_before_check: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, afterOpponentSkill),
        apply: contexts.skillUse.apply(ops.setSureCrit()),
      },
      effect_skill_add_mark_self_fengkuangdaocao_and_opponent_kuanghuanqu: onSkillHit(
        actions.sequence(applyMadStraw, applyCarnival),
      ),
      effect_skill_add_mark_self_shanbitisheng_and_manhuinuqi: onSkillHit(
        actions.sequence(applyEvasionUp, applyRageRefill),
      ),
      effect_skill_add_mark_shoudaoshanghaijianshao_30: markOnHit(ownerPet, damageDown, { stack: 30 }),
      effect_skill_heal_self_17_percent_max_hp_on_defeat_opponent: {
        triggers: [EffectTrigger.OnDefeat],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, conditions.damageTargetBelongsToOtherPlayer),
        apply: ownerPet.apply(
          ops.heal(
            ownerPet
              .first()
              .attribute('maxHp')
              .map(hp => Math.floor(hp * 0.17)),
          ),
        ),
      },
      effect_mark_add_power_35_to_youpan_next_turn: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 0,
        when: ownerUsesSkillOnNextRound('skill_youpan'),
        apply: contexts.skillUse.apply(ops.addPower(35)),
      },
      effect_mark_add_power_35_to_zuogu_next_turn: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: 0,
        when: ownerUsesSkillOnNextRound('skill_zuogu'),
        apply: contexts.skillUse.apply(ops.addPower(35)),
      },
      effect_mark_sure_hit_for_yanghou_next_turn: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: ownerUsesSkillOnNextRound('skill_yanghou'),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_mark_sure_hit_for_zhanqian_next_turn: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        priority: 0,
        when: ownerUsesSkillOnNextRound('skill_zhanqian'),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_mark_increase_attack_damage_received_75_percent_next_turn: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, physicalOrSpecialDamage, sourceMarkOnNextRound),
        apply: changeDamagePercent(75),
      },
      effect_mark_remove_self_on_owner_switch_out: {
        triggers: [EffectTrigger.OnSwitchOut],
        when: conditions.ownerIsActive,
        apply: targets.sourceMark.apply(ops.removeMark()),
      },
      effect_mark_deal_opponent_max_hp_half_to_owner_on_expiry: {
        triggers: [EffectTrigger.OnMarkDurationEnd],
        priority: 0,
        apply: ownerPet.apply(
          ops.dealDamage(
            targets.opponentActive
              .first()
              .attribute('maxHp')
              .map(hp => Math.floor(hp / 2)),
          ),
        ),
      },
      effect_mark_add_owner_evasion_35_on_created: {
        triggers: [EffectTrigger.OnMarkCreated],
        priority: 0,
        apply: ownerPet.apply(ops.addAttributeModifier('evasion', 'delta', 35)),
      },
      effect_mark_set_owner_rage_100_on_dodge: {
        triggers: [EffectTrigger.OnMiss],
        priority: 0,
        when: conditions.all(conditions.ownerIsActive, conditions.ownerIsHitTarget),
        apply: ownerPet.apply(ops.setRage(100)),
      },
    })
  }
}
