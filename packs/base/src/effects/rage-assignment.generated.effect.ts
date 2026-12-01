import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
// Reviewed native behavior; edit this TypeScript source directly.
import {
  defineEffects,
  EffectTrigger,
  conditions,
  targets,
  ops,
  actions,
  contexts,
} from '@arcadia-eternity/battle/authoring'
@effectGroup({ id: 'rage-assignment.generated' })
export class RageAssignmentGeneratedEffects {
  static build() {
    return defineEffects({
      effect_ability_keep_rage_at_least_25: {
        triggers: [EffectTrigger.BeforeRageGain, EffectTrigger.BeforeRageLoss, EffectTrigger.BeforeRageSet],
        when: conditions.all(conditions.ownerIsActive, conditions.ownerReceivesRage),
        apply: contexts.rage.apply(ops.setMinimumRageBalance(25)),
      },
      effect_ability_set_rage_to_25_if_lower_on_entry: {
        triggers: [EffectTrigger.OnBattleStart, EffectTrigger.OnOwnerSwitchIn],
        when: conditions.all(
          conditions.ownerIsActive,
          targets.selfPlayer.condition((_, players) => players.some(player => player.currentRage < 25)),
        ),
        apply: targets.ownerPet.apply(ops.setRage(25)),
      },
      effect_mark_clear_rage_on_switch_out: {
        triggers: [EffectTrigger.OnSwitchOut],
        priority: 0,
        when: conditions.ownerSwitchesOut,
        apply: actions.sequence(targets.ownerPet.apply(ops.setRage(0))),
      },
      effect_mark_clear_rage_on_turn_start: {
        triggers: [EffectTrigger.TurnStart],
        priority: 0,
        when: conditions.ownerIsActive,
        apply: actions.sequence(targets.ownerPet.apply(ops.setRage(0))),
      },
      effect_skill_set_opponent_rage_to_self: {
        triggers: [EffectTrigger.OnHit],
        priority: 0,
        when: conditions.selfUsesSkill,
        apply: actions.sequence(
          targets.opponentActive.apply(ops.setRage(targets.selfPlayer.select(player => player.currentRage).first())),
        ),
      },
    })
  }
}

export const generatedRageAssignment = RageAssignmentGeneratedEffects.build()
