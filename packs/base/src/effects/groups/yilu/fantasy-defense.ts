import {
  actions,
  checks,
  conditions,
  defineEffect,
  EffectTrigger,
  ops,
  targets,
} from '@arcadia-eternity/battle/authoring'
import { ownerMarksById } from '../../shared/marks/mark-queries'

const owner = targets.ownerPet
const fantasyMarks = ownerMarksById('mark_huanxiang')
const hasFantasy = fantasyMarks.condition(checks.exists())

/** Action two queries after consumption hooks finish. */
export const consumeFantasyForDefense = defineEffect({
  id: 'effect_skill_consume_huanxiang_raise_def_1_stage',
  triggers: [EffectTrigger.BeforeHit],
  when(ctx) {
    return conditions.selfUsesSkill(ctx) && hasFantasy(ctx)
  },
  apply: actions.sequence(fantasyMarks.apply(ops.consumeStacks(1)), owner.apply(ops.changeStatStage('def', 1))),
})
