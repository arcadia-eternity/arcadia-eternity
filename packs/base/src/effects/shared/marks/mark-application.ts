import {
  conditions,
  contexts,
  EffectTrigger,
  ops,
  type AddMarkContext,
  type Condition,
  type MarkIds,
  type Operator,
} from '@arcadia-eternity/battle/authoring'
import { applyingMark } from './mark-queries'

function onMarkApplication(ownerRole: Condition) {
  return (ids: MarkIds, modifier: Operator<AddMarkContext>, ...requirements: Condition[]) => ({
    triggers: [EffectTrigger.OnBeforeAddMark] as const,
    when: conditions.all(ownerRole, applyingMark(ids), ...requirements),
    apply: contexts.addMark.apply(modifier),
  })
}

export const onMarkApplied = onMarkApplication(conditions.ownerAddsMark)
export const onMarkReceived = onMarkApplication(conditions.ownerReceivesMark)

export function extendDuration(turns: number): Operator<AddMarkContext> {
  return ops.setMarkDuration(contexts.addMark.select(event => event.duration + turns).first())
}

export function addInitialStacks(amount: number): Operator<AddMarkContext> {
  return ops.setMarkStack(contexts.addMark.select(event => event.stack + amount).first())
}
