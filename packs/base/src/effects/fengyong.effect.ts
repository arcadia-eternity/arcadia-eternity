import { nonEffectStrikeDamage } from './damage-conditions'
import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  checks,
  numberParam,
  ops,
  targets,
  values,
  type Action,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { activeOpponentMarks, requireMark } from './mark-queries'
import { legacyMultihit } from './legacy-multihit'

const FENGWEN = 'mark_fengwen'
const ZHONGDU = 'mark_zhongdu'
const MABI = 'mark_mabi'
const QINGFENGZHIWU = 'mark_qingfengzhiwu'

const FENGWEN_MAX = 3
const POISON_DAMAGE_BONUS_TAG = 'mark_poison_damage_bonus'
const poisonDamageBonus = numberParam({ default: 0, tags: [POISON_DAMAGE_BONUS_TAG] })

@effectGroup({ id: 'fengyong' })
export class FengyongEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const fengwen = requireMark(marks, FENGWEN)
    const mabi = requireMark(marks, MABI)
    const qingfengzhiwu = requireMark(marks, QINGFENGZHIWU)

    const opponentFengwen = activeOpponentMarks(FENGWEN)
    const opponentFengwenStack = opponentFengwen.first().attribute('stack')

    const opponentHasFengwen = opponentFengwen.condition(checks.exists())
    const opponentHasZhongdu = activeOpponentMarks(ZHONGDU).condition((_, list) => list.length > 0)

    const addFengwen = targets.opponentActive.apply(ops.addMark(fengwen, { stack: 1 }))
    const addMabi = targets.opponentActive.apply(ops.addMark(mabi))

    const spendOneFengwen = opponentFengwen.apply(ops.consumeStacks(1))
    const spendAllFengwen = opponentFengwen.apply(ops.consumeStacks(opponentFengwen.first().attribute('stack')))

    function spendFengwenFor(action: Action): Action {
      return actions.choose(opponentHasFengwen, actions.sequence(spendOneFengwen, action))
    }

    function statusSelfMark(mark: NonNullable<typeof qingfengzhiwu>): Action {
      const apply = targets.ownerPet.apply(ops.addMark(mark))
      return actions.choose(conditions.selfUsesSkill, apply)
    }

    function raiseFengwenToThree(): Action {
      const current = opponentFengwenStack
      const target = values.combine(current, values.choose(opponentHasFengwen, 1, 0), (stack, present) =>
        present === 1 ? Math.max(0, FENGWEN_MAX - stack) : 0,
      )
      const add = targets.opponentActive.apply(ops.addMark(fengwen, { stack: target }))
      return actions.choose(conditions.all(conditions.selfUsesSkill, opponentHasFengwen), add)
    }

    const fengwenPoisonBonus = targets.sourceMark
      .first()
      .capture({ key: 'fengwen', scope: 'binding' })
      .attribute('stack')
      .follow({ key: 'stacks' })
      .map(stacks => stacks * 30)

    return defineEffects({
      effect_mark_deal_poison_damage_at_turn_end: {
        triggers: [EffectTrigger.TurnEnd],
        when: conditions.ownerIsActive,
        parameters: { bonusDamage: poisonDamageBonus },
        apply: targets.ownerPet.apply(
          ops.dealDamage(
            values.combine(
              targets.ownerPet.select(pet => pet.stat.maxHp).first(),
              poisonDamageBonus,
              (maxHp, bonus) => Math.floor(maxHp / 8) + bonus,
            ),
          ),
        ),
      },
      effect_mark_add_30_poison_damage_per_fengwen_stack: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(
          ops.bindTaggedParameter({
            tag: POISON_DAMAGE_BONUS_TAG,
            key: 'fengwen-poison-damage',
            operation: 'delta',
            value: fengwenPoisonBonus,
          }),
        ),
      },
      effect_ability_refresh_opponent_zhongdu_duration_on_damage: {
        triggers: [EffectTrigger.OnDamage] as const,
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, opponentHasZhongdu),
        apply: activeOpponentMarks(ZHONGDU).apply(ops.refreshMarkDuration()),
      },
      effect_emblem_heal_10_percent_damage_dealt_to_opponent_if_has_fengwen: {
        triggers: [EffectTrigger.OnDamage] as const,
        priority: 0,
        when: conditions.all(conditions.selfUsesSkill, conditions.damageTargetBelongsToOtherPlayer, opponentHasFengwen),
        apply: targets.ownerPet.apply(
          ops.heal(contexts.damageResult.select(result => Math.floor(result.hpLoss * 0.1)).first()),
        ),
      },
      effect_skill_add_mark_opponent_fengwen: {
        when: conditions.selfUsesSkill,
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        apply: addFengwen,
      },
      effect_skill_consume_opponent_fengwen_1_to_add_mabi: {
        when: conditions.selfUsesSkill,
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        apply: spendFengwenFor(addMabi),
      },
      effect_skill_consume_opponent_fengwen_1_to_raise_spe_1_stage: {
        when: conditions.selfUsesSkill,
        triggers: [EffectTrigger.BeforeHit] as const,
        priority: 0,
        apply: spendFengwenFor(targets.ownerPet.apply(ops.changeStatStage('spe', 1))),
      },
      effect_skill_heal_self_60_per_opponent_fengwen_and_consume_all: {
        when: conditions.all(conditions.selfUsesSkill, opponentHasFengwen),
        triggers: [EffectTrigger.OnHit],
        apply: ctx => {
          const stacks = ctx.read(opponentFengwenStack) ?? 0
          spendAllFengwen(ctx)
          targets.ownerPet.apply(ops.heal(stacks * 60))(ctx)
        },
      },
      effect_skill_consume_1_fengwen_to_add_damage_50: {
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: opponentFengwen.apply(ops.payDamageStacks(1, undefined, { percent: 0, delta: 50 })),
      },
      effect_skill_add_multihit_per_opponent_fengwen_and_consume_all: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.all(conditions.selfUsesSkill, opponentHasFengwen),
        apply: actions.sequence(
          contexts.skillUse.apply(legacyMultihit.addMultihitResult(opponentFengwenStack)),
          spendAllFengwen,
        ),
      },
      effect_skill_add_mark_self_qingfengzhiwu_after_check: {
        when: conditions.selfUsesSkill,
        triggers: [EffectTrigger.AfterUseSkillCheck] as const,
        priority: 0,
        apply: statusSelfMark(qingfengzhiwu),
      },
      effect_skill_raise_existing_opponent_fengwen_to_3: {
        when: conditions.selfUsesSkill,
        triggers: [EffectTrigger.OnHit] as const,
        priority: 0,
        apply: raiseFengwenToThree(),
      },
      effect_mark_increase_evasion_50_percent: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(ops.addAttributeModifier('evasion', 'delta', 50)),
      },
    })
  }
}
