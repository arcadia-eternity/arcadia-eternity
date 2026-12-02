import {
  actions,
  conditions,
  contexts,
  defineEffects,
  EffectTrigger,
  ops,
  targets,
  type EffectFrame,
} from '@arcadia-eternity/battle/authoring'
import { above, below } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { damageHpLoss } from '../../damage/damage-result'
import { fieldHasMark, opponentHasMark, ownerHasMark } from '../../marks/mark-queries'
import { onSkillHit } from '../../skills/skill-events'
import { afterOpponentSkill, nonStatusSkillUse } from '../../skills/skill-queries'

export function buildPassiveVitalActions() {
  return defineEffects({
    effect_ability_add_rage_15_if_rage_lt_opponent_at_turn_end: {
      triggers: [EffectTrigger.TurnEnd],
      priority: 0,
      when: conditions.all(
        conditions.ownerIsActive,
        below(
          targets.selfPlayer.select(player => player.currentRage).first(),
          targets.opponentPlayer.select(player => player.currentRage).first(),
        ),
      ),
      apply: actions.sequence(targets.ownerPet.apply(ops.addRage(15))),
    },
    effect_ability_add_rage_5_when_attack_opponent_has_tongjiling: onSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.addRage(5))),
      opponentHasMark('mark_tongjiling'),
    ),
    effect_ability_add_rage_5_when_first_attack: onSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.addRage(5))),
      nonStatusSkillUse,
      conditions.firstSkillThisTurn,
    ),
    effect_ability_heal_1_16_when_qingtian: {
      triggers: [EffectTrigger.TurnEnd],
      priority: 0,
      when: conditions.all(conditions.ownerIsActive, fieldHasMark('mark_global_qingtian')),
      apply: actions.sequence(targets.ownerPet.apply(ops.heal(ownerPetValues.maxHpDividedBy(16)))),
    },
    effect_ability_heal_1_8_max_hp_when_rage_gt_opponent: onSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.heal(ownerPetValues.maxHpDividedBy(8)))),
      above(
        targets.selfPlayer.select(player => player.currentRage).first(),
        targets.opponentPlayer.select(player => player.currentRage).first(),
      ),
    ),
    effect_ability_heal_half_damage_when_rage_lt_opponent: {
      triggers: [EffectTrigger.OnDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfUsesSkill,
        below(
          targets.selfPlayer.select(player => player.currentRage).first(),
          targets.opponentPlayer.select(player => player.currentRage).first(),
        ),
      ),
      apply: actions.sequence(targets.ownerPet.apply(ops.heal(damageHpLoss.map(n => Math.floor(n / 2))))),
    },
    effect_ability_huafenmiman_damage_opponent_25_per_turn: {
      triggers: [EffectTrigger.TurnEnd],
      priority: 0,
      when: conditions.all(conditions.ownerIsActive, ownerHasMark('mark_huafenmiman')),
      apply: actions.sequence(targets.opponentActive.apply(ops.dealDamage(25))),
    },
    effect_ability_reduce_opponent_rage_5_when_last_attack_opponent_has_kaowen: onSkillHit(
      actions.sequence(targets.opponentActive.apply(ops.reduceRage(5))),
      afterOpponentSkill,
      opponentHasMark('mark_kaowen'),
    ),
    effect_emblem_increase_feixuanzhiguang_rage_gain_5: {
      triggers: [EffectTrigger.BeforeRageGain],
      when: conditions.all(
        conditions.selfUsesSkill,
        conditions.ownerReceivesRage,
        (ctx: EffectFrame<EffectTrigger.BeforeRageGain>) => {
          const cast = contexts.nearestSkillUse(ctx)
          const parent = ctx.parent.parent
          return (
            cast?.skill.baseId === 'skill_feixuanzhiguang' && parent.type === 'effect' && parent.source === cast.skill
          )
        },
      ),
      apply: contexts.rage.apply(ops.modifyRage({ percent: 0, delta: 5 })),
    },
    effect_emblem_add_rage_on_hit_if_has_shunliu: onSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.addRage(5))),
      ownerHasMark('mark_shunliu'),
    ),
    effect_emblem_yuren_dealdamage_on_physical_skill: {
      triggers: [EffectTrigger.PostDamage],
      priority: 0,
      when: conditions.all(
        conditions.selfBeDamaged,
        contexts.damageSkill.condition((_ctx, events) => events[0]?.category === 'Physical'),
      ),
      apply: actions.sequence(targets.opponentActive.apply(ops.dealDamage(50))),
    },
  })
}
