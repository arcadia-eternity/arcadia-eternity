import { conditions, contexts, defineEffects, EffectTrigger, ops } from '@arcadia-eternity/battle/authoring'
import { hasAir } from '../../../groups/anke/air'
import { below } from '../../attributes/number-conditions'
import { ownerPetValues } from '../../attributes/pet-values'
import { fieldHasMark, opponentHasMark, ownerHasMark } from '../../marks/mark-queries'
import { afterSkillCheck } from '../skill-events'
import { skillCategory, skillElement } from '../skill-queries'

export function buildPassiveHitAndEvasion() {
  return defineEffects({
    effect_ability_add_crit_rate_10_if_opponent_has_mark_shihua: afterSkillCheck(
      contexts.skillUse.apply(ops.addCritRate(10)),
      opponentHasMark('mark_shihua'),
    ),
    effect_ability_add_skill_accuracy_10_percent_when_yanre: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.sourceOwnsEvent, fieldHasMark('mark_global_yanre')),
      apply: contexts.skillUse.apply(ops.addAccuracy(10)),
    },
    effect_ability_add_water_skill_accuracy_5_percent_has_kongqichuliang: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.sourceOwnsEvent, hasAir, skillElement('Water')),
      apply: contexts.skillUse.apply(ops.addAccuracy(5)),
    },
    effect_ability_electric_crit_rate_boost_10_percent: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.sourceOwnsEvent, skillElement('Electric')),
      apply: contexts.skillUse.apply(ops.addCritRate(10)),
    },
    effect_ability_shenguang_sure_hit_below_half_hp: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      skillElement('Light'),
      below(ownerPetValues.hp, ownerPetValues.maxHpDividedBy(2)),
    ),
    effect_ability_status_skill_sure_hit: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      skillCategory('Status'),
    ),
    effect_emblem_immune_skill_bandao: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(
        conditions.ownerIsHitTarget,
        contexts.skillUse.condition((_ctx, events) => events[0]?.skill.baseId === 'skill_bandao'),
      ),
      apply: contexts.skillUse.apply(ops.setSureMiss(-1)),
    },
    effect_emblem_increase_crit_rate_when_dongqifuti: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.sourceOwnsEvent, ownerHasMark('mark_dongqifuti')),
      apply: contexts.skillUse.apply(ops.addCritRate(5)),
    },
    effect_emblem_sure_hit_when_yanre: afterSkillCheck(
      contexts.skillUse.apply(ops.setSureHit(2)),
      fieldHasMark('mark_global_yanre'),
    ),
    effect_emblem_xianzhi_crit_rate_5_percent_if_first: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.sourceOwnsEvent, conditions.firstSkillThisTurn),
      apply: contexts.skillUse.apply(ops.addCritRate(5)),
    },
    effect_mark_bizhong: {
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.sourceOwnsEvent),
      apply: contexts.skillUse.apply(ops.setSureHit(99)),
    },
    effect_mark_cant_evasion: {
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      priority: 0,
      when: conditions.ownerIsHitTarget,
      apply: contexts.skillUse.apply(ops.setSureHit(1)),
    },
    effect_mark_evade: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      when: conditions.all(conditions.skillActorDiffersFromOwner, conditions.ownerIsHitTarget),
      apply: contexts.skillUse.apply(ops.setSureMiss(-1)),
    },
    effect_mark_evade_physical_attacks: {
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      priority: 0,
      when: conditions.all(
        conditions.skillActorDiffersFromOwner,
        conditions.ownerIsHitTarget,
        skillCategory('Physical'),
      ),
      apply: contexts.skillUse.apply(ops.setSureMiss(-1)),
    },
    effect_mark_evade_physical_with_stack: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      consumesStacks: 1,
      when: conditions.all(
        conditions.skillActorDiffersFromOwner,
        conditions.ownerIsHitTarget,
        skillCategory('Physical'),
      ),
      apply: contexts.skillUse.apply(ops.setSureMiss(-1)),
    },
    effect_mark_evade_with_stack: {
      triggers: [EffectTrigger.AfterUseSkillCheck],
      priority: 0,
      consumesStacks: 1,
      when: conditions.all(conditions.skillActorDiffersFromOwner, conditions.ownerIsHitTarget),
      apply: contexts.skillUse.apply(ops.setSureMiss(-1)),
    },
    effect_mark_evasion_special_attacks: {
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      priority: 0,
      when: conditions.all(
        conditions.skillActorDiffersFromOwner,
        conditions.ownerIsHitTarget,
        skillCategory('Special'),
      ),
      apply: contexts.skillUse.apply(ops.setSureMiss(-1)),
    },
    effect_mark_skill_sure_hit: {
      triggers: [EffectTrigger.BeforeUseSkillCheck],
      priority: 0,
      when: conditions.sourceOwnsEvent,
      apply: contexts.skillUse.apply(ops.setSureHit(1)),
    },
  })
}
