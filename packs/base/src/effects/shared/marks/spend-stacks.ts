import {
  numberParam,
  ops,
  scalarParameterSchema,
  type Action,
  type MarkInstance,
  type Parameter,
  type Selector,
} from '@arcadia-eternity/battle/authoring'

export function stackCost(amount: number, markId: string) {
  return numberParam({
    default: amount,
    markId,
    schema: scalarParameterSchema({ kind: 'number', integer: true, minimum: 1 }),
    effectiveSchema: scalarParameterSchema({ kind: 'number', integer: true, minimum: 0 }),
    tags: ['skill_effect_consume_stack'],
  })
}

export function spendStacksThen(
  marks: Selector<MarkInstance>,
  cost: number | Parameter<number>,
  followUp: Action,
): Action {
  return marks.apply(ops.consumeStacks(cost, followUp))
}
