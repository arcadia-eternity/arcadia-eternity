import { contexts, targets, type EffectFrame, type EffectTrigger } from '@arcadia-eternity/battle/authoring'

/** Count only prevention committed by this mark, even when several defenses cover one hit. */
export function preventedBySourceMark(
  ctx: EffectFrame<EffectTrigger.OnConsumeStack | EffectTrigger.OnDamagePrevented>,
): number {
  const mark = ctx.read(targets.sourceMark.first())
  if (!mark) return 0
  const ruleIds = mark.effects.map(effect => JSON.stringify([mark.id, effect.id]))
  const trace = ctx.read(contexts.damageResult.first())?.trace ?? []
  return trace.reduce(
    (amount, step) =>
      step.kind === 'prevent' && ruleIds.includes(step.id) ? amount + step.before - step.after : amount,
    0,
  )
}

export function reflectedHalfHpLoss(cap: number) {
  return contexts.damageResult.select(result => Math.min(cap, Math.floor(result.hpLoss / 2))).first()
}

export const damageDealt = contexts.damageResult.select(event => event.dealtDamage).first()
export const damageHpLoss = contexts.damageResult.select(event => event.hpLoss).first()
