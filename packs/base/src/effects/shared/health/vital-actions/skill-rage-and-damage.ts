import { actions, conditions, defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'
import { below } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { fieldHasMark, opponentHasMark, ownerHasMark } from '../../marks/mark-queries'
import { beforeSkillHit, onSkillHit } from '../../skills/skill-events'

export function buildSkillRageAndDamage() {
  return defineEffects({
    effect_skill_add_rage_15_if_first: beforeSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.addRage(15))),
      conditions.firstSkillThisTurn,
    ),
    effect_skill_add_rage_25_if_opponent_shaoshang: onSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.addRage(25))),
      opponentHasMark('mark_shaoshang'),
    ),
    effect_skill_add_rage_30_if_guzhanchang: onSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.addRage(30))),
      fieldHasMark('mark_global_guzhanchang'),
    ),
    effect_skill_add_rage_30_if_hp_below_half: onSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.addRage(30))),
      below(ownerPetValues.hp, ownerPetValues.maxHpTimes(0.5)),
    ),
    effect_skill_add_rage_40_if_feikonglingyu: onSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.addRage(40))),
      ownerHasMark('mark_feikonglingyu'),
    ),
    effect_skill_add_rage_opponent_45_if_opponent_has_kaowen: onSkillHit(
      actions.sequence(targets.opponentActive.apply(ops.addRage(45))),
      opponentHasMark('mark_kaowen'),
    ),
    effect_skill_add_self_40_rage_if_opponent_mabi: onSkillHit(
      actions.sequence(targets.ownerPet.apply(ops.addRage(40))),
      opponentHasMark('mark_mabi'),
    ),
    effect_skill_deal_damage_spa_sixth_on_miss: {
      triggers: [EffectTrigger.OnMiss],
      priority: 0,
      when: conditions.selfUsesSkill,
      apply: actions.sequence(
        targets.opponentActive.apply(
          ops.dealDamage(ownerPetValues.statWithoutStages('spa').map(amount => Math.floor(amount / 6))),
        ),
      ),
    },
  })
}
