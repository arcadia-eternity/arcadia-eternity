import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { EffectTrigger, compileEffect, numberParam, ops, targets } from '@arcadia-eternity/battle/authoring'

@effectGroup({ id: 'experience' })
export class ExperienceEffects {
  static build() {
    const percent = numberParam({ default: 50 })
    return compileEffect({
      id: 'effect_ability_exp_boost_50_percent',
      triggers: [EffectTrigger.OnBattleStart],
      parameters: { percent },
      apply: targets.ownerPet.apply(
        ops.addEventModifier({ event: 'experience', field: 'amount', target: 'self' }, 'percent', percent),
      ),
    })
  }
}
