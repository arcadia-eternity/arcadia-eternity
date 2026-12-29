import {
  attributeModifierPoints,
  EffectTrigger,
  ops,
  targets,
  conditions,
  type Pet,
  type Selector,
} from '@arcadia-eternity/battle/authoring'

export function hpDigitOf(subject: Selector<Pet>) {
  return (matches: (digit: number) => boolean) => conditions.petHealth(subject, hp => matches(hp % 10))
}

export function statPointsPerStack(attribute: 'spa' | 'spe') {
  return {
    triggers: [EffectTrigger.OnMarkCreated] as const,
    apply: targets.ownerPet.apply(
      ops.bindAttribute({
        key: attribute === 'spa' ? 'special-attack-per-stack' : 'speed-per-stack',
        attribute,
        operation: 'delta',
        value: targets.sourceMark
          .first()
          .capture({ key: 'source', scope: 'binding' })
          .attribute('stack')
          .follow({ key: 'stack' })
          .map(stack => attributeModifierPoints(stack)),
        stacking: 'append',
        lifetime: 'sourceMark',
        missing: 'detach',
      }),
    ),
  }
}
