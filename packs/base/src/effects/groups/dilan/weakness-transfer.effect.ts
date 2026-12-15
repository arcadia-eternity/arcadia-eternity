import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { booleanParam, compileEffect, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'

/** C09 repairs baseMarkId; the original action sets transferOnSwitch, despite the effect's name. */
@effectGroup({ id: 'weakness-transfer' })
export class WeaknessTransferEffects {
  static build() {
    const transfer = booleanParam({ default: true })
    return compileEffect({
      id: 'effect_emblem_set_ruodianbiaoji_keeponswitchout',
      parameters: { transfer },
      triggers: [EffectTrigger.OnBattleStart],
      apply: targets.ownerPet.apply(
        ops.addMarkModifier({ source: 'self', markId: 'mark_ruodianjihao' }, 'transferOnSwitch', 'override', transfer),
      ),
    })
  }
}
