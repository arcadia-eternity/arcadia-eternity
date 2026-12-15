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
  values,
  type Action,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { ownerPetValues } from '../../shared/attributes/pet-values'
import { nonEffectStrikeDamage } from '../../shared/damage/damage-conditions'
import { markOnHit, stackAmount } from '../../shared/marks/apply-mark'
import { activeOpponentMarks, requireMark } from '../../shared/marks/mark-queries'
import { spendStacksThen, stackCost } from '../../shared/marks/spend-stacks'
import { legacyMultihit } from '../../shared/skills/legacy-multihit'
import { afterSkillCheck, onSkillHit } from '../../shared/skills/skill-events'

const FENGWEN = 'mark_fengwen'
const ZHONGDU = 'mark_zhongdu'
const MABI = 'mark_mabi'
const QINGFENGZHIWU = 'mark_qingfengzhiwu'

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

    const cost = stackCost(1, FENGWEN)
    const addMabi = targets.opponentActive.apply(ops.addMark(mabi))

    const spendAllFengwen = opponentFengwen.apply(ops.consumeStacks('all'))
    const targetStack = stackAmount(3, FENGWEN)
    const healPerStack = numberParam({ default: 60 })

    function spendFengwenFor(action: Action): Action {
      return spendStacksThen(opponentFengwen, cost, action)
    }

    function statusSelfMark(mark: NonNullable<typeof qingfengzhiwu>): Action {
      const apply = targets.ownerPet.apply(ops.addMark(mark))
      return actions.choose(conditions.selfUsesSkill, apply)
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
            values.combine(ownerPetValues.maxHp, poisonDamageBonus, (maxHp, bonus) => Math.floor(maxHp / 8) + bonus),
            { credit: 'markApplier' },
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
      effect_skill_add_mark_opponent_fengwen: markOnHit(targets.opponentActive, fengwen, { stack: 1 }),
      effect_skill_consume_opponent_fengwen_1_to_add_mabi: {
        parameters: { cost },
        ...onSkillHit(spendFengwenFor(addMabi)),
      },
      effect_skill_consume_opponent_fengwen_1_to_raise_spe_1_stage: {
        parameters: { cost },
        when: conditions.selfUsesSkill,
        triggers: [EffectTrigger.BeforeHit] as const,
        priority: 0,
        apply: spendFengwenFor(targets.ownerPet.apply(ops.changeStatStage('spe', 1))),
      },
      effect_skill_heal_self_60_per_opponent_fengwen_and_consume_all: {
        operations: [
          { operation: 'consumeStacks', target: 'opponent' },
          { operation: 'heal', target: 'self' },
        ],
        parameters: { healPerStack },
        markRelations: [{ operation: 'consume', target: 'opponent', markId: FENGWEN }],
        ...onSkillHit(ctx => {
          const stacks = ctx.read(opponentFengwenStack) ?? 0
          spendAllFengwen(ctx)
          targets.ownerPet.apply(ops.heal(stacks * ctx.read(healPerStack)))(ctx)
        }, opponentHasFengwen),
      },
      effect_skill_consume_1_fengwen_to_add_damage_50: {
        parameters: { cost },
        triggers: [EffectTrigger.OnBeforeCalculateDamage],
        when: conditions.all(conditions.selfUsesSkill, nonEffectStrikeDamage),
        apply: opponentFengwen.apply(ops.payDamageStacks(cost, undefined, { percent: 0, delta: 50 })),
      },
      effect_skill_add_multihit_per_opponent_fengwen_and_consume_all: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.all(conditions.selfUsesSkill, opponentHasFengwen),
        apply: actions.sequence(
          contexts.skillUse.apply(legacyMultihit.addMultihitResult(opponentFengwenStack)),
          spendAllFengwen,
        ),
      },
      effect_skill_add_mark_self_qingfengzhiwu_after_check: afterSkillCheck(statusSelfMark(qingfengzhiwu)),
      effect_skill_raise_existing_opponent_fengwen_to_3: {
        parameters: { targetStack },
        ...onSkillHit(
          targets.opponentActive.apply(
            ops.addMark(fengwen, {
              stack: values.combine(opponentFengwenStack, targetStack, (current, target) =>
                Math.max(0, target - current),
              ),
            }),
          ),
          opponentHasFengwen,
        ),
      },
      effect_mark_increase_evasion_50_percent: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(ops.addAttributeModifier('evasion', 'delta', 50)),
      },
    })
  }
}
