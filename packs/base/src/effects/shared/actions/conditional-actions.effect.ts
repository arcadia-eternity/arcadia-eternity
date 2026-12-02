import type { BaseMark } from '@arcadia-eternity/battle/authoring'
import { effectGroup, type EffectLoadingContext } from '@arcadia-eternity/battle/effect-loading'
import { buildAirConsumption } from '../../groups/anke/air'
import { buildTimeBombs } from '../../groups/taimu/time-bombs'
import { requireMark } from '../marks/mark-queries'
import { buildConditionalMultihit } from './conditional-actions/conditional-multihit'
import { buildConditionalStatus } from './conditional-actions/conditional-status'
import { buildFieldStatReversal } from './conditional-actions/field-stat-reversal'
import { buildFrozenDamage } from './conditional-actions/frozen-damage'

export const generatedConditionalActionDependencies = Object.freeze([
  'mark_dingshizhadan',
  'mark_mabi',
  'mark_shandianluoyin',
  'mark_shaoshang',
  'mark_shijianzhadan',
  'mark_shuimian',
])
@effectGroup({ id: 'conditional-actions.generated' })
export class ConditionalActionsGeneratedEffects {
  static build(context: Pick<EffectLoadingContext, 'marks'>) {
    const marks = context.marks

    const resolved = new Map<string, BaseMark>()
    for (const id of generatedConditionalActionDependencies) {
      resolved.set(id, requireMark(marks, id))
    }
    return Object.freeze({
      ...buildFrozenDamage(),
      ...buildTimeBombs(resolved),
      ...buildConditionalStatus(resolved),
      ...buildFieldStatReversal(),
      ...buildAirConsumption(),
      ...buildConditionalMultihit(),
    })
  }
}
