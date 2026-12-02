import { ops, type Action, type MarkInstance, type Selector } from '@arcadia-eternity/battle/authoring'
import { atLeast } from '../attributes/number-conditions'

/** Check the first instance at application time, then consume and resolve the follow-up in order. */
export function spendStacksThen(marks: Selector<MarkInstance>, cost: number, followUp: Action): Action {
  const canPay = atLeast(marks.first().attribute('stack'), cost)
  const consume = marks.apply(ops.consumeStacks(cost))
  return ctx => {
    if (!canPay(ctx)) return
    consume(ctx)
    followUp(ctx)
  }
}
