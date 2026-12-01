import {
  AttributeSystem,
  DurationType,
  Modifier,
  ModifierHelpers,
  Signal,
  type MarkAttributes,
} from '@arcadia-eternity/battle/engine'

export function checkAttributeModifierOperands(
  store: AttributeSystem<{ atk: number; accuracy: number }>,
  input: number,
) {
  store.addModifier('atk', new Modifier(DurationType.binding, 'integer', -4, 'delta', 0))
  store.addModifier('atk', new Modifier(DurationType.binding, 'percent', 10.5, 'percent', 0))
  store.addModifier('accuracy', new Modifier(DurationType.binding, 'continuous', 0.5, 'override', 0))
  store.addModifier('atk', new Modifier(DurationType.binding, 'dynamic', new Signal(input), 'delta', 0))

  // @ts-expect-error A discrete additive operand must be an integer.
  store.addModifier('atk', new Modifier(DurationType.binding, 'fractional', 1.5, 'delta', 0))
  const invalidOverride = new Modifier(DurationType.binding, 'fractional-override', new Signal<1.5>(1.5), 'override', 0)
  // @ts-expect-error The contract also applies to a statically known live override operand.
  store.addModifier('atk', invalidOverride)
  // @ts-expect-error A numeric target cannot be overridden with a string.
  store.addModifier('atk', new Modifier(DurationType.binding, 'bad-type', '3', 'override', 0))
  // @ts-expect-error A discrete bound must be an integer.
  store.addModifier('atk', ModifierHelpers.createClampMax('fractional-bound', 1.5))
  // @ts-expect-error A continuous numeric attribute also requires a numeric operand.
  store.addModifier('accuracy', new Modifier(DurationType.binding, 'bad-type', '3', 'override', 0))
}

export function checkMarkModifierOperands(mark: AttributeSystem<MarkAttributes>) {
  mark.addModifier('stack', new Modifier(DurationType.binding, 'debit', -2, 'delta', 0))
  mark.addModifier('duration', new Modifier(DurationType.binding, 'permanent', -1, 'override', 0))
  // @ts-expect-error Fractional stack deltas are rejected on mark stores.
  mark.addModifier('stack', new Modifier(DurationType.binding, 'fractional', 0.5, 'delta', 0))
}
