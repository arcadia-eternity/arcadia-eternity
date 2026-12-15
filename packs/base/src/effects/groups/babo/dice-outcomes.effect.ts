import {
  conditions,
  contexts,
  defineEffects,
  defineEffectState,
  EffectTrigger,
  ops,
  targets,
  values,
} from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { activeOwnerMarks, requireMark } from '../../shared/marks/mark-queries'
import { beforeSkillHit } from '../../shared/skills/skill-events'

const PAIR = 'mark_yidui'
const STRAIGHT = 'mark_shunzi'
const NONE = 'mark_wudui'
const TRIPLE = 'mark_baozi'
const DEFENSE = 'mark_xuanzhuan'
const SPECIAL_ATTACK = 'mark_tengfei'

const countedMisses = defineEffectState({
  id: 'base:counted-accuracy-misses',
  type: 'number',
  default: 0,
})

const hasDiceOutcome = (id: string) => activeOwnerMarks(id).condition((_, marks) => marks.length > 0)
const hasPair = hasDiceOutcome(PAIR)
const hasStraight = hasDiceOutcome(STRAIGHT)
const hasNoMatch = hasDiceOutcome(NONE)
const hasTriple = hasDiceOutcome(TRIPLE)

@effectGroup({ id: 'dice-outcomes' })
export class DiceOutcomeEffects {
  static build({ marks }: Pick<EffectLoadingContext, 'marks'>) {
    const markOutcome = (id: string) => targets.ownerPet.apply(ops.addMark(requireMark(marks, id)))
    const setPair = markOutcome(PAIR)
    const setStraight = markOutcome(STRAIGHT)
    const setNoMatch = markOutcome(NONE)
    const setTriple = markOutcome(TRIPLE)
    const firstHit = conditions.all(
      conditions.selfUsesSkill,
      contexts.skillUse.condition((_, casts) => casts.some(cast => cast.landedHitCount === 1)),
    )

    // Of the 216 ordered three-die rolls, 90 are pairs, 24 straights, 96 unmatched and 6 triples.
    const unrestricted = values.randomInt(1, 216)
    const pairOrStraight = values.randomInt(1, 114)
    const noMatchOrTriple = values.randomInt(1, 102)
    const raiseDefense = markOutcome(DEFENSE)
    const raiseSpecialAttack = markOutcome(SPECIAL_ATTACK)
    const healAmount = targets.ownerPet.select(pet => Math.floor(pet.stat.maxHp * 0.17)).first()

    return defineEffects({
      effect_skill_replace_dice_outcome_with_unrestricted_roll: {
        markRelations: [{ operation: 'add', target: 'self', markId: [PAIR, STRAIGHT, NONE, TRIPLE] }],
        triggers: [EffectTrigger.OnHit],
        when: firstHit,
        apply: ctx => {
          const result = ctx.read(unrestricted)
          if (result <= 90) setPair(ctx)
          else if (result <= 114) setStraight(ctx)
          else if (result <= 210) setNoMatch(ctx)
          else setTriple(ctx)
        },
      },
      effect_skill_replace_dice_outcome_with_pair_or_straight: {
        markRelations: [{ operation: 'add', target: 'self', markId: [PAIR, STRAIGHT] }],
        triggers: [EffectTrigger.OnHit],
        when: firstHit,
        apply: ctx => {
          const result = ctx.read(pairOrStraight)
          if (result <= 90) setPair(ctx)
          else setStraight(ctx)
        },
      },
      effect_skill_replace_dice_outcome_with_no_match_or_triple: {
        markRelations: [{ operation: 'add', target: 'self', markId: [NONE, TRIPLE] }],
        triggers: [EffectTrigger.OnHit],
        when: firstHit,
        apply: ctx => {
          const result = ctx.read(noMatchOrTriple)
          if (result <= 96) setNoMatch(ctx)
          else setTriple(ctx)
        },
      },
      effect_skill_replace_dice_outcome_with_triple: {
        triggers: [EffectTrigger.OnHit],
        when: firstHit,
        apply: setTriple,
      },
      effect_skill_add_power_50_with_dice_pair: beforeSkillHit(contexts.skillUse.apply(ops.addPower(50)), hasPair),
      effect_skill_add_hit_with_dice_straight: {
        triggers: [EffectTrigger.BeforeMultiHit],
        when: conditions.all(conditions.selfUsesSkill, hasStraight),
        apply: contexts.skillUse.apply(ops.addMultihitResult(1)),
      },
      effect_skill_add_rage_self_30_on_hit_with_no_dice_match: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(firstHit, hasNoMatch),
        apply: targets.ownerPet.apply(ops.addRage(30)),
      },
      effect_skill_double_crit_rate_with_dice_triple: {
        triggers: [EffectTrigger.AfterUseSkillCheck],
        priority: -100,
        when: conditions.all(conditions.selfUsesSkill, hasTriple),
        apply: contexts.skillUse.apply(ops.addCritRate(contexts.skillUse.select(cast => cast.critRate).first())),
      },
      effect_skill_set_sure_hit_with_dice_triple: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: conditions.all(conditions.selfUsesSkill, hasTriple),
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_skill_add_flat_defense_mark_with_dice_pair: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(firstHit, hasPair),
        apply: raiseDefense,
      },
      effect_skill_heal_self_17_percent_max_hp_with_dice_straight: {
        triggers: [EffectTrigger.OnHit],
        when: conditions.all(firstHit, hasStraight),
        apply: targets.ownerPet.apply(ops.heal(healAmount)),
      },
      effect_skill_add_flat_special_attack_mark_with_dice_triple: {
        triggers: [EffectTrigger.BeforeHit],
        when: conditions.all(firstHit, hasTriple),
        apply: raiseSpecialAttack,
      },
      effect_mark_add_owner_def_35_on_created: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(ops.addAttributeModifier('def', 'delta', 35)),
      },
      effect_mark_add_owner_spa_35_on_created: {
        triggers: [EffectTrigger.OnMarkCreated],
        apply: targets.ownerPet.apply(ops.addAttributeModifier('spa', 'delta', 35)),
      },
      effect_ability_count_own_accuracy_misses_up_to_three: {
        triggers: [EffectTrigger.OnMiss],
        when: conditions.selfUsesSkill,
        apply: ctx => ctx.ops.setEffectState(countedMisses, Math.min(3, ctx.getEffectState(countedMisses) + 1)),
      },
      effect_ability_set_sure_hit_after_three_accuracy_misses: {
        triggers: [EffectTrigger.BeforeUseSkillCheck],
        when: ctx => conditions.selfUsesSkill(ctx) && ctx.getEffectState(countedMisses) === 3,
        apply: contexts.skillUse.apply(ops.setSureHit()),
      },
      effect_emblem_add_rage_self_10_on_accuracy_miss: {
        triggers: [EffectTrigger.OnMiss],
        when: conditions.selfUsesSkill,
        apply: targets.ownerPet.apply(ops.addRage(10)),
      },
    })
  }
}
