import { defineEffectState, values, type EffectFrame } from '@arcadia-eternity/battle/authoring'

export const consecutiveUses = defineEffectState({ id: 'base:consecutive-skill-attempts', type: 'number', default: 0 })
export const repeatedUse = (ctx: EffectFrame) => ctx.getEffectState(consecutiveUses) > 1
export const evenUse = (ctx: EffectFrame) => {
  const count = ctx.getEffectState(consecutiveUses)
  return count > 0 && count % 2 === 0
}

export function repeatBonus(perRepeat: number, maxRepeats: number) {
  return values.effectState(consecutiveUses).map(count => perRepeat * Math.min(maxRepeats, Math.max(0, count - 1)))
}
