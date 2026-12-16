import { attributeModifierPoints, defineEffect, EffectTrigger, ops, targets } from '@arcadia-eternity/battle/authoring'

const capturedInstancePenalty = targets.sourceMark
  .first()
  .capture({ key: 'weakness-instance', scope: 'binding' })
  .attribute('stack')
  .follow({ key: 'weakness-stack' })
  .map(stack => attributeModifierPoints(Math.floor(stack * -25)))

export const weaknessSpeedPenalty = defineEffect({
  id: 'effect_mark_reduce_speed_ruodian',
  triggers: [EffectTrigger.OnMarkCreated],
  rebindOnOwnerTransfer: true,
  apply: targets.ownerPet.apply(
    ops.bindAttribute({
      key: 'speed-penalty',
      attribute: 'spe',
      operation: 'delta',
      value: capturedInstancePenalty,
      lifetime: 'sourceMark',
      missing: 'detach',
    }),
  ),
})
