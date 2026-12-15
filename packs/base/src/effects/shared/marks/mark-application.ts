import {
  conditions,
  contexts,
  EffectTrigger,
  ops,
  targets,
  type AddMarkContext,
  type Condition,
  type MarkIds,
  type Operator,
} from '@arcadia-eternity/battle/authoring'
import { applyingMark } from './mark-queries'

function onMarkApplication(ownerRole: Condition) {
  return (ids: MarkIds, modifier: Operator<AddMarkContext>) => ({
    triggers: [EffectTrigger.OnBeforeAddMark] as const,
    when: conditions.all(ownerRole, applyingMark(ids)),
    apply: contexts.addMark.apply(modifier),
  })
}

export const onMarkApplied = onMarkApplication(conditions.ownerAddsMark)
export const onMarkReceived = onMarkApplication(conditions.ownerReceivesMark)

function markModifier(role: { source: 'self' } | { target: 'self' }) {
  return (
    markId: MarkIds,
    field: 'duration' | 'stack' | 'maxStacks',
    operation: 'delta' | 'override' | 'percent',
    amount: number,
    priority = 0,
  ) => ({
    triggers: [EffectTrigger.OnBattleStart] as const,
    apply: targets.ownerPet.apply(
      ops.addEventModifier({ event: 'addMark', ...role, markId, field }, operation, amount, priority),
    ),
  })
}

export const modifyAppliedMark = markModifier({ source: 'self' })
export const modifyReceivedMark = markModifier({ target: 'self' })
