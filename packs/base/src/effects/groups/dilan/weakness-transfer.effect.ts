import { effectGroup } from '@arcadia-eternity/battle/effect-loading'
import { booleanParam, compileEffect, ops } from '@arcadia-eternity/battle/authoring'
import { onMarkApplied } from '../../shared/marks/mark-application'

/** C09 repairs baseMarkId; the original action sets transferOnSwitch, despite the effect's name. */
@effectGroup({ id: 'weakness-transfer' })
export class WeaknessTransferEffects {
  static build() {
    const transfer = booleanParam({ default: true })
    return compileEffect({
      id: 'effect_emblem_set_ruodianbiaoji_keeponswitchout',
      parameters: { transfer },
      ...onMarkApplied('mark_ruodianjihao', ops.setMarkTransferOnSwitch(transfer)),
    })
  }
}
