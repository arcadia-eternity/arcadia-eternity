import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { defineEffects, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'

/** Match installed parameter tags at execution; repeated applications append scoped modifiers. */
@effectGroup({ id: 'tagged-parameters' })
export class TaggedParametersEffects {
  static build() {
    const owner = (tag: string, amount: number, markId?: string) => ({
      triggers: [EffectTrigger.OnBattleStart] as const,
      priority: 0,
      apply: targets.ownerPet.apply(ops.addTaggedParameterModifier({ tag, markId }, 'delta', amount)),
    })
    return defineEffects({
      effect_ability_increase_huohuanzhixin_gain_1: owner('skill_effect_stack', 1, 'mark_huohuanzhixin'),
      effect_emblem_increase_skill_trigger_rate_5_percent: owner('skill_effect_probability', 5),
      effect_emblem_add_yinbo_stack_config_5: owner('skill_effect_stack', 5, 'mark_yinbo'),
      effect_emblem_yingguanghuafen_extra_accuracy_reduction_5: owner(
        'skill_effect_stack',
        5,
        'mark_mingzhongxiajiang',
      ),
      effect_emblem_add_mark_mabi_chance_5: owner('mark_mabi_chance', 5, 'mark_mabi'),
    })
  }
}
