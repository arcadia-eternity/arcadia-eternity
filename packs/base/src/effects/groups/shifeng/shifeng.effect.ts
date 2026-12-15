import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  numberParam,
  ops,
  targets,
  type Action,
  type Condition,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { changeDamagePercent } from '../../shared/damage/damage-actions'
import { physicalOrSpecialDamage } from '../../shared/damage/damage-conditions'
import { activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { stackCost } from '../../shared/marks/spend-stacks'

const NEEDLES = 'mark_fenghuangzhen'
const POISON = 'mark_zhongdu'
const PARALYSIS = 'mark_mabi'

const needles = activeOwnerMarks(NEEDLES)
const remainingNeedles = needles.first().attribute('stack')
function needleHit(
  secondary: Action,
  trigger: EffectTrigger.OnHit | EffectTrigger.BeforeHit,
  tags: string[],
  markId?: string,
) {
  const cost = stackCost(1, NEEDLES)
  const chance = numberParam({ default: 40, markId, tags: ['skill_effect_probability', ...tags] })
  const rollSecondary = conditions.chance(chance)
  return {
    triggers: [trigger] as const,
    priority: 0,
    parameters: { chance, cost },
    operations: [{ operation: 'consumeStacks', target: 'self' }] as const,
    markRelations: [
      { operation: 'consume', target: 'self', markId: NEEDLES, parameters: { cost } },
      ...(markId
        ? ([{ operation: 'add', target: 'opponent', markId, parameters: { probability: chance } }] as const)
        : []),
    ] as const,
    when: conditions.selfUsesSkill,
    apply: actions.custom([secondary], ctx => {
      let spent = false
      needles.apply(
        ops.consumeStacks(cost, () => {
          spent = true
        }),
      )(ctx)
      if (spent || rollSecondary(ctx)) secondary(ctx)
    }),
  }
}

const male = targets.ownerPet.condition((_, pets) => pets[0]?.gender === 'Male')
const female = targets.ownerPet.condition((_, pets) => pets[0]?.gender === 'Female')

function powerWhen(gender: Condition, bonus: number) {
  return {
    triggers: [EffectTrigger.AfterUseSkillCheck] as const,
    priority: 0,
    when: conditions.all(conditions.selfUsesSkill, gender),
    apply: contexts.skillUse.apply(ops.addPower(bonus)),
  }
}

function drainWhen(gender: Condition, amount: number) {
  const drain = targets.skillTarget.apply(ops.dealDamage(amount))
  const restore = targets.ownerPet.apply(ops.heal(contexts.damageResult.select(result => result.hpLoss).first()))
  return {
    triggers: [EffectTrigger.OnHit, EffectTrigger.OnDamage] as const,
    priority: 0,
    when: (ctx =>
      ctx.trigger === EffectTrigger.OnHit
        ? conditions.selfUsesSkill(ctx) && gender(ctx)
        : conditions.thisEffectCausedDamage(ctx)) satisfies Condition<EffectTrigger.OnHit | EffectTrigger.OnDamage>,
    apply: actions.choose(ctx => ctx.trigger === EffectTrigger.OnHit, drain, restore),
  }
}

@effectGroup({ id: 'shifeng' })
export class ShifengEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const needleMark = requireMark(marks, NEEDLES)
    const poison = requireMark(marks, POISON)
    const paralysis = requireMark(marks, PARALYSIS)

    return defineEffects({
      effect_ability_add_mark_self_fenghuangzhen_3_on_battle_start: {
        triggers: [EffectTrigger.OnBattleStart],
        priority: 0,
        apply: targets.ownerPet.apply(ops.addMark(needleMark, { stack: 3 })),
      },
      effect_ability_block_abnormal_status_when_fenghuangzhen_depleted: {
        triggers: [EffectTrigger.OnBeforeAddMark],
        priority: 0,
        when: conditions.all(
          conditions.ownerReceivesMark,
          ctx => ctx.read(remainingNeedles) === 0,
          contexts.addMark.condition((_, events) =>
            events.some(({ baseMark }) => baseMark.tags.includes('status') || baseMark.tags.includes('exceptional')),
          ),
        ),
        apply: contexts.addMark.apply(ops.disableContext()),
      },
      effect_emblem_increase_attack_damage_5_percent_if_male: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, male, physicalOrSpecialDamage),
        apply: changeDamagePercent(5),
      },
      effect_emblem_reduce_incoming_attack_damage_5_percent_if_female: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        priority: 0,
        when: conditions.all(conditions.selfBeDamaged, female, physicalOrSpecialDamage),
        apply: changeDamagePercent(-5),
      },
      effect_skill_add_mark_opponent_zhongdu_40_percent_or_consume_fenghuangzhen: needleHit(
        targets.opponentActive.apply(ops.addMark(poison)),
        EffectTrigger.OnHit,
        [],
        POISON,
      ),
      effect_skill_add_mark_opponent_mabi_40_percent_or_consume_fenghuangzhen: needleHit(
        targets.opponentActive.apply(ops.addMark(paralysis)),
        EffectTrigger.OnHit,
        ['mark_mabi_chance'],
        PARALYSIS,
      ),
      effect_skill_reduce_opponent_spe_1_stage_40_percent_or_consume_fenghuangzhen: needleHit(
        targets.opponentActive.apply(ops.changeStatStage('spe', -1)),
        EffectTrigger.BeforeHit,
        [],
      ),
      effect_skill_add_power_10_if_female: powerWhen(female, 10),
      effect_skill_add_power_50_if_male: powerWhen(male, 50),
      effect_skill_add_power_50_if_female: powerWhen(female, 50),
      effect_skill_drain_hp_50_if_male: drainWhen(male, 50),
      effect_skill_drain_hp_65_if_female: drainWhen(female, 65),
    })
  }
}
